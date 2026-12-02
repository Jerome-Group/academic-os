#include "external-enrollment.hpp"
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
#include <CommonCrypto/CommonDigest.h>
#include <algorithm>
#endif
#include <sqlite3.h>
#include <sys/stat.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <limits.h>
#include <unistd.h>
#include <atomic>
#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <string_view>

namespace publication {
namespace {
std::atomic_flag gateInProcess = ATOMIC_FLAG_INIT;
constexpr const char* vfsName = "academic-os-enrolled-gate";
void requireSqliteLibrary() {
  Dl_info loaded = {};
  char canonical[PATH_MAX];
  if (std::getenv("SQLITE_FORCE_PROXY_LOCKING") ||
      !dladdr(reinterpret_cast<const void*>(&sqlite3_open_v2), &loaded) ||
      !loaded.dli_fname || !realpath(loaded.dli_fname, canonical) ||
      std::string_view(canonical) != AOS_PUBLICATION_CATALOG_SQLITE_LIBRARY ||
      std::string_view(sqlite3_sourceid()) != AOS_PUBLICATION_CATALOG_SQLITE_SOURCE)
    fail("unsupported-host");
}
void requireSqlite(int status) {
  if ((status & 0xff) == SQLITE_BUSY) fail("busy");
  if (status != SQLITE_OK) fail("external-lock-unavailable");
}
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
std::string digestHex(const unsigned char (&digest)[CC_SHA256_DIGEST_LENGTH]) {
  std::string hex;
  for (const auto byte : digest) {
    hex += "0123456789abcdef"[byte >> 4];
    hex += "0123456789abcdef"[byte & 15];
  }
  return hex;
}
std::string sha256Hex(const void* bytes, size_t length) {
  unsigned char digest[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(bytes, static_cast<CC_LONG>(length), digest);
  return digestHex(digest);
}
#endif
}

class ExternalCatalogLock {
  std::shared_ptr<CatalogGateProcessSlot> processSlot;
  std::shared_ptr<Anchor> anchor;
  std::shared_ptr<Handle> gate;
  std::string leaf, path;
  Identity sidecar;
  sqlite3_vfs* unixVfs = nullptr;
  sqlite3_vfs vfs = {};
  sqlite3_io_methods io = {};
  sqlite3* database = nullptr;
  sqlite3_file* openedFile = nullptr;
  bool registered = false, transaction = false;
  int openedFd = -1;
  std::string openFailure;
  static thread_local ExternalCatalogLock* opening;

  static ExternalCatalogLock& from(sqlite3_vfs* vfs) {
    return *static_cast<ExternalCatalogLock*>(vfs->pAppData);
  }

  void requireNamedSidecar() const {
    guard(gate);
    struct stat entry;
    syscallResult(fstatat(gate->descriptor.fd, leaf.c_str(), &entry, AT_SYMLINK_NOFOLLOW));
    if (!S_ISREG(entry.st_mode) || entry.st_uid != getuid() ||
        (entry.st_mode & 07777) != 0600 || entry.st_nlink != 1 || entry.st_size != 0)
      fail("unsafe-ancestry");
    if (sidecar.device != std::to_string(entry.st_dev) ||
        sidecar.inode != std::to_string(entry.st_ino) ||
        sidecar.birth != std::to_string(
            static_cast<uint64_t>(entry.st_birthtimespec.tv_sec) * 1000000000 +
            entry.st_birthtimespec.tv_nsec))
      fail("identity-changed");
  }
  void requireOpenSidecar(int fd) const {
    requireNamedSidecar();
    const auto observed = inspectFd(fd, true, false);
    requireIdentity(observed.object, sidecar);
    if (observed.stat.st_size != 0) fail("unsafe-ancestry");
  }
  bool missingCompanion(const std::string& candidate) const {
    const auto suffix = candidate.substr(path.size());
    if (candidate.compare(0, path.size(), path) != 0 ||
        (suffix != "-journal" && suffix != "-wal" && suffix != "-shm"))
      return false;
    const auto sibling = leaf + suffix;
    struct stat entry;
    return fstatat(gate->descriptor.fd, sibling.c_str(), &entry, AT_SYMLINK_NOFOLLOW) < 0 &&
           errno == ENOENT;
  }
  static int beforeOpen(const char* name, int flags, int) {
    auto* lock = opening;
    if (!lock) { errno = EACCES; return -1; }
    int fd = -1;
    try {
      if (!name || lock->path != name || lock->openedFd >= 0 ||
          (flags & O_ACCMODE) != O_RDWR || (flags & (O_CREAT | O_TRUNC | O_EXCL)))
        fail("unsafe-ancestry");
      lock->requireNamedSidecar();
      fd = openat(lock->gate->descriptor.fd, lock->leaf.c_str(),
                  O_RDWR | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
      syscallResult(fd);
      lock->requireOpenSidecar(fd);
      lock->openedFd = fd;
      return fd;
    } catch (const Failure& error) {
      lock->openFailure = error.code;
    } catch (...) {
      lock->openFailure = "external-lock-unavailable";
    }
    if (fd >= 0) ::close(fd);
    errno = EACCES;
    return -1;
  }
  static int vfsOpen(sqlite3_vfs* vfs, const char* name, sqlite3_file* file,
                     int flags, int* resultFlags) {
    auto& lock = from(vfs);
    file->pMethods = nullptr;
    if (opening || lock.openedFile || !name || lock.path != name ||
        !(flags & SQLITE_OPEN_MAIN_DB) || !(flags & SQLITE_OPEN_READWRITE) ||
        (flags & (SQLITE_OPEN_CREATE | SQLITE_OPEN_DELETEONCLOSE | SQLITE_OPEN_EXCLUSIVE)))
      return SQLITE_CANTOPEN;
    auto* unixVfs = lock.unixVfs;
    const auto original = unixVfs->xGetSystemCall(unixVfs, "open");
    if (!original || unixVfs->xSetSystemCall(unixVfs, "open",
          reinterpret_cast<sqlite3_syscall_ptr>(beforeOpen)) != SQLITE_OK)
      return SQLITE_CANTOPEN;
    opening = &lock;
    const int status = unixVfs->xOpen(unixVfs, name, file, flags, resultFlags);
    opening = nullptr;
    if (unixVfs->xSetSystemCall(unixVfs, "open", original) != SQLITE_OK ||
        unixVfs->xGetSystemCall(unixVfs, "open") != original)
      std::_Exit(2);
    if (status != SQLITE_OK) return status;
    if (!file->pMethods || lock.openedFd < 0 || !resultFlags ||
        !(*resultFlags & SQLITE_OPEN_READWRITE)) {
      if (file->pMethods) file->pMethods->xClose(file);
      file->pMethods = nullptr;
      return SQLITE_CANTOPEN;
    }
    lock.openedFile = file;
    lock.io = *file->pMethods;
    lock.io.iVersion = 1;
    lock.io.xWrite = [](sqlite3_file*, const void*, int, sqlite3_int64) { return SQLITE_READONLY; };
    lock.io.xTruncate = [](sqlite3_file*, sqlite3_int64) { return SQLITE_READONLY; };
    file->pMethods = &lock.io;
    return SQLITE_OK;
  }
  static int vfsAccess(sqlite3_vfs* vfs, const char* name, int, int* result) {
    auto& lock = from(vfs);
    try {
      lock.requireNamedSidecar();
      if (name && lock.path == name) { *result = 1; return SQLITE_OK; }
      if (name && std::string_view(name).size() > lock.path.size() &&
          lock.missingCompanion(name)) {
        *result = 0;
        return SQLITE_OK;
      }
    } catch (...) {}
    return SQLITE_IOERR_ACCESS;
  }
  static int vfsPath(sqlite3_vfs* vfs, const char* name, int capacity, char* result) {
    auto& lock = from(vfs);
    if (!name || lock.path != name || capacity <= 0 ||
        lock.path.size() >= static_cast<size_t>(capacity))
      return SQLITE_CANTOPEN;
    std::memcpy(result, name, lock.path.size() + 1);
    return SQLITE_OK;
  }
  void close() noexcept {
    if (database) {
      if (transaction) sqlite3_exec(database, "ROLLBACK", nullptr, nullptr, nullptr);
      if (sqlite3_close(database) != SQLITE_OK) std::_Exit(2);
      database = nullptr;
      transaction = false;
    }
    if (registered) {
      if (sqlite3_vfs_unregister(&vfs) != SQLITE_OK) std::_Exit(2);
      registered = false;
    }
    processSlot.reset();
  }

 public:
  ExternalCatalogLock(std::shared_ptr<CatalogGateProcessSlot> processSlot,
      std::shared_ptr<Anchor> anchor, std::shared_ptr<Handle> gate,
      std::string leaf, Identity sidecar)
    : processSlot(std::move(processSlot)), anchor(std::move(anchor)),
      gate(std::move(gate)), leaf(std::move(leaf)),
      path(this->anchor->path + "/journal-ownership/" + this->leaf),
      sidecar(std::move(sidecar)) {}
  ~ExternalCatalogLock() { close(); }

  void acquire() {
    requireSqliteLibrary();
    requireNamedSidecar();
    unixVfs = sqlite3_vfs_find("unix-posix");
    if (!unixVfs || unixVfs->iVersion < 3 ||
        !unixVfs->xGetSystemCall || !unixVfs->xSetSystemCall)
      fail("unsupported-host");
    vfs = *unixVfs;
    vfs.iVersion = 1;
    vfs.pNext = nullptr;
    vfs.zName = vfsName;
    vfs.pAppData = this;
    vfs.xOpen = vfsOpen;
    vfs.xAccess = vfsAccess;
    vfs.xFullPathname = vfsPath;
    vfs.xDlOpen = nullptr;
    vfs.xDlError = nullptr;
    vfs.xDlSym = nullptr;
    vfs.xDlClose = nullptr;
    vfs.xSetSystemCall = nullptr;
    vfs.xGetSystemCall = nullptr;
    vfs.xNextSystemCall = nullptr;
    vfs.xDelete = [](sqlite3_vfs*, const char*, int) { return SQLITE_IOERR_DELETE; };
    requireSqlite(sqlite3_vfs_register(&vfs, 0));
    registered = true;
    const int status = sqlite3_open_v2(path.c_str(), &database,
        SQLITE_OPEN_READWRITE | SQLITE_OPEN_PRIVATECACHE | SQLITE_OPEN_NOFOLLOW,
        vfsName);
    if (!openFailure.empty()) throw Failure(openFailure);
    requireSqlite(status);
    sqlite3_file* file = nullptr;
    requireSqlite(sqlite3_file_control(database, "main", SQLITE_FCNTL_FILE_POINTER, &file));
    if (!file || file != openedFile || openedFd < 0 || sqlite3_db_readonly(database, "main"))
      fail("external-lock-unavailable");
    requireOpenSidecar(openedFd);
    requireSqlite(sqlite3_busy_timeout(database, 0));
    bool memory = false;
    requireSqlite(sqlite3_exec(database, "PRAGMA journal_mode=MEMORY",
      [](void* state, int columns, char** values, char**) {
        *static_cast<bool*>(state) = columns == 1 && values[0] &&
          std::string_view(values[0]) == "memory";
        return 0;
      }, &memory, nullptr));
    if (!memory) fail("external-lock-unavailable");
    requireSqlite(sqlite3_exec(database, "BEGIN IMMEDIATE", nullptr, nullptr, nullptr));
    transaction = true;
    verify();
  }
  std::shared_ptr<Anchor> checkedAnchor() const {
    verify();
    return anchor;
  }
  void verify() const {
    if (!transaction || sqlite3_txn_state(database, "main") != SQLITE_TXN_WRITE)
      fail("expired");
    requireOpenSidecar(openedFd);
    recheckExclusions(anchor);
    requireNamedSidecar();
    for (const char* suffix : {"-journal", "-wal", "-shm"})
      if (!missingCompanion(path + suffix)) fail("unsafe-ancestry");
  }
  void finish() {
    try {
      verify();
      requireSqlite(sqlite3_exec(database, "ROLLBACK", nullptr, nullptr, nullptr));
      transaction = false;
    } catch (...) {
      close();
      throw;
    }
    close();
  }
};
thread_local ExternalCatalogLock* ExternalCatalogLock::opening = nullptr;

CatalogGateProcessSlot::CatalogGateProcessSlot() {
  if (gateInProcess.test_and_set()) fail("busy");
}
CatalogGateProcessSlot::~CatalogGateProcessSlot() { gateInProcess.clear(); }
std::shared_ptr<ExternalCatalogLock> lockBoundCatalogGate(
    std::shared_ptr<CatalogGateProcessSlot> processSlot,
    const std::shared_ptr<Anchor>& anchor, const std::shared_ptr<Handle>& gate,
    const std::string& leaf, const Identity& sidecar) {
  auto lock = std::make_shared<ExternalCatalogLock>(std::move(processSlot), anchor, gate, leaf, sidecar);
  lock->acquire();
  return lock;
}
void releaseExternalCatalogLock(const std::shared_ptr<ExternalCatalogLock>& lock) {
  lock->finish();
}
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
std::string bootstrapMetadataSeal(const ExternalBootstrapLayout& layout) {
  std::string bytes;
  for (const auto& handle : {layout.ledger, layout.nameSpace}) {
    const auto observed = guard(handle);
    const auto& value = observed.stat;
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION) || defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
    const auto links = handle == layout.nameSpace ? AOS_PUBLICATION_CATALOG_POLICY_NAMESPACE_INITIAL_LINKS
      : std::to_string(value.st_nlink);
#else
    const auto links = std::to_string(value.st_nlink);
#endif
    bytes += std::to_string(value.st_uid) + ":" + std::to_string(value.st_gid) +
      ":" + std::to_string(value.st_mode) + ":" + std::to_string(value.st_flags) +
      ":" + links + ":" +
      base64(observed.acl.data(), observed.acl.size()) + "\n";
  }
  return sha256Hex(bytes.data(), bytes.size());
}
std::shared_ptr<Anchor> checkedExternalCatalogAnchor(
    const std::shared_ptr<ExternalCatalogLock>& lock) {
  return lock->checkedAnchor();
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_POLICY
void requireExternalCatalogPolicyPrefix(const std::shared_ptr<Handle>& ledger) {
  const size_t size = checkedLength(guard(ledger).stat.st_size);
  constexpr size_t starterSize = AOS_PUBLICATION_CATALOG_POLICY_STARTER_BYTES;
  if (size < starterSize) fail("identity-changed");
#if defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
  if (size != AOS_PUBLICATION_CATALOG_NATIVE_LEDGER_BYTES) fail("identity-changed");
#elif defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
  if (size < AOS_PUBLICATION_CATALOG_NATIVE_LEDGER_BYTES) fail("identity-changed");
#elif defined(AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN)
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
  if (size < AOS_PUBLICATION_CATALOG_POLICY_LEDGER_BYTES) fail("identity-changed");
#else
  if (size != AOS_PUBLICATION_CATALOG_POLICY_LEDGER_BYTES) fail("identity-changed");
#endif
#elif !defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE)
  if (size != starterSize) fail("identity-changed");
#endif
  const auto snapshot = startLedgerRead(ledger);
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN
  constexpr int initialPolicyEventCount = 31;
  const auto full = readLedgerSlice(snapshot, ledger, 0, AOS_PUBLICATION_CATALOG_POLICY_LEDGER_BYTES);
  if (full.empty() || full.back() != '\n' ||
      std::count(full.begin(), full.end(), '\n') != initialPolicyEventCount ||
      sha256Hex(full.data(), full.size()) != AOS_PUBLICATION_CATALOG_POLICY_LEDGER ||
      sha256Hex(full.data(), starterSize) != AOS_PUBLICATION_CATALOG_POLICY_STARTER)
    fail("identity-changed");
#else
  const auto prefix = readLedgerSlice(snapshot, ledger, 0, starterSize);
  if (sha256Hex(prefix.data(), prefix.size()) != AOS_PUBLICATION_CATALOG_POLICY_STARTER)
    fail("identity-changed");
#endif
#if defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION) || defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
  const auto retained = startLedgerRead(ledger);
  CC_SHA256_CTX hash;
  CC_SHA256_Init(&hash);
  constexpr size_t length = AOS_PUBLICATION_CATALOG_NATIVE_LEDGER_BYTES;
  size_t events = 0;
  for (size_t offset = 0; offset < length;) {
    const auto window = readLedgerWindow(retained, ledger, offset);
    const auto count = std::min(window.size(), length - offset);
    if (count == 0 || (offset + count == length && window[count - 1] != '\n'))
      fail("identity-changed");
    events += std::count(window.begin(), window.begin() + count, '\n');
    CC_SHA256_Update(&hash, window.data(), static_cast<CC_LONG>(count));
    offset += count;
  }
  unsigned char actual[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256_Final(actual, &hash);
  if (events != AOS_PUBLICATION_CATALOG_NATIVE_LEDGER_EVENTS ||
      digestHex(actual) != AOS_PUBLICATION_CATALOG_NATIVE_LEDGER)
    fail("identity-changed");
#endif
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
std::string enrolledGenesisCandidate(const std::string& releaseDigest) {
  const auto runtime = privateDirectory(AOS_PUBLICATION_CATALOG_RUNTIME);
  if (runtime->object.inode != AOS_PUBLICATION_CATALOG_RUNTIME_INODE ||
      runtime->object.birth != AOS_PUBLICATION_CATALOG_RUNTIME_BIRTH ||
      runtime->object.volume != AOS_PUBLICATION_CATALOG_VOLUME)
    fail("identity-changed");
  const auto manifest = openChild(runtime, "release.json", false, false);
  if (manifest->object.inode != AOS_PUBLICATION_CATALOG_GENESIS_RELEASE_INODE ||
      manifest->object.birth != AOS_PUBLICATION_CATALOG_GENESIS_RELEASE_BIRTH ||
      manifest->object.volume != AOS_PUBLICATION_CATALOG_VOLUME)
    fail("identity-changed");
  const auto bytes = readExact(manifest, 1024 * 1024,
      checkedLength(guard(manifest).stat.st_size));
  if (releaseDigest != sha256Hex(bytes.data(), bytes.size())) fail("identity-changed");
  const auto binding = AOS_PUBLICATION_CATALOG_GENESIS_BINDING_PREFIX +
      releaseDigest + AOS_PUBLICATION_CATALOG_GENESIS_BINDING_SUFFIX;
  return "candidate-" + sha256Hex(binding.data(), binding.size());
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_STARTER_SHA256
namespace {
constexpr size_t maximumStarterBytes = 512 * 1024;
size_t reservedRowEnd(const std::vector<uint8_t>& starter) {
  if (starter.empty() || starter.size() > maximumStarterBytes ||
      starter.back() != '\n' || std::count(starter.begin(), starter.end(), '\n') != 2)
    fail("unsafe-ancestry");
  if (sha256Hex(starter.data(), starter.size()) != AOS_PUBLICATION_CATALOG_STARTER_SHA256)
    fail("identity-changed");
  return std::distance(starter.begin(),
    std::find(starter.begin(), starter.end(), '\n')) + 1;
}
}
void advanceExternalCatalogBootstrap(const std::shared_ptr<ExternalCatalogLock>& lock,
    const std::vector<uint8_t>& starter, bool complete) {
  const size_t reserved = reservedRowEnd(starter);
  const auto anchor = observeExternalBootstrapAnchor(lock);
  const auto layout = enrolledBootstrapLayout(anchor, true);
  const auto size = checkedLength(guard(layout.ledger).stat.st_size);
  const auto bytes = readExact(layout.ledger, starter.size(), size);
  if (!std::equal(bytes.begin(), bytes.end(), starter.begin()) ||
      (complete && size < reserved)) fail("journal-recovery-required");
  const size_t target = complete ? starter.size() : reserved;
  const auto interval = std::make_shared<Interval>();
  interval->anchor = anchor;
  lock->verify();
  guard(layout.nameSpace);
  if (size < target)
    writeExact(interval, layout.ledger,
               {starter.begin() + size, starter.begin() + target},
               layout.ledger->object, true, size);
  sync(interval, layout.ledger);
  sync(interval, layout.nameSpace);
  sync(interval, anchor->directory);
  const auto retained = readExact(layout.ledger, starter.size(), std::max(size, target));
  if (!std::equal(retained.begin(), retained.end(), starter.begin()))
    fail("journal-recovery-required");
  enrolledBootstrapLayout(anchor, false);
  lock->verify();
  interval->active = false;
}
#endif
}

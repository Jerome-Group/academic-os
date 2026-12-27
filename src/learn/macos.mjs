/* global ObjC, $ -- macOS JavaScript for Automation bridge */

ObjC.import("Foundation");
ObjC.bindFunction("open", ["int", ["char *", "int"]]);
ObjC.bindFunction("openat", ["int", ["int", "char *", "int"]]);
ObjC.bindFunction("close", ["int", ["int"]]);
ObjC.bindFunction("__error", ["int *", []]);
ObjC.bindFunction("fgetattrlist", [
  "int",
  ["int", "void *", "void *", "unsigned long", "unsigned long"],
]);
ObjC.bindFunction("setiopolicy_np", ["int", ["int", "int", "int"]]);
ObjC.bindFunction("CC_SHA256", [
  "void *",
  ["void *", "unsigned int", "void *"],
]);

const errno = $.__error();
const noEntry = 2;
const nonBlocking = 0x4;
const noFollow = 0x100;
const eventOnly = 0x8000;
const directoryOnly = 0x100000;
const noFollowAny = 0x20000000;
const dataless = 0x40000000;
const fileType = 1;
const directoryType = 2;
const byteLimit = 8 * 1024 * 1024;
const processScope = 0;
const disablePolicy = 1;
const updateAccessTime = 2;
const materializeDataless = 3;
const observationFlags = eventOnly | nonBlocking;
const directoryFlags = observationFlags | directoryOnly | noFollow;
const utf8Bom = $.NSData.alloc.initWithBase64EncodedStringOptions("77u/", 0);

export function attributeRequest(fileAttributes, common = 0x02040c0a) {
  const bytes = new DataView(new ArrayBuffer(24));
  bytes.setUint16(0, 5, true); // ATTR_BIT_MAP_COUNT
  bytes.setUint32(4, common, true);
  bytes.setUint32(16, fileAttributes, true);
  const fields = String.fromCharCode(...new Uint8Array(bytes.buffer));
  return $(fields).dataUsingEncoding($.NSISOLatin1StringEncoding);
}

export function latin1(data) {
  return ObjC.unwrap(
    $.NSString.alloc.initWithDataEncoding(data, $.NSISOLatin1StringEncoding),
  );
}

function smallBytes(data) {
  // Latin-1 maps each native byte to a single JS code unit.
  const text = latin1(data);
  return new DataView(
    Uint8Array.from(text, (byte) => byte.charCodeAt(0)).buffer,
  );
}

const pathAttributes = attributeRequest(0);
const fileAttributes = attributeRequest(0x200); // ATTR_FILE_DATALENGTH

function inspect(fd, path, file = false) {
  // getattrlist(2) packs its reply at four-byte boundaries on 64-bit macOS.
  const data = $.NSMutableData.dataWithLength(file ? 64 : 56);
  const mask = file ? fileAttributes : pathAttributes;
  if (
    $.fgetattrlist(
      fd,
      mask.bytes,
      data.mutableBytes,
      Number(data.length),
      0,
    ) !== 0
  )
    throw new Error(`Cannot inspect ${path}.`);
  const bytes = smallBytes(data);
  if (bytes.getUint32(0, true) !== Number(data.length))
    throw new Error(`Incomplete file attributes for ${path}.`);
  if (bytes.getUint32(44, true) & dataless)
    throw new Error(`Unmaterialized control or directory: ${path}.`);
  const type = bytes.getUint32(8, true);
  const identity = `${bytes.getUint32(4, true)}:${bytes.getBigUint64(48, true)}`;
  return {
    data,
    type,
    identity,
    size: file ? bytes.getBigUint64(56, true) : 0n,
  };
}

function openRoot(path) {
  const fd = $.open(path, observationFlags | directoryOnly | noFollowAny);
  if (fd < 0)
    throw new Error("Use a readable, resolved absolute Module directory.");
  return fd;
}

function openEntry(parent, name, flags, path) {
  const fd = $.openat(parent, name, flags);
  if (fd >= 0 || errno[0] === noEntry) return fd;
  throw new Error(`Cannot open contained ordinary control: ${path}.`);
}

function walk(root, path, use) {
  const parts = path.split("/");
  const name = parts.pop();
  const directories = [];
  let parent = root;
  try {
    for (const part of parts) {
      const fd = openEntry(parent, part, directoryFlags, path);
      if (fd < 0) return undefined;
      const directory = { fd, name: part, parent };
      directories.push(directory);
      directory.state = inspect(fd, path);
      parent = fd;
    }
    return use(parent, name, () => {
      for (const directory of directories) {
        const check = openEntry(
          directory.parent,
          directory.name,
          directoryFlags,
          path,
        );
        try {
          if (
            check < 0 ||
            inspect(check, path).identity !== directory.state.identity
          )
            throw new Error(`Control directory changed while reading ${path}.`);
        } finally {
          if (check >= 0) $.close(check);
        }
      }
    });
  } finally {
    for (const { fd } of directories.reverse()) $.close(fd);
  }
}

function readEntry(root, path, limit) {
  return walk(root, path, (parent, name, confirmDirectories) => {
    const observed = openEntry(parent, name, observationFlags | noFollow, path);
    if (observed < 0) return undefined;
    try {
      if (inspect(observed, path).type !== fileType)
        throw new Error(`Control is not a regular file: ${path}.`);
      const before = inspect(observed, path, true);
      if (limit === undefined && before.size > BigInt(byteLimit))
        throw new Error(`Control exceeds 8 MiB: ${path}.`);
      const fd = openEntry(parent, name, nonBlocking | noFollow, path);
      if (fd < 0) throw new Error(`Control disappeared while reading ${path}.`);
      try {
        const current = inspect(fd, path, true);
        if (!current.data.isEqualToData(before.data))
          throw new Error(`Control changed before reading ${path}.`);
        const handle =
          $.NSFileHandle.alloc.initWithFileDescriptorCloseOnDealloc(fd, false);
        const size = Math.min(Number(before.size), limit ?? byteLimit);
        const complete = BigInt(size) === before.size;
        const bytes = handle.readDataOfLength(size + Number(complete));
        const check = openEntry(
          parent,
          name,
          observationFlags | noFollow,
          path,
        );
        try {
          if (
            Number(bytes.length) !== size ||
            check < 0 ||
            !inspect(check, path, true).data.isEqualToData(before.data)
          )
            throw new Error(`Control changed while reading ${path}.`);
          confirmDirectories();
        } finally {
          if (check >= 0) $.close(check);
        }
        const buffer = new Buffer(bytes);
        return limit === undefined ? buffer : { buffer, complete };
      } finally {
        $.close(fd);
      }
    } finally {
      $.close(observed);
    }
  });
}

function listTranscripts(root, fd, path) {
  const list = walk(fd, path + "/.", (directory, _name, confirm) => {
    const manager = $.NSFileManager.defaultManager;
    const entries = manager.contentsOfDirectoryAtPathError(
      root + "/" + path,
      null,
    );
    if (!entries.js) throw new Error("Cannot read this gallery week.");
    const names = ObjC.deepUnwrap(entries)
      .filter((name) => name.endsWith(".txt") || name.endsWith(".md"))
      .sort();
    for (const name of names) {
      const file = openEntry(
        directory,
        name,
        observationFlags | noFollow,
        path,
      );
      try {
        if (
          file < 0 ||
          inspect(file, name).type !== fileType ||
          inspect(file, name, true).size === 0n
        )
          throw new Error("A transcript is missing, empty or linked.");
      } finally {
        if (file >= 0) $.close(file);
      }
    }
    confirm();
    return names;
  });
  if (!list) throw new Error("Missing gallery week in this folder.");
  return list;
}

export function observeDirectory(root, path, use) {
  return walk(root, `${path}/.`, (directory, _, confirm) => {
    const fd = openEntry(
      directory,
      ".",
      directoryOnly | nonBlocking | noFollow,
      path,
    );
    if (fd < 0) return undefined;
    try {
      const before = inspect(fd, path).data;
      const result = use(fd, (name, limit) => readEntry(fd, name, limit));
      if (!inspect(fd, path).data.isEqualToData(before)) return undefined;
      confirm();
      return result;
    } finally {
      $.close(fd);
    }
  });
}

export function withModule(root, read) {
  if (
    !/^\/(?:[^/\0]+\/)*[^/\0]+$/u.test(root) ||
    root.split("/").some((part) => part === "." || part === "..")
  )
    throw new Error("Use a readable, resolved absolute Module directory.");
  // Prevent dataless materialization and avoid changing tracked access times.
  if (
    $.setiopolicy_np(materializeDataless, processScope, disablePolicy) !== 0 ||
    $.setiopolicy_np(updateAccessTime, processScope, disablePolicy) !== 0
  )
    throw new Error("Cannot establish read-only materialized-file policy.");
  const fd = openRoot(root);
  try {
    const state = inspect(fd, root);
    if (state.type !== directoryType)
      throw new Error("Module root is not a directory.");
    const result = read(
      (path) => readEntry(fd, path),
      (path) => listTranscripts(root, fd, path),
      fd,
    );
    const check = openRoot(root);
    try {
      if (inspect(check, root).identity !== state.identity)
        throw new Error("Module directory changed during observation.");
    } finally {
      $.close(check);
    }
    return result;
  } finally {
    $.close(fd);
  }
}

class Buffer {
  constructor(data) {
    this.data = data;
    this.byteLength = Number(data.length);
  }

  subarray(start, end) {
    return new Buffer(
      this.data.subdataWithRange($.NSMakeRange(start, end - start)),
    );
  }

  equals(other) {
    return other.data.isEqualToData(this.data);
  }
}

export class TextEncoder {
  encode(source) {
    return new Buffer($(source).dataUsingEncoding($.NSUTF8StringEncoding));
  }
}

export class TextDecoder {
  constructor(_encoding, options) {
    this.preserveBom = options?.ignoreBOM;
  }

  decode(bytes) {
    const text = ObjC.unwrap(
      $.NSString.alloc.initWithDataEncoding(bytes.data, $.NSUTF8StringEncoding),
    );
    if (typeof text !== "string")
      throw new Error("Control contains invalid UTF-8.");
    return this.preserveBom &&
      bytes.byteLength >= 3 &&
      bytes.data.subdataWithRange($.NSMakeRange(0, 3)).isEqualToData(utf8Bom)
      ? `\uFEFF${text}`
      : text;
  }
}

export function sha256(bytes) {
  const digest = $.NSMutableData.dataWithLength(32);
  $.CC_SHA256(bytes.data.bytes, bytes.byteLength, digest.mutableBytes);
  const value = smallBytes(digest);
  let hex = "";
  for (let i = 0; i < value.byteLength; i++)
    hex += value.getUint8(i).toString(16).padStart(2, "0");
  return hex;
}

export const isAbsolute = (path) => path.startsWith("/");
export const posix = { isAbsolute };
export const win32 = { isAbsolute: (path) => /^(?:[a-z]:)?[\\/]/iu.test(path) };

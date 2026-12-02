#pragma once
#include "filesystem.hpp"

#ifdef AOS_PUBLICATION_CATALOG_PROBE
namespace publication {
#ifndef AOS_PUBLICATION_CATALOG_LOCK
void probeExternalCatalog();
#else
class ExternalCatalogLock;
struct CatalogGateProcessSlot {
  CatalogGateProcessSlot();
  ~CatalogGateProcessSlot();
  CatalogGateProcessSlot(const CatalogGateProcessSlot&) = delete;
  CatalogGateProcessSlot& operator=(const CatalogGateProcessSlot&) = delete;
};
std::shared_ptr<ExternalCatalogLock> acquireExternalCatalogLock();
void releaseExternalCatalogLock(const std::shared_ptr<ExternalCatalogLock>& lock);
std::shared_ptr<ExternalCatalogLock> lockBoundCatalogGate(
    std::shared_ptr<CatalogGateProcessSlot> processSlot,
    const std::shared_ptr<Anchor>& anchor, const std::shared_ptr<Handle>& gate,
    const std::string& leaf, const Identity& sidecar);
#endif
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
inline constexpr const char* bootstrapLedgerName = "academic-os-control-publication.jsonl";
inline constexpr const char* bootstrapNamespaceName = "academic-os-control-publication";
struct ExternalBootstrapLayout {
  std::shared_ptr<Handle> ledger, nameSpace;
};
ExternalBootstrapLayout enrolledBootstrapLayout(
    const std::shared_ptr<Anchor>& anchor, bool writable);
std::string bootstrapMetadataSeal(const ExternalBootstrapLayout& layout);
std::shared_ptr<Anchor> observeExternalBootstrapAnchor(
    const std::shared_ptr<ExternalCatalogLock>& lock);
std::shared_ptr<Anchor> checkedExternalCatalogAnchor(
    const std::shared_ptr<ExternalCatalogLock>& lock);
#endif
#ifdef AOS_PUBLICATION_CATALOG_STARTER_SHA256
void advanceExternalCatalogBootstrap(const std::shared_ptr<ExternalCatalogLock>& lock,
    const std::vector<uint8_t>& starter, bool complete);
#endif

}
#endif

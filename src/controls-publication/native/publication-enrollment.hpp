#pragma once
#include "filesystem.hpp"
#include <map>

#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
namespace publication {
struct EnrolledPublicationPlan {
  std::string generation, receipt, headSha256, receiptSha256;
  std::map<std::vector<std::string>, std::string> controls;
};
struct EnrolledPublication {
  std::shared_ptr<Handle> candidate, admin, internal, generations, retained, staging, receipts;
  EnrolledPublicationPlan plan;
  std::string generationStage;
};

std::shared_ptr<Interval> beginExternalPublicationInterval(
    const std::shared_ptr<ExternalCatalogLock>& lease,
    const std::shared_ptr<Anchor>& anchor);
void bindEnrolledPublicationPlan(const std::shared_ptr<Interval>& interval,
                                EnrolledPublicationPlan plan);
bool enrolledPublicationTarget(const std::shared_ptr<Interval>& interval,
                               const std::shared_ptr<Handle>& handle);
void requireEnrolledPublicationChild(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& parent, const std::string& name, bool directory);
void requireEnrolledPublicationWrite(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& file, const std::vector<uint8_t>& bytes, bool append);
void requireEnrolledPublicationPromotion(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& source, const std::shared_ptr<Handle>& destinationParent,
    const std::string& destinationName, bool exclusive);
void requireEnrolledPublicationHead(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& parent, const std::string& temporaryName,
    const std::string& headName, const Identity* oldObject);
}
#endif

import type {
  AcceptedDecision,
  AssessmentReviewV2,
  Check,
  Fragment,
} from "../controls/generated/module-verification-1.js";
import type { VerificationModule } from "./module.js";
import { malformed, sameBinding } from "./packets.js";

type Applicability = Extract<
  AcceptedDecision["subject"],
  { kind: "rubric-applicability" }
>;

export function requireRetainedAssessment(
  module: VerificationModule,
  check: Extract<Check, { kind: "assessment" }>,
  review: AssessmentReviewV2,
): void {
  const decisions = new Map<string, Applicability>();
  const sources = new Set([check.question.id]);
  for (const { id } of check.applicabilityDecisions) {
    const decision = module.acceptedDecision(id)?.subject;
    if (
      decision?.kind !== "rubric-applicability" ||
      decision.module !== module.selected.shape.head.module ||
      decision.component !== review.component ||
      !sameBinding(decision.question, review.question.bytes) ||
      !sameBinding(decision.submission, review.submission.bytes)
    )
      continue;
    decisions.set(id, decision);
    sources.add(decision.fragment.source.id);
  }

  const requireSource = (id: string) => {
    if (
      !sources.has(id) ||
      module.observation(id)?.reference.kind !== "evidence"
    )
      malformed(
        "Assessment cited a source outside the exact request and applicable rubric.",
      );
  };
  const requireFragment = (fragment: Fragment) => {
    requireSource(fragment.source.id);
    module.fragment(fragment);
    if (
      fragment.source.id !== check.question.id &&
      ![...decisions.values()].some((decision) =>
        within(fragment, decision.fragment),
      )
    )
      malformed("Assessment fragment lies outside the accepted rubric range.");
  };
  const requireRubric = (fragment: Fragment, decisionId: string) => {
    requireFragment(fragment);
    const accepted = decisions.get(decisionId)?.fragment;
    if (!accepted || !within(fragment, accepted))
      malformed("Assessment did not bind an exact applicable rubric decision.");
  };
  for (const criterion of review.criteria) {
    if (criterion.applicability === "unresolved") {
      requireFragment(criterion.fragment);
      continue;
    }
    if (criterion.applicability === "excluded") {
      requireRubric(criterion.fragment, criterion.decision.id);
      continue;
    }
    const { basis, allocation } = criterion;
    if (basis.kind === "rubric")
      requireRubric(basis.fragment, basis.applicabilityDecision.id);
    else for (const source of basis.sources) requireFragment(source);
    for (const { id } of criterion.observations) requireSource(id);
    if (allocation.kind === "numeric")
      requireFragment(allocation.allocationSource);
    if (allocation.kind === "qualitative")
      for (const { descriptor } of allocation.bands)
        requireFragment(descriptor);
  }
  if (review.aggregate.kind === "numeric-estimate")
    requireFragment(review.aggregate.aggregationSource);
}

function within(fragment: Fragment, accepted: Fragment): boolean {
  const slice = fragment.location;
  const scope = accepted.location;
  return (
    fragment.source.id === accepted.source.id &&
    sameBinding(fragment.extraction, accepted.extraction) &&
    slice.kind === scope.kind &&
    (slice.kind !== "page-text" ||
      scope.kind !== "page-text" ||
      slice.page === scope.page) &&
    slice.start >= scope.start &&
    slice.length <= scope.length - (slice.start - scope.start)
  );
}

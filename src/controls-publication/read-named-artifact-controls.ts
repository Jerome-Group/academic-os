import { refuse } from "./failure.js";
import type { NamedArtifactPlacementSelection } from "./generated/publication-contract-1.js";
import { projectSettledNamedArtifacts } from "./named-artifact-controls.js";
import {
  namedPlacementSelectionsForCandidate,
  readSettledPlacementMembers,
} from "./native-named-placement.js";
import type { PublicationStore } from "./store.js";

export function readNamedArtifactControls(
  store: PublicationStore,
  candidateId: string,
  selections?: readonly NamedArtifactPlacementSelection[],
) {
  const owned = namedPlacementSelectionsForCandidate(store, candidateId);
  if (!selections) {
    if (owned.length > 0)
      refuse(
        "unsupported-effect",
        "This candidate requires publication with its settled named placements.",
      );
    return undefined;
  }
  const byRequest = new Map(
    owned.map(({ requestId, settlementSha256 }) => [
      requestId,
      settlementSha256,
    ]),
  );
  if (
    new Set(selections.map(({ requestId }) => requestId)).size !==
      selections.length ||
    selections.length !== owned.length ||
    selections.some(
      ({ requestId, settlementSha256 }) =>
        byRequest.get(requestId) !== settlementSha256,
    )
  )
    refuse(
      "evidence-mismatch",
      "Publication requires the exact set of named placement settlements for this candidate.",
    );
  const placements = selections.flatMap(({ requestId, settlementSha256 }) => {
    const settled = readSettledPlacementMembers(store, {
      requestId,
      expectedSettlementSha256: settlementSha256,
    });
    return settled.members.map(
      ({
        operation,
        file,
        operationSha256,
        sourceReceiptSha256,
        sourceMemberOrdinal,
      }) => ({
        candidateId: settled.candidateId,
        operation,
        file,
        binding: { operationSha256, sourceReceiptSha256, sourceMemberOrdinal },
      }),
    );
  });
  return {
    ...projectSettledNamedArtifacts(candidateId, placements),
    settlementCount: selections.length,
  };
}

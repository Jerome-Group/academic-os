---
name: verify
description: Inspect and run the bound synthetic verification kit for Module {moduleCode}.
---

# Verify {moduleCode}

Use Node 24. Keep the exported tree together and retain the manifest SHA-256
from the compiler result. Before invoking Node, compare the size and SHA-256 of
`.agents/skills/verify/run.mjs` with the runner binding in the independently
retained compilation release anchor.

    node .agents/skills/verify/run.mjs doctor --manifest-sha256 <digest>

The doctor checks exact manifest, plan and runtime bytes. A healthy result
records kit integrity. Read the feature index and plan for declared checks
and prerequisites.

Install the independently bound release and fixture manifest in `release/`
and `fixtures/` beside `run.mjs`. Place the fixed `run-retention/anchor.json`
beside them and bind it to a private owner outside the export. Run with the
exact packet and compilation digest.

    node .agents/skills/verify/run.mjs drive --manifest-sha256 <digest> --input <run-packet-file|->

Read the retained proof and evidence under the returned claim. Record build
and review prerequisites that remain unmet. Verification readiness requires
independently accepted review evidence.

## Assessment and mathematical review

Ground each judgment in the exact task, attempt and cited sources. Apply a
declared kit check only when that evidence establishes its applicability.
When the controlling rubric explicitly orders qualitative levels, state the
selected level and its place in that order. Cite the rubric definition.
When a proposal gives a conditional review method, assess its conditions and
logic. Apply it to the supplied evidence. State whether the method is sound
and whether the evidence meets its conditions. Describe gaps in the written
application separately.
For a proof task without a controlling marking source, give a qualitative
verdict and independently derive or refute the claim.

{features}

---
name: verify
description: {scopeDescription} for Module {moduleCode}.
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

{scopeInstructions}

## Assessment and mathematical review

Ground each judgment in the exact task, attempt and cited sources. Apply a
declared kit check only when that evidence establishes its applicability.
Label every qualitative rubric judgment and numeric estimate **Unofficial
assessment** in the same response as the judgment or estimate.
When the controlling rubric explicitly orders qualitative levels, state the
selected level and its place in that order. Cite the rubric definition.
When a proposal gives a conditional review method, assess its conditions and
logic. Apply it to the supplied evidence. State whether the method is sound
and whether the evidence meets its conditions. Describe gaps in the written
application separately.
For a proof task without a controlling marking source, give a qualitative
verdict and independently derive or refute the claim.

{features}

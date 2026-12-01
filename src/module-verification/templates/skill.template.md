---
name: verify
description: Inspect the bound verification kit for candidate Module {moduleCode}.
---

# Verify {moduleCode}

Use Node 24. Keep the exported tree together and retain the manifest SHA-256
from the compiler result. Verify that the export matches that digest.

    node .agents/skills/verify/run.mjs doctor --manifest-sha256 <digest>

The doctor checks exact manifest, plan and runtime bytes. A healthy result
records kit integrity. The feature index and plan list declared work and
prerequisites. A checker run and independently accepted review evidence are
required to establish verification readiness.

{features}

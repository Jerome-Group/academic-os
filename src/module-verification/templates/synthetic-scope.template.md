Install the independently bound release and fixture manifest in `release/`
and `fixtures/` beside `run.mjs`. Place the fixed `run-retention/anchor.json`
beside them and bind it to a private owner outside the export. Run with the
exact packet and compilation digest.

    node .agents/skills/verify/run.mjs drive --manifest-sha256 <digest> --input <run-packet-file|->

Read the retained proof and evidence under the returned claim. Record build
and review prerequisites that remain unmet. Verification readiness requires
independently accepted review evidence.

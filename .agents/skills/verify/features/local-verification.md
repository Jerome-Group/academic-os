# Repository pull-request verification

Follow the [operator procedure](../../../../docs/agents/capabilities.md#protected-pull-request-verification)
to prepare offline inputs, publish through the required App, verify the effective check and
squash the reviewed head. Read back the App ID, proof digest, head, base and resulting tree.

## Drive locally

From a clean committed checkout on verified external storage, run the same repository adapter.

```sh
bin/academic-os schema
bin/academic-os repo-verify --output "$aos_report" --base "$base"
```

Set `aos_report` to a new absolute directory outside the checkout. Set `JAVA` to a verified
Java 21 executable. Compare the report's head, base and tree with Git and check each expected
name and log digest. For the selected owners, require the exact normal and expected-failure
model cases and every named compiled runtime case from each owner. Missing, skipped, duplicate and
failed required cases refuse the proof.

The gate selects affected owners from the protected base and candidate source bindings,
owner skill changes, feature journeys and registered tests. Gate policy changes and unbound
code changes select every owner. The local-verification controls always run. Read the
selection, model results and runtime commands in the retained logs.

Run a separate external journey for the affected product behavior. The App sandbox has no network access. Activity and Operations tests run the production
Node HTTP parser and request handler over local in-memory streams in that sandbox. Run the
ordinary host workflow to verify TCP listeners and keep that receipt with the reviewed head.
Use `repo-verify --host-runtime` for the recorded host plan. Compare its exact coordinates,
case list and logs with the App proof before delivery. Use each feature's instructions for
installed service observations.

## Controls

Run the [formal skill](../../local-verification/SKILL.md) for stale, missing and failed
evidence controls. Test an incorrect base and require refusal. Use the current protected
policy when observing the App check. A superseded head or base refuses before use.

Run `bin/academic-os repo-models --output "$aos_models"` from a clean revision to inspect
registered models directly. Select owners with repeatable `--subsystem ID`. Require the
observed state count or named counterexample and matching log digest. The inventory includes
the secondary flows in [repo-model-cases.json](../../../../repo-model-cases.json).

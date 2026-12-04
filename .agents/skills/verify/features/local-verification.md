# Repository pull-request verification

The repository owns `scripts/verify-pr.py`, its credential scan, child commands,
required check names and result validation. The vendored `github_pr_status.py`
handles GitHub candidate coordinates and status reporting. Changes to the
verification gate are reviewed and delivered in this repository.

Use [capability evidence](../../../../docs/agents/capabilities.md) for the normal
invocation. Run trusted protected-main tools against a separate clean candidate
containing current protected main. A new private RAID0 evidence directory receives
the receipt and command logs. The external-storage launcher verifies runtime paths.

Run `python3 -B scripts/test_verify_pr.py` for the real report parser and
failure-path controls. Run `python3 -B scripts/test_github_pr_status.py` for
candidate and status controls when changing the shared helper.
A failed child, missing child or stale candidate must refuse success. Attempt a
dry run with an incorrect head and require refusal before project execution.
After a real publication, read GitHub's commit status and effective branch rules.
Require the observed head, `local-verification` success and strict base freshness.

The receipt records the submitted head and base, every command's exit and output
digests, and the published status identity. It establishes the executed baseline
checks. Choose further subsystem profiles and live journeys for behavior changes.
Use the [formal skill](../../local-verification/SKILL.md) for the model, source
binding, failure and recovery transitions and deliberately broken control.

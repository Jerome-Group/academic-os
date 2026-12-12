# Academic OS issues

Triage requests as GitHub issues. Keep coursework and provider diagnostics private.
Use the existing issue for a repair. Leave labels and lifecycle owned by an
automation to that automation. Authorized delivery can start directly with a PR.

Structured queues pair one state (`needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human` or `wontfix`) with one category (`bug`, `decision` or `task` for
an enhancement). In a Wayfinder map the `wayfinder:*` label is the category.
Take the first unassigned child in map order with all GitHub blockers closed.
Claim it before other writes and link the outcome from the map.

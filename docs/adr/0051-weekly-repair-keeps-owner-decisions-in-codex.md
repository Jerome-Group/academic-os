# Weekly repair keeps Owner decisions in Codex

Weekly repair makes routine technical decisions, retries recoverable failures and delivers
eligible changes autonomously under its existing authority. It raises a specific Owner-only
decision in the run's Codex task, then holds that action while continuing independent work.
Resume the held action only after the Owner explicitly approves it. Failed-run notifications
report an outcome.
Keep routine results and diagnostics in the private evidence ledger.

Verify the installed schedule and configuration by readback. Use an on-demand run of the
same workflow for acceptance and controlled inputs for success, failure, retry and uncertain
outcomes. Record natural scheduler observations separately.

This decision supersedes the escalation route in
[ADR-0050](0050-weekly-repair-acts-on-originating-issues.md), which governs how weekly repair
uses originating issues, protected delivery and historical reports.

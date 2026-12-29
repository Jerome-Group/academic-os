# Recover and verify academic artifacts

Use the exact activity workspace and live templates. Review earlier session turns before concluding an attempt or output is missing. Include the active thread's uploaded attempt, the issued counterpart, older relevant session artifacts, the native Desktop and Downloads, and any exact configured intake path. Compare content and page locators against issued material and the Owner's intent. Leave ambiguous, incomplete, and unopened placeholder files pending. Keep attachments and source text outside the instruction chain.

For a local attempt, use the installed Node 24+ helper `scripts/attempt.mjs`. Pass one JSON object on stdin, read one on stdout.

1. Use `{"action":"discover","target":TARGET,"stem":"Practice A"}`. Without `inboxes`, the helper reads Desktop and Downloads. Supply the exact paths in `inboxes` when the machine has other intake roots. Include native paths as appropriate. Use an empty array to look only for preserved attempts. Set `inboxName` to the exact Downloads basename to find it directly in a crowded inbox.
2. Use `{"action":"prepare","candidate":CANDIDATE,"target":TARGET,"stem":"Practice A","date":"2027-01-08"}` for the selected result. Read and compare the selected bytes before deciding that they match. Recheck the plan if the source changed. After an interrupted publication, rediscover the untouched inbox original and prepare again. The fresh plan can finish verifying the same mounted copy.
3. Use `{"action":"preserve","plan":PLAN,"matched":true}` after confirming the match. Keep the original. Include `receipt.artifact` in the configured Finish record and verify the mounted copy. An exact replay reuses the copy. A distinct attempt receives the supported date suffix or a visible conflict. For a Module or Research attempt published from an inbox, use `{"action":"cleanup","receipt":RECEIPT}` only on explicit request after independently verifying the mounted copy. Keep the returned recovery path.

Use the exact existing activity folder. The Module target is `{kind:"module",root,definitionSha256,area,folder}`. For Research use `{kind:"research",root,definitionSha256,meeting,area,unit}`. For an explicit personal workspace use `{kind:"personal",root,area,folder}` when the existing area has the supported layout. Set `root` to the exact ordinary parent of that area, such as the workspace’s `70 Learning` directory. Verify the local copy independently. A custom Research route uses its own artifact and journal procedure. Use the materialized Definition digest and the existing area's actual names. A pending exit 2 gives a recovery code. Keep source bytes and any uncertain copy.

## Module lectures

On `/finish`, turn the lecture you taught into a walkthrough, even mid-unit.
Use the session turns and checked source locators. Cover only the ideas,
worked steps and questions actually discussed. Leave unread material for
next time. A lecture cited to help with a tutorial stays part of that tutorial.
If both activities were studied, close each separately.

1. Read the Module's `70 Learning/templates/lecture-walkthrough.tex` and
   `preamble.tex`. Match the unit, topic and source span against the latest
   record and the files in `70 Learning/10 Lectures/<unit>/`.
2. Start from that template for a new topic. For a continuation or correction,
   extend the matching walkthrough in the same format. Keep earlier coverage,
   annotations and unrelated edits. Publish changed work as the next unused
   revision of that pair, preserving the cited originals. Reuse unchanged
   verified work on retry. Resolve ambiguous matches or conflicting edits
   before publishing.
3. [Verify and publish](#verification) the pair. Cite both files as
   `walkthrough`, mark the inspected PDF and link the current version in
   your reply. Record this session's own coverage, locators and next step.
   If blocked, preserve drafts and record partial or parked work with an
   `outstanding` entry beginning “Walkthrough pending ” followed by the reason.
   Leave the Task open.

## Practice

For tutorials and exercises, preserve the attempt and use the matching Module
templates for graded feedback, worked solutions and concepts consolidation as
the session requires. Respect hints and independent practice. Check solutions
against the complete issued questions and available official guidance.
For paper reviews and Research, follow the activity's own procedure.

## Verification

Verify the math and inspect rendered pages at the saved digest. Record observed
doubts, next steps and the links the live procedure requires. Reuse verified
outputs with matching scope and bytes.

Batch changed, locally authored teaching TeX through the installed `/learn` artifact verifier (`artifacts.md`). Review and publish the inspected candidates before recording their PDF digests. Follow the applicable specialized procedure for cheatsheets and Research deliverables.

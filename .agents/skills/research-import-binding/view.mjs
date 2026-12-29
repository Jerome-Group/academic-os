export const title = "Research Definition and project-root NTULearn checks";

const labels = {
  Copy: "Verified programme copy",
  Interrupted: "Source Register exchange interrupted",
  Registered: "Edition registered once and queued",
  Held: "Preserved for review",
  Pending: "Awaiting Research audit or import",
  Reading: "Canonical Definition accepted",
  Checking: "Controls read",
  Auditing: "Definition recheck passed",
  Clear: "No project-root mirror flagged",
  Decision: "Project-root directory requires classification",
  Failed: "Non-directory entry fails audit",
  Refused: "Controls read refused",
  Routed: "Course routed to the Research project",
  RouteRefused: "Research route refused",
};

export const state = ({ phase }) => labels[phase];

export function step(action, _from, to) {
  switch (action) {
    case "ReadDefinition":
      return {
        Valid: "read the closed JSON Definition",
        Missing: "canonical Definition missing",
        Invalid: "canonical Definition invalid",
        Nonordinary: "canonical Definition path has unsafe kind",
      }[to.opening];
    case "ReadControls":
      return "read the project controls";
    case "RecheckDefinition":
      return {
        Same: "reread the same ordinary Definition bytes",
        Changed: "Definition digest changed",
        Missing: "Definition disappeared",
        Invalid: "Definition became invalid",
        NonordinarySameBytes: "Definition became nonordinary",
      }[to.closing];
    case "ClassifyRoot":
      return {
        Absent: "NTULearn is absent",
        Directory: "find an unclassified NTULearn directory",
        File: "find a non-directory NTULearn entry",
        Symlink: "find a non-directory NTULearn entry",
        Other: "find a non-directory NTULearn entry",
      }[to.mirror];
    case "ResolveOwner":
      return {
        Matches: "configured project and course ID match the Definition",
        WrongCourse: "course ID differs from the Definition",
        Unbound: "Definition has no course ID",
        WrongProject: "configured project differs from the Definition",
      }[to.agreement];
    case "ReviewEdition":
      return `check receipt and project bytes · ${to.citation}`;
    case "StageCopy":
      return "publish the exact copy and citation";
    case "Recover":
      return "recheck the pending exchange";
    case "Done":
      return "keep the result";
  }
}

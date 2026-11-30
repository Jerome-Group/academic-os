export const title = "Recoverable Module YAML retirement";
const phases = {
  Requested: "Retirement requested",
  Observed: "Observe JSON lineage and backup filesystem",
  Staged: "Exact source plan retained",
  Changed: "Source or authority changed",
  Current: "No legacy YAML to retire",
  Backed: "Independent originals verified",
  Retired: "Live YAML moved into recovery",
  Refused: "Retirement refused",
};
export const state = ({ phase }) => phases[phase];
export const step = (action) =>
  ({
    Observe: "read exact sources and authority",
    Stage: "retain the approved source plan",
    Change: "observe changed input",
    ConfirmEmpty: "reread absent paths without writing",
    Backup: "sync and reread originals independently",
    Move: "move exact live paths into recovery",
    Refuse: "preserve live paths",
    Done: "return observed result",
  })[action];

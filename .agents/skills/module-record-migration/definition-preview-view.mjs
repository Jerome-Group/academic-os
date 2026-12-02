export const title = "Canonical Definition preview";

export function state({ phase, source, identity, competing, closing }) {
  switch (phase) {
    case "observed":
      return source === "exact" && identity === "matched" && !competing
        ? "Exact legacy Definition and identity"
        : "Inputs cannot produce a Definition";
    case "projected":
      return "Canonical Definition projected";
    case "confirmed":
      return closing === "unchanged"
        ? "Closing observations match"
        : "An input changed";
    case "previewed":
      return "Unadmitted preview returned";
    case "refused":
      return "Preview refused";
    default:
      return "Awaiting legacy inputs";
  }
}

export function step(action, _from, to) {
  switch (action) {
    case "Observe":
      return "observe Definition, identity and competing paths";
    case "Project":
      return to.phase === "projected"
        ? "validate and project"
        : "refuse invalid inputs";
    case "Confirm":
      return "reread inputs";
    case "Return":
      return to.phase === "previewed"
        ? "return Definition and proposed evidence"
        : "refuse changed inputs";
    default:
      return null;
  }
}

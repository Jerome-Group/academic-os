export const title = "Research metadata authority";
export function state({ phase, selected, kindChanged, digestChanged }) {
  if (phase === "Pending") return "Awaiting controls";
  if (phase === "Observed") return "Canonical Definition observed";
  if (phase === "Reading")
    return selected === "JSON"
      ? "JSON controls selected"
      : "Retained YAML controls selected";
  if (phase === "Checking")
    return kindChanged || digestChanged
      ? "Closing authority differs"
      : "Closing authority matches";
  if (phase === "Returned") return "Controls returned";
  return selected === "Refused"
    ? "Invalid canonical authority refused"
    : "Changed authority refused";
}
export const step = (action, from, to) =>
  ({
    Observe: "observe canonical Definition and staged registers",
    Select: "select by canonical Definition presence and validity",
    ObserveClosing: "read selected controls and recheck Definition",
    CheckClosing:
      to.phase === "Refused"
        ? "refuse changed Definition kind or digest"
        : from.kindChanged || from.digestChanged
          ? "return controls despite changed authority"
          : "return controls from matching authority",
    Done: null,
  })[action];

export const title = "Module record authority and readback";

export function state({ phase, authority, bytes, sameSelector }) {
  if (phase === "Start") return "Awaiting Module observation";
  if (phase === "Observed") {
    if (authority === "legacy" || authority === "canonical")
      return "Existing authority found";
    if (authority === "selected") return "JSON record selector found";
    if (authority === "wrong-term")
      return "Selector conflicts with configured semester";
    return "Record authority unavailable or contested";
  }
  if (phase === "BytesRead" && authority === "canonical") {
    if (bytes === "missing-head")
      return "Canonical head missing from inventory";
    if (bytes === "different-head")
      return "Canonical head differs from observation";
    if (bytes === "changed-generated-member")
      return "Generated control differs from the selected bytes";
    return "Canonical generation read under the observed head";
  }
  if (phase === "BytesRead" && bytes === "middle-only-head")
    return "Canonical head appeared between observations";
  if (phase === "BytesRead")
    return bytes === "exact"
      ? "Selected records verified"
      : "Selected records invalid";
  if (phase === "Confirmed")
    return sameSelector ? "Authority unchanged" : "Authority changed";
  if (phase === "Accepted") return "Selected records returned";
  if (phase === "CanonicalReturned")
    return bytes === "exact" && sameSelector
      ? "Canonical generation returned"
      : "Canonical view returned under another head";
  if (phase === "Unselected") return "Existing authority reported";
  return "Observation refused";
}

const labels = {
  Observe: "inspect the exact authority paths",
  ConcludeUnselected: "report the existing authority",
  RefuseInvalid: "refuse ambiguous or unreadable authority",
  ReadSelected: "read the selected record paths",
  ReadCanonical: "read the canonical head and generation",
  ReadMiddleOnlyHead: "see a canonical head during collection only",
  ConfirmSelector: "observe the authority again",
  Return: "decide the result",
  Done: "read completes",
};

export function step(action) {
  return labels[action];
}

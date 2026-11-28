export const title = "Morning curation handoff";

export function state(values) {
  if (values.phase === "Pending") return "Awaiting Module observation";
  if (values.phase === "Observed")
    return values.missing >= 2 ? "Bulk absence observed" : "Module observed";
  if (values.missing >= 2 && values.bulk === 0)
    return "Bulk absence mixed into daily work";
  if (values.bulk > 0) return "Daily work and parked bulk count ready";
  return "Daily work ready";
}

export function step(action) {
  if (action === "ObserveModule") return "inspect current paths and register";
  if (action === "PrepareDailyWorkOrder") return "prepare daily work order";
  return "handoff complete";
}

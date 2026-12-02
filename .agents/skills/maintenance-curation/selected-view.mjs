export const title = "Morning Maintenance authority";

export const state = (value) => {
  switch (value.phase) {
    case "Prepared":
      if (value.authority === "Competing") return "Competing selectors";
      if (value.authority === "Generated")
        return value.matches
          ? "Generated selection"
          : "Generated selection changed";
      return value.matches
        ? "Writable input prepared"
        : "Writable input changed";
    case "Child":
      return value.authority === "Generated"
        ? "Generated child started"
        : "Child started";
    case "Observed":
      return "Child finished";
    case "Done":
      return value.verified ? "Result verified" : "Result rejected";
    case "ReadOnly":
      return "Private structural observation";
    case "Refused":
      return "Refused before launch";
  }
};

export const step = (action) =>
  ({
    ChangeBefore: "input bytes or selection change",
    Dispatch: "apply the writer gate",
    ObserveGenerated: "recheck the generated selection",
    RefuseCompeting: "reject competing authority",
    Child: "inspect the child's effects",
    Reconcile: "recheck write evidence",
  })[action] ?? null;

export const title = "Evaluation history refresh and revision pin";

const labels = {
  idle: "Refresh idle",
  receiving: "Profile stream staged",
  verified: "Complete reader exit verified",
  rejected: "Publication unchanged",
  published: "Profile snapshot published",
};

export function state({ phase, pin }) {
  const label = labels[phase];
  return pin[1] === "none" ? label : label + ", evaluation revision pinned";
}

const actions = {
  BeginRefresh: "request a profile refresh",
  ValidateEnd: "validate the complete stream and reader exit",
  RejectRefresh: "discard the failed refresh",
  CommitProfile: "commit the profile snapshot",
  PinRevision: "pin eligible current evidence",
};

export function step(action) {
  return actions[action];
}

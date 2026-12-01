export const title = "Module Context conversion preview";

export function state({ phase, authority, current, covered }) {
  if (phase === "observed") return `Observed ${authority} authority`;
  if (phase === "partitioned")
    return covered ? "All source bytes accounted for" : "Source bytes omitted";
  if (phase === "checked")
    return current ? "Inputs still match" : "An input has changed";
  if (phase === "previewed")
    return current && covered ? "Preview returned" : "Invalid preview returned";
  return phase === "start" ? "Awaiting Module observation" : "Preview refused";
}

const steps = {
  Observe: "observe the configured Module",
  Refuse: "refuse invalid authority",
  Partition: "classify ordered byte spans",
  Confirm: "reread source and authority",
  Return: "return the preview or refusal",
  Done: "request ends",
};

export function step(action) {
  return steps[action];
}

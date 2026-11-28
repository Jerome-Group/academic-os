export const title = "Seed stage ownership and publication";

const names = {
  Planned: "Seed plan accepted",
  StageCreated: "Stage ownership observed",
  Staged: "Seed payload staged",
  Published: "Seed payload published",
  ReadBack: "Published files verified",
  Cleaned: "Owned stage cleared",
  Complete: "Seed completion recorded",
  Refused: "Unclaimed stage refused",
};

const steps = {
  RememberClaim: "check the recorded stage claim",
  Stage: "write approved stage bytes",
  Refuse: "stop before staging",
  Publish: "publish approved paths",
  Verify: "read back published identities and bytes",
  Clean: "clear the verified owned staging tree",
  Finish: "retain the completion receipt",
  Done: "command exits",
};

export function state({ phase }) {
  return names[phase];
}

export function step(action) {
  return steps[action];
}

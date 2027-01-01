export const title = "Run selected sites";
export function state({ phase, shown }) {
  return {
    Login: "Request local sign-in or queue a filing change",
    View: "View choices",
    Check: "Check approval and origin",
    Queue: "Check next eligible site",
    Refuse: "Reject request",
    Pull: "Pull and file once",
    Result: shown ? "Verified delivery" : "Waiting or review",
    Done: "Show batch",
    Held: "Hold remaining sites",
  }[phase];
}
export function step(action) {
  return {
    Login: "approved HTTPS",
    Choose: "submit",
    Accept: "current",
    Reject: "invalid",
    Dispatch: "selected",
    Readback: "match receipt and file",
    Hold: "busy or login or drift",
    Advance: "advance",
    Reopen: "fresh selection",
  }[action];
}

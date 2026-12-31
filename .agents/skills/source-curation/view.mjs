export const title = "Module edition filing";

export function state({ phase, swap, edited, navigation }) {
  if (phase === "LocalOnly" && navigation === "none")
    return "Local lesson lost from index";
  if (phase === "Check" && edited)
    return "Interrupted filing with a local edit";
  if (phase === "Map" && swap === "mapPrepared") return "Study map staged";
  if (phase === "Map" && swap === "mapCaptured") return "Study map exchanged";
  if (phase === "Register" && swap === "registerPrepared")
    return "Register staged";
  if (phase === "Register" && swap === "registerCaptured")
    return "Register exchanged";
  return {
    Profile: "Read verified course evidence",
    ProfilePlan: "Checkpoint cited changes",
    PersonalEdit: "Profile edited during interruption",
    ProfileHeld: "Keep the prior Profile",
    ProfileWritten: "Read back the updated Profile",
    Reader: "Check saved evidence",
    Reserved: "Record the attempt before calling",
    Read: "Inspect bounded context and classify",
    Deferred: "Show the pending edition",
    Admitted: "Validate the proposed destination",
    CheckLesson: "Check the finished lesson and local recording",
    CheckAssets: "Check text and board images",
    SaveLesson: "Publish or relink the weekly lesson",
    LessonHeld: "Preserve the conflict",
    LessonReady: "Lesson available",
    Indexed: "Week links to lesson and verified media",
    LocalOnly: "Week links to local copy only",
    Check: "Read filing state",
    Checkpoint: "Prepare filing checkpoint",
    Validate: "Check target and recorded controls",
    VerifyCopy: "Place or verify the copy",
    ConfirmTarget: "Confirm binding and resource categories",
    Map: "Publish study map",
    Register: "Publish Curation Register",
    ClearCheckpoint: "Clear verified checkpoint",
    Held: "Preserve conflict for reconciliation",
    Released: "Expose verified edition",
    AwaitingReview: "Keep prior lesson and wait",
    LinkReview: "Check the frozen lesson and citations",
    FiledReview: "Verified companion beside the lesson",
    Done: "Decision recorded",
  }[phase];
}

export function step(action, from, to) {
  if (
    action === "Restart" &&
    from.phase !== "Done" &&
    from.phase !== "AwaitingReview" &&
    from.phase !== "FiledReview" &&
    from.phase !== "Held" &&
    !(from.phase === "Register" && from.swap === "registerPrepared")
  )
    return null;
  return {
    InspectFacts:
      to.phase === "ProfileHeld" ? "missing evidence" : "supported facts",
    InterruptProfile: "edit after planning",
    ApplyProfile:
      to.phase === "ProfileHeld" ? "protect personal edit" : "controls agree",
    ResumeProfile:
      to.phase === "ProfileWritten"
        ? "unchanged replay"
        : "recheck evidence and controls",
    Admit: {
      Admitted: "evidence matches",
      Reserved: "new evidence",
    }[to.phase],
    CallReader: "request classification",
    ReaderFailed: "reader failed",
    SaveAnswer: "persist answer with evidence",
    RetryReader: "retry with prior attempts recorded",
    CheckLesson:
      to.phase === "LessonHeld"
        ? "source or local edit conflicts"
        : "verified input",
    CheckAssets:
      to.phase === "LessonHeld"
        ? "attachment conflicts"
        : "verified or restored all attachments",
    SaveLesson: "verified lesson",
    PublishIndex: "publish checked links",
    MissingRecording: "recording missing and saved copy safe",
    RecheckLesson: "repeat or resume",
    ReadPlan: {
      Done: "already recorded",
      Validate: "resume checkpoint",
      Checkpoint: "new decision",
    }[to.phase],
    Checkpoint: "persist plan before publication",
    Validate: to.phase === "Held" ? "local edit found" : "controls agree",
    VerifyCopy:
      to.phase === "Held" ? "destination conflicts" : "verified copy available",
    ConfirmTarget: "binding confirmed",
    StageMap: "stage planned map",
    ExchangeMap: "exchange map files",
    VerifyMap: "verify map readback",
    StageRegister: "stage planned register",
    ExchangeRegister: "exchange register files",
    VerifyRegister: "verify register readback",
    ClearCheckpoint: "remove completed plan",
    Restart: "retry filing",
    EditMap: "edit map while stopped",
    RestoreMap: "restore recorded map bytes",
    ReleaseFeed: "confirm both records",
    ReadReturn:
      to.phase === "LinkReview" ? "matching feed" : "missing or stale return",
    VerifyReturn: to.phase === "FiledReview" ? "verified links" : "conflict",
    Done: "finish filing",
  }[action];
}

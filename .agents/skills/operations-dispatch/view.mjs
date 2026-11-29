export const title = "Operations request admission";

const requests = {
  Malformed: "Malformed message",
  Notification: "Notification without an ID",
  Unknown: "Unknown tool requested",
  InvalidArgs: "Declared tool with invalid arguments",
  Valid: "Declared tool with correct arguments",
};

export function state({ phase, request, result }) {
  if (phase === "Ready") return "Awaiting a request";
  if (phase === "Received") return requests[request];
  if (phase === "Admitted") return "Tool invocation admitted";
  return {
    ProtocolError: "Protocol error returned",
    NoResponse: "No response or invocation",
    ToolResult: "Tool returned its report",
  }[result];
}

export const step = (action) =>
  ({
    Receive: "receive",
    Admit: "verify tool and arguments",
    Refuse: "refuse before invocation",
    Drop: "ignore notification",
    Invoke: "invoke once",
    Done: "return",
  })[action];

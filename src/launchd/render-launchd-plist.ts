import type { LaunchdSchedule } from "./types.js";

export function renderLaunchdPlist(input: {
  label: string;
  programArguments: string[];
  executableSearchPath?: string;
  schedule: LaunchdSchedule;
  runAtLoad: boolean;
  standardOutPath: string;
  standardErrorPath: string;
}): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "<key>Label</key>",
    `<string>${escapeXml(input.label)}</string>`,
    "<key>ProgramArguments</key>",
    "<array>",
    ...input.programArguments.map(
      (argument) => `<string>${escapeXml(argument)}</string>`,
    ),
    "</array>",
    ...(input.executableSearchPath === undefined
      ? []
      : [
          "<key>EnvironmentVariables</key>",
          "<dict>",
          "<key>PATH</key>",
          `<string>${escapeXml(input.executableSearchPath)}</string>`,
          "</dict>",
        ]),
    ...renderSchedule(input.schedule),
    "<key>RunAtLoad</key>",
    input.runAtLoad ? "<true/>" : "<false/>",
    "<key>StandardOutPath</key>",
    `<string>${escapeXml(input.standardOutPath)}</string>`,
    "<key>StandardErrorPath</key>",
    `<string>${escapeXml(input.standardErrorPath)}</string>`,
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}

function renderSchedule(schedule: LaunchdSchedule): string[] {
  if (schedule.kind === "interval") {
    return [
      "<key>StartInterval</key>",
      `<integer>${schedule.seconds}</integer>`,
    ];
  }
  if (schedule.kind === "keep-alive") {
    return ["<key>KeepAlive</key>", "<true/>"];
  }
  const time = [
    "<key>Hour</key>",
    `<integer>${schedule.hour}</integer>`,
    "<key>Minute</key>",
    `<integer>${schedule.minute}</integer>`,
  ];
  const start = "<key>StartCalendarInterval</key>";
  if (!schedule.firstOfMonths) return [start, "<dict>", ...time, "</dict>"];
  return [
    start,
    "<array>",
    ...schedule.firstOfMonths.flatMap((month) => [
      "<dict>",
      "<key>Month</key>",
      `<integer>${month}</integer>`,
      "<key>Day</key>",
      "<integer>1</integer>",
      ...time,
      "</dict>",
    ]),
    "</array>",
  ];
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

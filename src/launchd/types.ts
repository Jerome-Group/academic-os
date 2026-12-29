export interface LaunchdCalendarIntervalSchedule {
  kind: "calendar-interval";
  hour: number;
  minute: number;
  timeZone: string;
  firstOfMonths?: readonly number[];
}

export interface LaunchdKeepAliveSchedule {
  kind: "keep-alive";
}

export type LaunchdSchedule =
  | LaunchdCalendarIntervalSchedule
  | { kind: "interval"; seconds: number }
  | LaunchdKeepAliveSchedule;

export interface LaunchdJobDescription {
  name: string;
  programArguments: string[];
  executableSearchPath?: string;
  schedule: LaunchdSchedule;
  standardOutPath: string;
  standardErrorPath: string;
}

export interface LaunchdJobTarget {
  label: string;
  plistPath: string;
  domainTarget: string;
  serviceTarget: string;
}

export interface LaunchdJobPlan extends LaunchdJobTarget {
  programArguments: string[];
  executableSearchPath?: string;
  schedule: LaunchdSchedule;
  runAtLoad: boolean;
  standardOutPath: string;
  standardErrorPath: string;
  plist: string;
}

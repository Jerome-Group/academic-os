#!/usr/bin/env node

import { writeOperationalError } from "./commands/operational-error-output.js";
import {
  isTaskOperation,
  runTasksOperateCommand,
} from "./commands/tasks-operate-command.js";
import { OperationalError } from "./operational-error.js";

const arguments_ = process.argv.slice(2);
const json = arguments_.includes("--json");

try {
  const help =
    arguments_.length === 0 ||
    arguments_[0] === "--help" ||
    arguments_[0] === "help";
  if (help || arguments_[0] === "capabilities") {
    const { runCapabilitiesCommand } = await import(
      "./capabilities/command.js"
    );
    await runCapabilitiesCommand(
      help ? ["capabilities", "index", "--json"] : arguments_,
    );
  } else if (arguments_[0] === "config" && arguments_[1] === "validate") {
    const { runConfigValidateCommand } = await import(
      "./commands/config-validate-command.js"
    );
    await runConfigValidateCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "assessment") {
    const { runAssessmentCommand } = await import(
      "./commands/assessment-command.js"
    );
    await runAssessmentCommand(arguments_.slice(1));
  } else if (arguments_[0] === "finish") {
    const { runFinishCommand } = await import("./commands/finish-command.js");
    await runFinishCommand(arguments_, json);
  } else if (arguments_[0] === "dashboard") {
    const { runDashboardCommand } = await import(
      "./commands/dashboard-command.js"
    );
    await runDashboardCommand(arguments_.slice(1));
  } else if (arguments_[0] === "papers") {
    const { runPapersCommand } = await import("./commands/papers-command.js");
    await runPapersCommand(arguments_.slice(1));
  } else if (arguments_[0] === "seed") {
    const { runSeedCommand } = await import("./commands/seed-command.js");
    await runSeedCommand(arguments_, json);
  } else if (arguments_[0] === "pinned" && arguments_[1] === "refresh") {
    const { runPinnedRefreshCommand } = await import(
      "./commands/pinned-refresh-command.js"
    );
    await runPinnedRefreshCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "setup") {
    const { runCalendarSetupCommand } = await import(
      "./commands/calendar-setup-command.js"
    );
    await runCalendarSetupCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "refresh") {
    const { runCalendarRefreshCommand } = await import(
      "./commands/calendar-refresh-command.js"
    );
    await runCalendarRefreshCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "propose") {
    const { runCalendarProposeCommand } = await import(
      "./commands/calendar-propose-command.js"
    );
    await runCalendarProposeCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "promote") {
    const { runCalendarPromoteCommand } = await import(
      "./commands/calendar-promote-command.js"
    );
    await runCalendarPromoteCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "tasks" &&
    arguments_[1] === "record-lifecycle"
  ) {
    const { runTasksRecordLifecycleCommand } = await import(
      "./commands/tasks-record-lifecycle-command.js"
    );
    await runTasksRecordLifecycleCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "apply-plan") {
    const { runTasksApplyPlanCommand } = await import(
      "./commands/tasks-apply-plan-command.js"
    );
    await runTasksApplyPlanCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "recovery") {
    const { runTasksRecoveryCommand } = await import(
      "./commands/tasks-recovery-command.js"
    );
    await runTasksRecoveryCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "restore") {
    const { runTasksRestoreCommand } = await import(
      "./commands/tasks-restore-command.js"
    );
    await runTasksRestoreCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "status") {
    const { runTasksStatusCommand } = await import(
      "./commands/tasks-status-command.js"
    );
    await runTasksStatusCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "provision") {
    const { runTasksProvisionCommand } = await import(
      "./commands/tasks-provision-command.js"
    );
    await runTasksProvisionCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "refresh") {
    const { runTasksRefreshCommand } = await import(
      "./commands/tasks-refresh-command.js"
    );
    await runTasksRefreshCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && isTaskOperation(arguments_[1])) {
    await runTasksOperateCommand(arguments_[1], arguments_.slice(1), json);
  } else if (arguments_[0] === "textbooks" && arguments_[1] === "catch-up") {
    const { runTextbooksCatchUpCommand } = await import(
      "./commands/textbooks-catch-up-command.js"
    );
    await runTextbooksCatchUpCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "textbooks" && arguments_[1] === "reconcile") {
    const { runTextbooksReconcileCommand } = await import(
      "./commands/textbooks-reconcile-command.js"
    );
    await runTextbooksReconcileCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "routine" && arguments_[1] === "morning") {
    const { runRoutineMorningCommand } = await import(
      "./commands/routine-morning-command.js"
    );
    await runRoutineMorningCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "imports" &&
    (arguments_[1] === "preflight" ||
      arguments_[1] === "register" ||
      arguments_[1] === "status" ||
      arguments_[1] === "file")
  ) {
    const { runImportsCommand } = await import("./commands/imports-command.js");
    await runImportsCommand(arguments_[1], arguments_.slice(1), json);
  } else if (arguments_[0] === "learning" && arguments_[1] === "exercise") {
    const { runLearningExerciseCommand } = await import(
      "./commands/learning-exercise-command.js"
    );
    await runLearningExerciseCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "learning" && arguments_[1] === "materials") {
    const { runLearningMaterialsCommand } = await import(
      "./commands/learning-materials-command.js"
    );
    await runLearningMaterialsCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "offering" && arguments_[1] === "readiness") {
    const { runOfferingReadinessCommand } = await import(
      "./commands/offering-readiness-command.js"
    );
    await runOfferingReadinessCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "module" && arguments_[1] === "profile") {
    const { runModuleProfileCommand } = await import(
      "./commands/module-profile-command.js"
    );
    await runModuleProfileCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "module" && arguments_[1] === "inspect") {
    const { runModuleInspectCommand } = await import(
      "./commands/module-inspect-command.js"
    );
    await runModuleInspectCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "audit") {
    const { runAuditCommand } = await import("./commands/audit-command.js");
    await runAuditCommand(arguments_, json);
  } else {
    throw new OperationalError(
      "invalid-arguments",
      "Unknown command. Discover actions with academic-os capabilities index --json.",
    );
  }
} catch (error) {
  writeOperationalError(error, json);
}

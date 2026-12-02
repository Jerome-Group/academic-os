#!/usr/bin/env node
import { runModuleRecordRetireYamlCommand } from "./commands/module-record-retire-yaml-command.js";
import { runModuleRecordUpdateCommand } from "./commands/module-record-update-command.js";
import { runMigrationActivateRecordsCommand } from "./commands/migration-activate-records-command.js";

import { runMigrationInventoryCommand } from "./commands/migration-inventory-command.js";
import { runMigrationPreviewContextCommand } from "./commands/migration-preview-context-command.js";
import { runMigrationReadRecordsCommand } from "./commands/migration-read-records-command.js";
import { runMigrationRecordsCommand } from "./commands/migration-records-command.js";
import { runMigrationStageTextbookCommand } from "./commands/migration-stage-textbook-command.js";
import { runCapabilitiesCommand } from "./capabilities/command.js";
import { runAuditCommand } from "./commands/audit-command.js";
import { runCalendarPromoteCommand } from "./commands/calendar-promote-command.js";
import { runCalendarProposeCommand } from "./commands/calendar-propose-command.js";
import { runCalendarRefreshCommand } from "./commands/calendar-refresh-command.js";
import { runCalendarSetupCommand } from "./commands/calendar-setup-command.js";
import { runConfigValidateCommand } from "./commands/config-validate-command.js";
import { runCurationMigrateCommand } from "./commands/curation-migrate-command.js";
import { runCurationRederiveCommand } from "./commands/curation-rederive-command.js";
import { runImportsPreflightCommand } from "./commands/imports-preflight-command.js";
import { runImportsStatusCommand } from "./commands/imports-status-command.js";
import { runLearningExerciseCommand } from "./commands/learning-exercise-command.js";
import { runLearningMaterialsCommand } from "./commands/learning-materials-command.js";
import { runModuleInspectCommand } from "./commands/module-inspect-command.js";
import { runNamingPlanCommand } from "./commands/naming-plan-command.js";
import { runOfferingReadinessCommand } from "./commands/offering-readiness-command.js";
import { writeOperationalError } from "./commands/operational-error-output.js";
import { runPinnedRefreshCommand } from "./commands/pinned-refresh-command.js";
import { runRepairCommand } from "./commands/repair-command.js";
import { runRoutineMorningCommand } from "./commands/routine-morning-command.js";
import { runRoutineRepositoryRepairCommand } from "./commands/routine-repository-repair-command.js";
import { runRoutineRepositoryStatusCommand } from "./commands/routine-repository-status-command.js";
import { runSeedCommand } from "./commands/seed-command.js";
import { runTasksApplyPlanCommand } from "./commands/tasks-apply-plan-command.js";
import {
  isTaskOperation,
  runTasksOperateCommand,
} from "./commands/tasks-operate-command.js";
import { runTasksProvisionCommand } from "./commands/tasks-provision-command.js";
import { runTasksPublishCompletionCatalogCommand } from "./commands/tasks-publish-completion-catalog-command.js";
import { runTasksRecordLifecycleCommand } from "./commands/tasks-record-lifecycle-command.js";
import { runTasksRecoveryCommand } from "./commands/tasks-recovery-command.js";
import { runTasksRefreshCommand } from "./commands/tasks-refresh-command.js";
import { runTasksRestoreCommand } from "./commands/tasks-restore-command.js";
import { runTasksStatusCommand } from "./commands/tasks-status-command.js";
import { runTextbooksCatchUpCommand } from "./commands/textbooks-catch-up-command.js";
import { runTextbooksMigrateCommand } from "./commands/textbooks-migrate-command.js";
import { runTextbooksReconcileCommand } from "./commands/textbooks-reconcile-command.js";
import { runTextbooksSweepCommand } from "./commands/textbooks-sweep-command.js";
import { runControlsPublicationCommand } from "./controls-publication/command.js";
import { runModuleActivityCommand } from "./module-activity/command.js";
import { runModuleWorkspaceCommand } from "./commands/module-workspace-command.js";
import { OperationalError } from "./mounted/index.js";

const arguments_ = process.argv.slice(2);
const json = arguments_.includes("--json");

try {
  if (arguments_[0] === "module" && arguments_[1] === "workspace") {
    await runModuleWorkspaceCommand(arguments_.slice(2), json);
  } else if (arguments_[0] === "module" && arguments_[1] === "records") {
    if (arguments_[2] === "retire-yaml")
      await runModuleRecordRetireYamlCommand(arguments_.slice(2), json);
    else await runModuleRecordUpdateCommand(arguments_.slice(2), json);
  } else if (arguments_[0] === "module" && arguments_[1] === "verification") {
    const { runVerificationCompile } = await import(
      "./module-verification/compile-command.js"
    );
    await runVerificationCompile(arguments_.slice(2), async (packet) => {
      const { compileAcquiredVerificationSnapshot } = await import(
        "./commands/module-verification-acquisition.js"
      );
      return compileAcquiredVerificationSnapshot(packet);
    });
  } else if (arguments_[0] === "module" && arguments_[1] === "activity") {
    await runModuleActivityCommand(arguments_.slice(2));
  } else if (arguments_[0] === "controls") {
    await runControlsPublicationCommand(arguments_.slice(1));
  } else if (arguments_[0] === "capabilities") {
    await runCapabilitiesCommand(arguments_);
  } else if (
    arguments_.length === 0 ||
    arguments_[0] === "--help" ||
    arguments_[0] === "help"
  ) {
    await runCapabilitiesCommand(["capabilities", "index", "--json"]);
  } else if (arguments_[0] === "migration" && arguments_[1] === "inventory") {
    await runMigrationInventoryCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "migration" &&
    ["stage-records", "apply-records"].includes(arguments_[1] ?? "")
  ) {
    await runMigrationActivateRecordsCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "migration" && arguments_[1] === "records") {
    await runMigrationRecordsCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "migration" &&
    arguments_[1] === "preview-context"
  ) {
    await runMigrationPreviewContextCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "migration" &&
    arguments_[1] === "check-context-transition"
  ) {
    const { runMigrationContextTransitionCommand } = await import(
      "./commands/migration-context-transition-command.js"
    );
    await runMigrationContextTransitionCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "migration" &&
    arguments_[1] === "plan-native-artifacts"
  ) {
    const { runMigrationPlanNativeArtifactsCommand } = await import(
      "./commands/migration-plan-native-artifacts-command.js"
    );
    await runMigrationPlanNativeArtifactsCommand(arguments_.slice(1));
  } else if (
    arguments_[0] === "migration" &&
    arguments_[1] === "project-historical-controllers"
  ) {
    const { runMigrationHistoricalControllersCommand } = await import(
      "./commands/migration-historical-controllers-command.js"
    );
    await runMigrationHistoricalControllersCommand(arguments_.slice(1));
  } else if (
    arguments_[0] === "migration" &&
    arguments_[1] === "project-historical-preferences"
  ) {
    const { runMigrationHistoricalPreferencesCommand } = await import(
      "./commands/migration-historical-preferences-command.js"
    );
    await runMigrationHistoricalPreferencesCommand(arguments_.slice(1));
  } else if (
    arguments_[0] === "migration" &&
    arguments_[1] === "stage-textbook"
  ) {
    await runMigrationStageTextbookCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "migration" &&
    arguments_[1] === "read-records"
  ) {
    await runMigrationReadRecordsCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "config" && arguments_[1] === "validate") {
    await runConfigValidateCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "naming" && arguments_[1] === "plan") {
    await runNamingPlanCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "seed") {
    await runSeedCommand(arguments_, json);
  } else if (arguments_[0] === "repair") {
    await runRepairCommand(arguments_, json);
  } else if (arguments_[0] === "pinned" && arguments_[1] === "refresh") {
    await runPinnedRefreshCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "curation" && arguments_[1] === "migrate") {
    await runCurationMigrateCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "curation" && arguments_[1] === "rederive") {
    await runCurationRederiveCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "setup") {
    await runCalendarSetupCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "refresh") {
    await runCalendarRefreshCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "propose") {
    await runCalendarProposeCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "calendar" && arguments_[1] === "promote") {
    await runCalendarPromoteCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "tasks" &&
    arguments_[1] === "record-lifecycle"
  ) {
    await runTasksRecordLifecycleCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "tasks" &&
    arguments_[1] === "publish-completion-catalog"
  ) {
    await runTasksPublishCompletionCatalogCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "apply-plan") {
    await runTasksApplyPlanCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "recovery") {
    await runTasksRecoveryCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "restore") {
    await runTasksRestoreCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "status") {
    await runTasksStatusCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "provision") {
    await runTasksProvisionCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && arguments_[1] === "refresh") {
    await runTasksRefreshCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "tasks" && isTaskOperation(arguments_[1])) {
    await runTasksOperateCommand(arguments_[1], arguments_.slice(1), json);
  } else if (arguments_[0] === "textbooks" && arguments_[1] === "catch-up") {
    await runTextbooksCatchUpCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "textbooks" && arguments_[1] === "sweep") {
    await runTextbooksSweepCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "textbooks" && arguments_[1] === "migrate") {
    await runTextbooksMigrateCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "textbooks" && arguments_[1] === "reconcile") {
    await runTextbooksReconcileCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "routine" && arguments_[1] === "morning") {
    await runRoutineMorningCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "routine" &&
    arguments_[1] === "repository-repair"
  ) {
    await runRoutineRepositoryRepairCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "routine" &&
    arguments_[1] === "repository-status"
  ) {
    await runRoutineRepositoryStatusCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "imports" && arguments_[1] === "preflight") {
    await runImportsPreflightCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "imports" && arguments_[1] === "status") {
    await runImportsStatusCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "learning" && arguments_[1] === "exercise") {
    await runLearningExerciseCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "learning" && arguments_[1] === "materials") {
    await runLearningMaterialsCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "offering" && arguments_[1] === "readiness") {
    await runOfferingReadinessCommand(arguments_.slice(1), json);
  } else if (
    arguments_[0] === "module" &&
    ["inspect", "validate"].includes(arguments_[1] ?? "")
  ) {
    await runModuleInspectCommand(arguments_.slice(1), json);
  } else if (arguments_[0] === "audit") {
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

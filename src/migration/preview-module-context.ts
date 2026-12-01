import { isDeepStrictEqual } from "node:util";
import { readRecordAuthority } from "../controls/record-selection.js";
import {
  configuredRecordTarget,
  type RecordRequest,
} from "./activate-module-records.js";
import {
  contextPreviewPaths,
  contextPreviewRefusal,
  contextRecordPaths,
  projectContextPreview,
} from "./context-preview-projection.js";
import {
  activationRootIdentity,
  recordSnapshot,
} from "./record-activation-snapshot.js";

export async function previewModuleContext(input: RecordRequest) {
  return (await observeModuleContext(input)).report;
}

export async function observeModuleContext(input: RecordRequest) {
  const target = await configuredRecordTarget(input);
  const root = target.moduleRoot;
  const rootIdentity = await activationRootIdentity(root);
  const contextSnapshot = await recordSnapshot(root, contextPreviewPaths);
  const authority = readRecordAuthority(target.module, contextSnapshot.files);
  if (authority.kind === "canonical")
    return contextPreviewRefusal("generated-authority");
  const definitionPaths = contextRecordPaths(authority);
  const definitionSnapshot = await recordSnapshot(root, definitionPaths);
  const observation = {
    target: { module: target.module, semester: target.semester },
    files: [...contextSnapshot.files, ...definitionSnapshot.files],
  };
  const observed = projectContextPreview(observation);
  if (observed.report.outcome === "refused") return { report: observed.report };

  const currentTarget = await configuredRecordTarget(input);
  if (!isDeepStrictEqual(currentTarget, target))
    return contextPreviewRefusal("preview-input-changed");
  const current = await recordSnapshot(root, [
    ...contextPreviewPaths,
    ...definitionPaths,
  ]);
  if (
    !isDeepStrictEqual(current.assertions, [
      ...contextSnapshot.assertions,
      ...definitionSnapshot.assertions,
    ]) ||
    !isDeepStrictEqual(await activationRootIdentity(root), rootIdentity)
  )
    return contextPreviewRefusal("preview-input-changed");
  return {
    report: observed.report,
    selector: "selector" in observed ? observed.selector : undefined,
    observation,
  };
}

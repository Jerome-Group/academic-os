import { Ajv, type ValidateFunction } from "ajv";
import { activitySchemas } from "../module-activity/generated/schemas.js";
import { canonicalBase64 } from "./canonical-json.js";
import type { ControlGeneration } from "./generated/control-generation-1.js";
import type { ModuleDataGeneration } from "./generated/control-generation-2.js";
import type { ModuleDataControl } from "./generated/module-data-1.js";
import type { ModuleHead } from "./generated/module-head-1.js";
import type { Contract9ModuleHead } from "./generated/module-head-2.js";
import type { ModuleIdentity } from "./generated/module-identity-1.js";
import { controlSchemas } from "./generated/schemas.js";
import {
  type SupportedModuleData,
  supportedControlSchemas,
} from "./generated/supported-controls.js";
import { verificationDependencies } from "./generated/verification-dependencies.js";
import {
  moduleCalendarDate,
  nativeNulFreeBytes,
} from "./module-data-formats.js";
import { type ControlDiagnostic, diagnostic } from "./types.js";

export const headSchemaId = "urn:academic-os:module-head:1";
export const contract9HeadSchemaId = "urn:academic-os:module-head:2";
export const generationSchemaId = "urn:academic-os:control-generation:1";
export const identitySchemaId = "urn:academic-os:module-identity:1";
export const moduleDataGenerationSchemaId =
  "urn:academic-os:control-generation:2";
export const moduleDataSchemaId = "urn:academic-os:module-data:1";

const ajv = new Ajv({ allErrors: true, strict: true, validateFormats: true });
ajv.addFormat("publication-base64", canonicalBase64);
ajv.addFormat("module-calendar-date", moduleCalendarDate);
ajv.addFormat("native-nul-free-bytes", nativeNulFreeBytes);
for (const schema of [
  ...controlSchemas,
  ...activitySchemas,
  verificationDependencies,
])
  ajv.addSchema(schema);

export const validateHead = validator<ModuleHead>(headSchemaId);
export const validateContract9Head = validator<Contract9ModuleHead>(
  contract9HeadSchemaId,
);
export const validateGeneration =
  validator<ControlGeneration>(generationSchemaId);
export const validateIdentity = validator<ModuleIdentity>(identitySchemaId);
export {
  validateModuleJsonRecord,
  validateModuleRecordSelector,
} from "./record-schema-registry.js";
export const validateModuleDataGeneration = validator<ModuleDataGeneration>(
  moduleDataGenerationSchemaId,
);
export const validateModuleData =
  validator<ModuleDataControl>(moduleDataSchemaId);

const dataValidators = new Map(
  supportedControlSchemas
    .filter((entry) => entry.role !== "module-identity")
    .map((entry) => [
      entry.schema,
      validator<SupportedModuleData>(entry.schema),
    ]),
);

export function supportedControlSchema(role: string, schema: string): boolean {
  return supportedControlSchemas.some(
    (entry) => entry.role === role && entry.schema === schema,
  );
}

export function moduleDataValidator(
  schema: string,
): ValidateFunction<SupportedModuleData> | undefined {
  return [...dataValidators].find(([id]) => id === schema)?.[1];
}

export const validateSupportedModuleData = ajv.compile<SupportedModuleData>({
  oneOf: [...dataValidators.keys()].map(($ref) => ({ $ref })),
});

function validator<T>(id: string): ValidateFunction<T> {
  const validate = ajv.getSchema<T>(id);
  if (validate === undefined)
    throw new Error(`Missing built-in control schema ${id}.`);
  return validate;
}

export function schemaDiagnostics(
  validate: ValidateFunction,
  path: string,
): ControlDiagnostic[] {
  return (validate.errors ?? []).map((error) =>
    diagnostic(
      "invalid-control-schema",
      path,
      `${error.message ?? error.keyword}: ${JSON.stringify(error.params)}`,
      "Use the referenced supported schema and version; a readable envelope does not establish complete module conformance.",
      error.instancePath,
    ),
  );
}

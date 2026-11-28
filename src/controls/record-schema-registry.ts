import { Ajv } from "ajv";
import type { ModuleJsonRecord } from "./generated/module-json-record-1.js";
import type { ModuleRecordSelector } from "./generated/module-record-selector-1.js";
import { recordSchemas } from "./generated/record-schemas.js";

const ajv = new Ajv({ allErrors: true, strict: true, validateFormats: true });
export const validateModuleJsonRecord = ajv.compile<ModuleJsonRecord>(
  recordSchemas.record,
);
export const validateModuleRecordSelector = ajv.compile<ModuleRecordSelector>(
  recordSchemas.selector,
);

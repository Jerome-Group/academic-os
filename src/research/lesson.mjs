import { researchProjectControlPaths as paths } from "../conformance/research-project-control-paths.js";
import { assertResearchProjectDefinitionForFolder } from "../conformance/validate-research-project-definition.js";
import {
  sha256,
  TextDecoder,
  TextEncoder,
  withModule,
} from "../learn/macos.mjs";

const routerDigest =
  "b34ef513f1f8ebfe55ddfc0ddef5f2847486d240f0698d6dd87f651bc83e44e1";
const procedureDigests = [
  "239986c4c370afa6489239567d44f4c762abbae5c41f60316db10f31479805af",
  "8a7638695cf6b9790c0b91350d5d0e87b8c64e728938095848c53d7f1797a54b",
];
const preferencesPath = "60 Templates/preferences.md";

function stockRouter(control, folder) {
  const heading = `# ${folder}\n`;
  if (!control.text.startsWith(heading)) return false;
  const encoder = new TextEncoder();
  const template = `# {{PROJECT_NAME}}\n${control.text.slice(heading.length)}`;
  return (
    encoder.encode(control.text).equals(control.bytes) &&
    sha256(encoder.encode(template)) === routerDigest
  );
}

function scopedProcedure(control, route) {
  if (!procedureDigests.includes(sha256(control.bytes)))
    return { text: control.text };

  const learning = control.text.indexOf("\n## Learning\n");
  const exercises = control.text.indexOf("\n## Exercises\n");
  const closeout = control.text.indexOf("\n## Session closeout\n");
  const text =
    route === "learning"
      ? control.text.slice(0, exercises)
      : control.text.slice(0, learning) +
        control.text.slice(exercises, closeout);
  return { scope: route, text };
}

export function run(args) {
  const [root, route] = args;
  if (args.length !== 2 || (route !== "learning" && route !== "exercise"))
    throw new Error(
      "Use the copied Research finder with --learning-chat or --exercise-chat.",
    );
  const folder = root.split("/").at(-1);

  return JSON.stringify(
    withModule(root, (read) => {
      const decoder = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      });
      const observed = new Map();
      function control(path) {
        const bytes = read(path);
        if (!bytes)
          throw new Error(`Missing Research lesson control: ${path}.`);
        observed.set(path, bytes);
        return { path, bytes, text: decoder.decode(bytes) };
      }
      const definition = control(paths.definition);
      assertResearchProjectDefinitionForFolder(definition.bytes, folder);
      const { text: profile } = control(paths.profile);
      const router = control(paths.agents);
      const checkedStock = stockRouter(router, folder);
      const controls = {
        profile: { path: paths.profile, text: profile },
        definition: { path: definition.path, text: definition.text },
        router: checkedStock
          ? { path: paths.agents, stock: true }
          : { path: paths.agents, text: router.text },
      };
      if (checkedStock) {
        const procedure = control(paths.researchProcedure);
        controls.procedure = {
          path: procedure.path,
          ...scopedProcedure(procedure, route),
        };
        if (route === "learning") {
          const { path, text } = control(preferencesPath);
          controls.preferences = { path, text };
        }
      }
      for (const [path, bytes] of observed) {
        if (!read(path)?.equals(bytes))
          throw new Error(
            `Research lesson control changed during observation: ${path}.`,
          );
      }
      return { schemaVersion: 1, route, controls };
    }),
  );
}

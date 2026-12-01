import { readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export interface PortableLatexCommand {
  tool: "kpsewhich" | "latexmk";
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
}

export async function observePortableLatex(input: {
  root: string;
  filename: string;
  toolPath: string;
  command(request: PortableLatexCommand): Promise<string>;
  readRecorder?(path: string): Promise<Uint8Array>;
}) {
  const { root, filename } = input;
  const workspace = dirname(root);
  const env: NodeJS.ProcessEnv = {
    PATH: input.toolPath,
    HOME: workspace,
    TMPDIR: workspace,
    TEXMFHOME: join(workspace, "texmf-home"),
    TEXMFCONFIG: join(workspace, "texmf-config"),
    TEXMFVAR: join(workspace, "texmf-var"),
    openin_any: "p",
    openout_any: "p",
    shell_escape: "f",
  };
  const command = (tool: "kpsewhich" | "latexmk", args: string[]) =>
    input.command({ tool, args, cwd: root, env });
  const distributionRoots: string[] = [];
  for (const variable of [
    "TEXMFDIST",
    "TEXMFMAIN",
    "TEXMFDEBIAN",
    "TEXMFSYSVAR",
    "TEXMFSYSCONFIG",
  ]) {
    let path: string;
    try {
      path = (await command("kpsewhich", [`-var-value=${variable}`])).trim();
    } catch (error) {
      if (
        variable !== "TEXMFDIST" &&
        error instanceof Error &&
        "code" in error &&
        error.code === 1 &&
        "stdout" in error &&
        typeof error.stdout === "string" &&
        error.stdout.trim() === "" &&
        "stderr" in error &&
        typeof error.stderr === "string" &&
        error.stderr.trim() === ""
      )
        continue;
      throw error;
    }
    if (path === "" && variable !== "TEXMFDIST") continue;
    if (!isAbsolute(path))
      throw new Error(`TeX distribution path ${variable} is not absolute.`);
    try {
      distributionRoots.push(await realpath(path));
    } catch (error) {
      if (
        !(error instanceof Error && "code" in error && error.code === "ENOENT")
      )
        throw error;
    }
  }
  if (distributionRoots.length === 0)
    throw new Error("TeX distribution resources are unavailable.");
  const configurations = await Promise.all(
    (await command("kpsewhich", ["-all", "texmf.cnf"]))
      .trim()
      .split(/\r?\n/u)
      .filter(Boolean)
      .map((path) => realpath(path)),
  );
  await command("latexmk", [
    "-norc",
    "-pdf",
    "-bibtex-",
    "-interaction=nonstopmode",
    "-halt-on-error",
    "-no-shell-escape",
    "-recorder",
    "-auxdir=aux",
    `./${filename}`,
  ]);
  const recorder = await (input.readRecorder ?? readFile)(
    join(root, "aux", filename.replace(/\.tex$/u, ".fls")),
  );
  const recordedPaths = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(recorder);
  const buildRoot = await realpath(root);
  const source = await realpath(join(root, filename));
  const inputs = new Set<string>();
  for (const line of recordedPaths.split(/\r?\n/u)) {
    if (!line.startsWith("INPUT ")) continue;
    const input = await realpath(resolve(root, line.slice(6)));
    inputs.add(input);
    if (
      !within(buildRoot, input) &&
      !distributionRoots.some((directory) => within(directory, input)) &&
      !configurations.includes(input)
    )
      throw new Error(
        `Portable release depends on an external input: ${input}`,
      );
  }
  if (!inputs.has(source))
    throw new Error("TeX recorder did not observe the release source.");
  return {
    source,
    inputs: [...inputs],
    distributionRoots,
    configurations,
    recorder,
  };
}

function within(directory: string, path: string): boolean {
  const suffix = relative(directory, path);
  return (
    suffix === "" ||
    (!isAbsolute(suffix) && suffix !== ".." && !suffix.startsWith(`..${sep}`))
  );
}

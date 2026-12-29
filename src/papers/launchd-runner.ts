import { runPapersCommand } from "../commands/papers-command.js";

const [config] = process.argv.slice(2);
if (!config || process.argv.length !== 3) process.exitCode = 64;
else
  await runPapersCommand(["refresh", "--config", config, "--apply", "--json"]);

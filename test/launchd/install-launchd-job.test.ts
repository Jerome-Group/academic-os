import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { LaunchctlPort, LaunchdJobPlan } from "../../src/launchd/index.js";
import {
  installLaunchdJob,
  planLaunchdJob,
  removeLaunchdJob,
} from "../../src/launchd/index.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("LaunchAgent installation", () => {
  it("writes the plist and bootstraps it into the user's GUI domain", async () => {
    const plan = await planInTemporaryHome();
    const launchctl = recordingLaunchctl({ occupancy: () => "vacant" });

    await installLaunchdJob(plan, launchctl.port);

    assert.deepEqual(launchctl.calls, [
      ["bootstrap", "gui/501", plan.plistPath],
    ]);
    assert.equal(await readFile(plan.plistPath, "utf8"), plan.plist);
    assert.equal((await stat(plan.plistPath)).mode & 0o777, 0o600);
    assert.deepEqual(await leftoverTemporaryFiles(plan), []);
  });

  it("boots the running job out before replacing its plist", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "the previously installed plist");
    const plistWhenUnloaded: string[] = [];
    const launchctl = recordingLaunchctl({
      onBootout: () =>
        plistWhenUnloaded.push(readFileSync(plan.plistPath, "utf8")),
    });

    await installLaunchdJob(plan, launchctl.port);

    assert.deepEqual(launchctl.calls, [
      ["bootout", plan.serviceTarget],
      ["bootstrap", "gui/501", plan.plistPath],
    ]);
    assert.deepEqual(plistWhenUnloaded, ["the previously installed plist"]);
    assert.equal(await readFile(plan.plistPath, "utf8"), plan.plist);
  });

  it("waits for observed unload before replacing the installed plist", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "previous plist bytes");
    const waiting = Promise.withResolvers<void>();
    const vacancy = Promise.withResolvers<boolean>();
    const launchctl = recordingLaunchctl();
    const port = {
      ...launchctl.port,
      waitForUnload: async (target: string) => {
        assert.equal(target, plan.serviceTarget);
        waiting.resolve();
        return vacancy.promise;
      },
    };
    const installation = installLaunchdJob(plan, port);
    try {
      assert.equal(
        await Promise.race([
          waiting.promise.then(() => "waiting"),
          installation.then(() => "installed"),
        ]),
        "waiting",
      );
      assert.deepEqual(launchctl.calls, [["bootout", plan.serviceTarget]]);
      assert.equal(
        await readFile(plan.plistPath, "utf8"),
        "previous plist bytes",
      );
    } finally {
      vacancy.resolve(true);
      await installation;
    }
    assert.equal(await readFile(plan.plistPath, "utf8"), plan.plist);
  });

  it("retains the previous plist when unload cannot be confirmed", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "previous plist bytes");
    const launchctl = recordingLaunchctl();
    const port = { ...launchctl.port, waitForUnload: async () => false };
    await assert.rejects(
      installLaunchdJob(plan, port),
      /not confirm unload.*plist retained/u,
    );
    assert.deepEqual(launchctl.calls, [["bootout", plan.serviceTarget]]);
    assert.equal(
      await readFile(plan.plistPath, "utf8"),
      "previous plist bytes",
    );
  });

  it("restores the prior plist without bootstrapping over an unconfirmed replacement", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "previous plist bytes");
    const launchctl = recordingLaunchctl({ bootstrapStatus: 1 });
    let observations = 0;
    const port = {
      ...launchctl.port,
      waitForUnload: async () => ++observations === 1,
    };
    await assert.rejects(
      installLaunchdJob(plan, port),
      /restored.*not confirm unload/u,
    );
    assert.equal(observations, 2);
    assert.deepEqual(
      launchctl.calls.map(([command]) => command),
      ["bootout", "bootstrap"],
    );
    assert.equal(
      await readFile(plan.plistPath, "utf8"),
      "previous plist bytes",
    );
  });

  it("retains the installed plist when launchctl cannot unload the job", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "the previously installed plist");
    const launchctl = recordingLaunchctl({ bootoutStatus: 1 });

    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /plist retained/u,
    );

    assert.deepEqual(launchctl.calls, [["bootout", plan.serviceTarget]]);
    assert.equal(
      await readFile(plan.plistPath, "utf8"),
      "the previously installed plist",
    );
  });

  it("takes the plist back off disk when launchctl refuses to bootstrap it", async () => {
    const plan = await planInTemporaryHome();
    const launchctl = recordingLaunchctl({
      bootstrapStatus: 1,
      occupancy: () => "vacant",
    });

    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /could not install com\.jerome-group\.academic-os\.nightly-refresh/u,
    );

    await assert.rejects(stat(plan.plistPath), { code: "ENOENT" });
    assert.deepEqual(await leftoverTemporaryFiles(plan), []);
  });

  it("keeps a first-install plist if bootstrap failure leaves uncertain occupancy", async () => {
    const plan = await planInTemporaryHome();
    const launchctl = recordingLaunchctl({
      bootstrapStatus: 1,
      occupancy: () => "vacant",
    });

    await assert.rejects(
      installLaunchdJob(plan, {
        ...launchctl.port,
        waitForUnload: async () => false,
      }),
      /could not confirm vacancy.*plist retained/u,
    );
    assert.equal(await readFile(plan.plistPath, "utf8"), plan.plist);
  });

  it("restores the previous bytes and job after replacement bootstrap fails", async () => {
    const plan = await planInTemporaryHome();
    const previous = Buffer.from([0xef, 0xbb, 0xbf, 0x70, 0xff]);
    await mkdir(dirname(plan.plistPath), { recursive: true });
    await writeFile(plan.plistPath, previous);
    const seen: Buffer[] = [];
    const launchctl = recordingLaunchctl({
      onBootstrap: () => {
        seen.push(readFileSync(plan.plistPath));
        return seen.length === 1 ? 1 : 0;
      },
    });

    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /could not install/u,
    );

    assert.deepEqual(seen, [Buffer.from(plan.plist), previous]);
    assert.deepEqual(await readFile(plan.plistPath), previous);
    assert.deepEqual(await readdir(dirname(plan.plistPath)), [
      plan.plistPath.split("/").at(-1),
    ]);
  });

  it("reports a failed restoration bootstrap while retaining the old plist", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "previous plist bytes");
    const launchctl = recordingLaunchctl({ bootstrapStatus: 1 });

    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /previous plist restored.*bootstrap failed/u,
    );

    assert.equal(
      await readFile(plan.plistPath, "utf8"),
      "previous plist bytes",
    );
    assert.deepEqual(
      launchctl.calls.map(([command]) => command),
      ["bootout", "bootstrap", "bootstrap"],
    );
  });

  for (const failure of ["null", "throw"]) {
    it(`restores the previous job after bootstrap ${failure}`, async () => {
      const plan = await planInTemporaryHome();
      await seedInstalledPlist(plan, "previous plist bytes");
      let attempts = 0;
      const launchctl = recordingLaunchctl({
        onBootstrap: () => {
          attempts += 1;
          if (attempts > 1) return 0;
          if (failure === "null") return null;
          throw new Error("bootstrap exploded");
        },
      });

      await assert.rejects(
        installLaunchdJob(plan, launchctl.port),
        /Previous plist restored and bootstrap succeeded/u,
      );

      assert.equal(attempts, 2);
      assert.equal(
        await readFile(plan.plistPath, "utf8"),
        "previous plist bytes",
      );
    });
  }

  it("refuses an unreadable previous plist before unloading the job", async () => {
    const plan = await planInTemporaryHome();
    await mkdir(plan.plistPath, { recursive: true });
    const launchctl = recordingLaunchctl();

    await assert.rejects(installLaunchdJob(plan, launchctl.port), /EISDIR/u);

    assert.deepEqual(launchctl.calls, []);
  });

  it("restarts the previous job when replacement cannot be written", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "previous plist bytes");
    const directory = dirname(plan.plistPath);
    const seen: string[] = [];
    const launchctl = recordingLaunchctl({
      onBootout: () => chmodSync(directory, 0o500),
      onBootstrap: () => {
        seen.push(readFileSync(plan.plistPath, "utf8"));
        return 0;
      },
    });
    const vacancyChecks: string[] = [];
    const port = {
      ...launchctl.port,
      waitForUnload: async (target: string) => {
        vacancyChecks.push(target);
        return true;
      },
    };
    try {
      await assert.rejects(installLaunchdJob(plan, port), /EACCES/u);
      assert.deepEqual(seen, ["previous plist bytes"]);
      assert.deepEqual(vacancyChecks, [plan.serviceTarget]);
      assert.deepEqual(launchctl.calls, [
        ["bootout", plan.serviceTarget],
        ["bootstrap", "gui/501", plan.plistPath],
      ]);
      assert.equal(
        await readFile(plan.plistPath, "utf8"),
        "previous plist bytes",
      );
    } finally {
      await chmod(directory, 0o700);
    }
  });

  it("retains a recoverable snapshot when restoring the canonical path fails", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "previous plist bytes");
    const launchctl = recordingLaunchctl({
      onBootstrap: () => {
        renameSync(plan.plistPath, `${plan.plistPath}.failed`);
        mkdirSync(plan.plistPath);
        return 1;
      },
    });
    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /recoverable plist retained at/u,
    );
    const snapshots = (await readdir(dirname(plan.plistPath))).filter((name) =>
      name.endsWith(".rollback"),
    );
    assert.equal(snapshots.length, 1);
    assert.equal(
      await readFile(
        join(dirname(plan.plistPath), snapshots[0] ?? "missing"),
        "utf8",
      ),
      "previous plist bytes",
    );
    assert.deepEqual(
      launchctl.calls.map(([command]) => command),
      ["bootout", "bootstrap"],
    );
  });

  it("unloads the job and deletes its plist on removal", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, plan.plist);
    const launchctl = recordingLaunchctl();

    await removeLaunchdJob(plan, launchctl.port);

    assert.deepEqual(launchctl.calls, [["bootout", plan.serviceTarget]]);
    await assert.rejects(stat(plan.plistPath), { code: "ENOENT" });
  });

  it("replaces a retained plist whose label is already vacant", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "unloaded plist bytes");
    const launchctl = recordingLaunchctl({ occupancy: () => "vacant" });

    await installLaunchdJob(plan, launchctl.port);
    assert.deepEqual(launchctl.calls, [
      ["bootstrap", plan.domainTarget, plan.plistPath],
    ]);
    assert.equal(await readFile(plan.plistPath, "utf8"), plan.plist);
  });

  it("removes a retained plist without bootout when the label is vacant", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, plan.plist);
    const launchctl = recordingLaunchctl({ occupancy: () => "vacant" });
    await removeLaunchdJob(plan, launchctl.port);
    assert.deepEqual(launchctl.calls, []);
    await assert.rejects(stat(plan.plistPath), { code: "ENOENT" });
  });

  it("continues when a failed bootout races with observed vacancy", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "previous bytes");
    let observations = 0;
    const launchctl = recordingLaunchctl({
      bootoutStatus: 1,
      occupancy: () => (observations++ === 0 ? "registered" : "vacant"),
    });

    await removeLaunchdJob(plan, launchctl.port);
    assert.deepEqual(launchctl.calls, [["bootout", plan.serviceTarget]]);
    await assert.rejects(stat(plan.plistPath), { code: "ENOENT" });
  });

  it("preserves an orphaned registered job on installation and removal", async () => {
    const plan = await planInTemporaryHome();
    const launchctl = recordingLaunchctl();

    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /registered.*without its plist/u,
    );
    await assert.rejects(
      removeLaunchdJob(plan, launchctl.port),
      /registered.*without its plist/u,
    );
    assert.deepEqual(launchctl.calls, []);
    await assert.rejects(stat(plan.plistPath), { code: "ENOENT" });
  });

  it("refuses to change plist or scheduler state when occupancy is unknown", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "unconfirmed plist bytes");
    const launchctl = recordingLaunchctl({ occupancy: () => "unknown" });

    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /could not determine occupancy/u,
    );
    await assert.rejects(
      removeLaunchdJob(plan, launchctl.port),
      /could not determine occupancy/u,
    );
    assert.deepEqual(launchctl.calls, []);
    assert.equal(
      await readFile(plan.plistPath, "utf8"),
      "unconfirmed plist bytes",
    );
  });

  it("preserves a previous vacant installation on replacement failure", async () => {
    const plan = await planInTemporaryHome();
    await seedInstalledPlist(plan, "unloaded plist bytes");
    const launchctl = recordingLaunchctl({
      bootstrapStatus: 1,
      occupancy: () => "vacant",
    });

    await assert.rejects(
      installLaunchdJob(plan, launchctl.port),
      /could not install/u,
    );
    assert.deepEqual(launchctl.calls, [
      ["bootstrap", plan.domainTarget, plan.plistPath],
    ]);
    assert.equal(
      await readFile(plan.plistPath, "utf8"),
      "unloaded plist bytes",
    );
  });

  it("leaves an absent job alone rather than unloading a service it never installed", async () => {
    const plan = await planInTemporaryHome();
    const launchctl = recordingLaunchctl({ occupancy: () => "vacant" });

    await removeLaunchdJob(plan, launchctl.port);

    assert.deepEqual(launchctl.calls, []);
  });
});

async function planInTemporaryHome(): Promise<LaunchdJobPlan> {
  const home = await mkdtemp(join(tmpdir(), "academic-os-launchd-home-"));
  temporaryRoots.push(home);
  return planLaunchdJob({
    description: {
      name: "nightly-refresh",
      programArguments: ["/usr/local/bin/node", "/private/academic-os/run.js"],
      schedule: {
        kind: "calendar-interval",
        hour: 5,
        minute: 0,
        timeZone: "Asia/Singapore",
      },
      standardOutPath: "/dev/null",
      standardErrorPath: "/dev/null",
    },
    hostTimeZone: "Asia/Singapore",
    homeDirectory: home,
    uid: 501,
  });
}

async function seedInstalledPlist(
  plan: LaunchdJobPlan,
  content: string,
): Promise<void> {
  await mkdir(dirname(plan.plistPath), { recursive: true });
  await writeFile(plan.plistPath, content);
}

function recordingLaunchctl(
  outcome: {
    occupancy?: LaunchctlPort["occupancy"];
    bootoutStatus?: number;
    bootstrapStatus?: number;
    onBootout?: () => void;
    onBootstrap?: () => number | null;
  } = {},
): { calls: string[][]; port: LaunchctlPort } {
  const calls: string[][] = [];
  return {
    calls,
    port: {
      occupancy: outcome.occupancy ?? (() => "registered"),
      bootout(serviceTarget) {
        calls.push(["bootout", serviceTarget]);
        outcome.onBootout?.();
        return outcome.bootoutStatus ?? 0;
      },
      bootstrap(domainTarget, plistPath) {
        calls.push(["bootstrap", domainTarget, plistPath]);
        if (outcome.onBootstrap !== undefined) return outcome.onBootstrap();
        return outcome.bootstrapStatus ?? 0;
      },
      waitForUnload: async () => true,
    },
  };
}

async function leftoverTemporaryFiles(plan: LaunchdJobPlan): Promise<string[]> {
  const entries = await readdir(dirname(plan.plistPath));
  return entries.filter((entry) => entry.endsWith(".tmp"));
}

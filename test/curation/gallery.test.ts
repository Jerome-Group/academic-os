import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ensureGallery,
  fileGallery,
  galleryGaps,
} from "../../src/curation/gallery.js";
import { withPublisher } from "../../src/curation/publication.js";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const siteId = digest("course_1");

test("gallery previews, files and corrects recordings with stable names and resolvable links", async (t) => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "gallery-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const moduleRoot = join(root, "AB1234");
  const siteRoot = join(root, "Course Site");
  const stateRoot = join(root, "private");
  await mkdir(moduleRoot);
  await mkdir(siteRoot);
  await ensureGallery(moduleRoot, true);
  assert.deepEqual(await readdir(moduleRoot), []);
  await ensureGallery(moduleRoot);
  const gallery = join(moduleRoot, "Media Gallery");
  assert.equal((await readdir(gallery)).length, 13);
  for (let week = 1; week <= 13; week++)
    assert.equal(
      (await lstat(join(gallery, `Week ${week}`))).isDirectory(),
      true,
    );

  const videoPath = join(siteRoot, "Review with spaces #1.mp4");
  const textPath = join(siteRoot, "first.txt");
  const secondVideo = join(siteRoot, "Second.mp4");
  const videoText = "first-video bytes";
  const caption = "First caption.\n";
  await writeFile(videoPath, videoText);
  await writeFile(secondVideo, "second-video bytes");
  await writeFile(textPath, caption);
  const first = {
    id: "recording-1",
    title: "Original title",
    date: "2026-10-06",
    week: 8,
    purpose: "Midterm Review",
    videoPath,
    videoSha256: digest(videoText),
    textPath,
    textSha256: digest(caption),
    notes: "Class timetable",
  };
  const second = {
    ...first,
    id: "recording-2",
    videoPath: secondVideo,
    videoSha256: digest("second-video bytes"),
  };
  const manifestPath = join(siteRoot, "recordings.json");
  const manifest = (recordings: unknown[], extras = {}) =>
    writeFile(
      manifestPath,
      JSON.stringify({
        siteId,
        status: "complete",
        errors: [],
        recordings,
        ...extras,
      }),
    );
  const firstPath = "Media Gallery/Week 8/AB1234-2026-10-06-Midterm Review.txt";
  const secondPath =
    "Media Gallery/Week 8/AB1234-2026-10-06-Midterm Review Part 2.txt";

  await withPublisher(root, async (binary) => {
    const input = {
      binary,
      moduleRoot,
      siteRoot,
      siteId,
      stateRoot,
      code: "AB1234",
      preview: false,
    };
    assert.deepEqual(await fileGallery(input), {
      status: "absent",
      files: [],
      issues: [],
      changed: 0,
    });
    await manifest([first], { siteId: digest("wrong site") });
    assert.equal((await fileGallery(input)).status, "failed");
    await manifest(
      [
        { ...first, date: null },
        { ...second, date: null },
      ],
      {
        status: "partial",
        errors: [
          "recording-1 · Verify session date.",
          "recording-2 · Verify session date.",
        ],
      },
    );
    const dates = await fileGallery({ ...input, preview: true });
    assert.equal(dates.issues.length, 2);
    assert.deepEqual(galleryGaps("main", dates.issues), [
      "main gallery · 2 recordings · Verify session date.",
    ]);
    await manifest([second, first, { ...first, id: "third-copy" }]);

    const preview = await fileGallery({ ...input, preview: true });
    assert.deepEqual(preview, {
      status: "complete",
      files: [firstPath, secondPath],
      issues: [],
      changed: 2,
    });
    assert.deepEqual(await readdir(join(gallery, "Week 8")), []);
    await assert.rejects(lstat(stateRoot), { code: "ENOENT" });

    const interrupted = await fileGallery({
      ...input,
      binary: join(root, "unavailable-publisher"),
    });
    assert.equal(interrupted.changed, 0);
    assert.equal(interrupted.status, "partial");
    assert.deepEqual(await readdir(join(gallery, "Week 8")), []);

    const filed = await fileGallery(input);
    assert.deepEqual(filed, preview);
    const published = join(moduleRoot, firstPath);
    const body = await readFile(published, "utf8");
    const link = body.match(/^Video: (file:\/\/[^\n]+)/mu)?.[1];
    assert.ok(link);
    assert.equal(fileURLToPath(link), videoPath);
    assert.equal(await readFile(fileURLToPath(link), "utf8"), videoText);
    assert.match(body, /Mac video path: .*Review with spaces #1\.mp4/u);
    assert.match(body, /First caption\./u);

    const splitSite = join(root, "Split Site");
    const splitId = digest("split");
    const splitVideo = join(splitSite, "Renamed video.mp4");
    const splitText = join(splitSite, "Caption.txt");
    await mkdir(splitSite);
    await writeFile(splitVideo, videoText);
    await writeFile(splitText, caption);
    await writeFile(
      join(splitSite, "recordings.json"),
      JSON.stringify({
        siteId: splitId,
        status: "complete",
        errors: [],
        recordings: [{ ...first, videoPath: splitVideo, textPath: splitText }],
      }),
    );
    assert.deepEqual(
      await fileGallery({ ...input, siteId: splitId, siteRoot: splitSite }),
      { status: "complete", files: [firstPath], issues: [], changed: 0 },
    );

    const renamed = {
      ...first,
      title: "Site title changed",
      purpose: "Renamed Label",
    };
    await manifest([renamed, second]);
    assert.deepEqual(await fileGallery(input), { ...filed, changed: 0 });
    assert.equal(await readFile(published, "utf8"), body);

    const corrected = "Corrected caption.\n";
    await writeFile(textPath, corrected);
    const revised = { ...renamed, textSha256: digest(corrected) };
    await manifest([revised]);
    assert.equal((await fileGallery(input)).changed, 1);
    const revisedBody = await readFile(published, "utf8");
    assert.match(revisedBody, /Corrected caption\./u);

    await writeFile(published, "Local human correction.\n");
    const edited = await fileGallery(input);
    assert.equal(edited.status, "partial");
    assert.match(edited.issues.join("\n"), /local edits/u);
    assert.equal(
      await readFile(published, "utf8"),
      "Local human correction.\n",
    );

    await unlink(published);
    assert.equal((await fileGallery(input)).changed, 1);
    assert.equal(await readFile(published, "utf8"), revisedBody);
    assert.equal((await fileGallery(input)).changed, 0);

    await writeFile(videoPath, "other-video bytes");
    const changedVideo = await fileGallery(input);
    assert.match(changedVideo.issues.join("\n"), /digest mismatch/u);
    assert.equal(await readFile(published, "utf8"), revisedBody);
  });
});

test("gallery rejects unsafe source and destination paths while continuing other recordings", async (t) => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "gallery-boundaries-"),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const moduleRoot = join(root, "AB1234");
  const siteRoot = join(root, "Site");
  const stateRoot = join(root, "private");
  const external = join(root, "Other Site");
  for (const path of [moduleRoot, siteRoot, external]) await mkdir(path);
  await ensureGallery(moduleRoot);
  const forbiddenWeek = join(moduleRoot, "Media Gallery", "Week 3");
  await rm(forbiddenWeek, { recursive: true });
  await symlink(external, forbiddenWeek);
  const videoPath = join(siteRoot, "Safe video.mp4");
  const textPath = join(siteRoot, "Safe.txt");
  const externalVideo = join(external, "External.mp4");
  const linkedVideo = join(siteRoot, "Linked.mp4");
  await writeFile(videoPath, "video");
  await writeFile(textPath, "caption");
  await writeFile(externalVideo, "video");
  await symlink(externalVideo, linkedVideo);
  const item = {
    id: "regular",
    title: "Class",
    date: "2026-08-11",
    week: 1,
    purpose: "Tutorial",
    videoPath,
    videoSha256: digest("video"),
    textPath,
    textSha256: digest("caption"),
    notes: "",
  };
  await writeFile(
    join(siteRoot, "recordings.json"),
    JSON.stringify({
      siteId,
      status: "partial",
      errors: ["Second page unavailable"],
      recordings: [
        item,
        { ...item, id: "cross-site", videoPath: externalVideo },
        { ...item, id: "symlinked", videoPath: linkedVideo },
        { ...item, id: "wrong-week", week: 3 },
        { ...item, id: "unknown-date", date: null },
        { ...item, id: "bad-date", date: "2026-02-30" },
        { ...item, id: "duplicate-id" },
        { id: "duplicate-id" },
      ],
    }),
  );
  await withPublisher(root, async (binary) => {
    const result = await fileGallery({
      binary,
      moduleRoot,
      code: "AB1234",
      siteRoot,
      siteId,
      stateRoot,
      preview: false,
    });
    assert.equal(result.status, "partial");
    assert.equal(result.changed, 1);
    assert.deepEqual(result.files, [
      "Media Gallery/Week 1/AB1234-2026-08-11-Tutorial.txt",
    ]);
    for (const issue of [
      "Second page unavailable",
      "cross-site",
      "symlinked",
      "wrong-week",
      "unknown-date",
      "invalid date",
      "duplicate-id",
    ])
      assert.ok(
        result.issues.some((message) => message.includes(issue)),
        issue,
      );
    assert.deepEqual(await readdir(external), ["External.mp4"]);
  });
});

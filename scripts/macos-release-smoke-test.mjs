// Runs on a clean macOS GitHub runner after the runtime release has been
// published. Unlike macos-smoke-test.mjs, it does not inject local paths: the
// production downloader selects, verifies, extracts and caches the runtime.
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import path from "node:path";
import { createAudioJocService } from "../index.js";
import { ensureMacRuntime, macRuntimeDirectory, MAC_RUNTIME_VERSION } from "../runtime.js";

const input = process.env.AJC_INPUT;
const outputDir = process.env.AJC_OUTPUT_DIR;
assert.ok(input && outputDir, "release smoke-test environment is incomplete");

// This is the first runtime touch in this process: it must download from the
// public GitHub Release, verify the pinned digest/size, and extract to cache.
const downloaded = await ensureMacRuntime();
assert.equal(process.platform, "darwin");
assert.equal(downloaded.downloaded, true);
assert.equal(downloaded.root, macRuntimeDirectory());
assert.equal(path.basename(path.dirname(downloaded.root)), `v${MAC_RUNTIME_VERSION}`);
console.log(JSON.stringify({ event: "release-runtime-downloaded", arch: process.arch, version: MAC_RUNTIME_VERSION, cacheDirectory: downloaded.root }));

const svc = createAudioJocService({}, {});
const call = async (route, { lang = "en", method = "POST", body } = {}) => {
  const response = await svc.handle(new Request("http://local/api/audio-joc" + route, {
    method, headers: { "content-type": "application/json", "x-audio-joc-language": lang },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: response.status, data: await response.json() };
};

try {
  const planned = await call("/jobs", { body: { inputs: [input], outputDir, outputFormat: "m4a", overwrite: true } });
  assert.equal(planned.status, 202, JSON.stringify(planned));
  let job;
  for (let i = 0; i < 1800; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    job = (await call("/jobs/current", { method: "GET" })).data.job;
    if (job && job.status !== "running") break;
  }
  assert.equal(job?.status, "completed", JSON.stringify(job));
  assert.equal(job.items[0].status, "done", JSON.stringify(job.items[0]));
  const output = job.items[0].output;
  const info = await stat(output);
  assert.ok(info.size > 50000);
  const env = await svc._debug.resolveEnvironment("en");
  assert.equal(env.platform, "darwin");
  assert.equal(env.encoder, downloaded.encoder);
  assert.equal(env.python, downloaded.python);
  assert.equal(env.pydeps, downloaded.pydeps);
  assert.ok(path.isAbsolute(env.ffmpeg));
  assert.ok(path.isAbsolute(env.ffprobe));
  assert.notEqual(env.ffmpeg, "ffmpeg");
  // The job must reuse the already verified cache without another download.
  const again = await ensureMacRuntime();
  assert.equal(again.downloaded, false);
  console.log(JSON.stringify({ event: "macos-release-host-smoke-pass", platform: env.platform, arch: process.arch, outputBytes: info.size, cacheReused: true }));
} finally {
  await svc.dispose();
}

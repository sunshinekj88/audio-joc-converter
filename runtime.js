import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants as fsConstants, createWriteStream } from "node:fs";
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// The macOS runtimes are built, exercised on real macOS runners, and published
// by .github/workflows/build-macos-runtime.yml. Windows keeps using the native
// encoder and SciPy runtime shipped in bin/ and vendor/ next to index.js.
export const MAC_RUNTIME_VERSION = "1.8.0";
export const MAC_RUNTIME_RELEASE_TAG = `runtime-v${MAC_RUNTIME_VERSION}`;
export const MAC_RUNTIME_REPOSITORY = "sunshinekj88/audio-joc-converter";
export const MAC_RUNTIME_ENCODER_COMMIT = "5ba4f291b775179e169d929c48aafa05071db774";
export const MAC_RUNTIME_PYTHON_VERSION = "3.12.16";
export const MAC_RUNTIME_NUMPY_VERSION = "2.5.5";
export const MAC_RUNTIME_SCIPY_VERSION = "1.18.1";

// Filled from the checksums printed by the release build. Never accept an
// unverified download: an empty/mismatched digest is a hard failure.
export const MAC_RUNTIME_ASSETS = Object.freeze({
  "darwin-arm64": Object.freeze({
    archive: `audio-joc-darwin-arm64-v${MAC_RUNTIME_VERSION}.tar.gz`,
    sha256: "aa03b441681009a229e4bf8b275d2015d4aeae55890b4daa85ca4596928b3161",
    bytes: 49165525,
  }),
  "darwin-x64": Object.freeze({
    archive: `audio-joc-darwin-x64-v${MAC_RUNTIME_VERSION}.tar.gz`,
    sha256: "244af191ef27b54ba431276a20d4db359d543b7f737f5166af27086141aca905",
    bytes: 52915163,
  }),
});

export class RuntimeUnavailableError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RuntimeUnavailableError";
    this.code = code;
  }
}

export function macRuntimeKey(platform = process.platform, arch = process.arch) {
  return `${platform}-${arch}`;
}

export function macRuntimeAssetUrl(key, assets = MAC_RUNTIME_ASSETS) {
  const item = assets[key];
  if (!item) return null;
  return `https://github.com/${MAC_RUNTIME_REPOSITORY}/releases/download/${MAC_RUNTIME_RELEASE_TAG}/${encodeURIComponent(item.archive)}`;
}

export function macRuntimeDirectory({ platform = process.platform, arch = process.arch, env = process.env, home = os.homedir() } = {}) {
  if (env.AUDIO_JOC_RUNTIME_DIR) return path.resolve(env.AUDIO_JOC_RUNTIME_DIR);
  const base = platform === "darwin"
    ? path.join(home, "Library", "Caches")
    : path.join(env.LOCALAPPDATA || env.XDG_CACHE_HOME || path.join(home, ".cache"));
  return path.join(base, "audio-joc-converter", "runtimes", `v${MAC_RUNTIME_VERSION}`, `${platform}-${arch}`);
}

function runtimeLayout(root) {
  return {
    root,
    python: path.join(root, "python", "bin", "python3"),
    encoder: path.join(root, "encoder", "dolby-atmos-encoder"),
    pydeps: path.join(root, "pylib"),
  };
}

async function executable(file) {
  try {
    await access(file, process.platform === "win32" ? fsConstants.F_OK : fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function validInstalledRuntime(root, key, assets = MAC_RUNTIME_ASSETS) {
  const layout = runtimeLayout(root);
  try {
    const marker = JSON.parse(await readFile(path.join(root, ".audio-joc-runtime.json"), "utf8"));
    if (marker.version !== MAC_RUNTIME_VERSION || marker.key !== key || marker.sha256 !== assets[key]?.sha256) return null;
    if (!(await executable(layout.python)) || !(await executable(layout.encoder))) return null;
    await access(path.join(layout.pydeps, "numpy", "__init__.py"), fsConstants.R_OK);
    await access(path.join(layout.pydeps, "scipy", "__init__.py"), fsConstants.R_OK);
    return layout;
  } catch {
    return null;
  }
}

function runTar(args, { spawnImpl = spawn } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl("/usr/bin/tar", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr?.on("data", (chunk) => { stderr = (stderr + String(chunk)).slice(-4000); });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `macOS tar exited with code ${code}`));
    });
  });
}

async function downloadToFile(url, destination, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, {
      redirect: "follow",
      headers: { "user-agent": `audio-joc-converter/${MAC_RUNTIME_VERSION}` },
    });
  } catch (error) {
    throw new RuntimeUnavailableError("RUNTIME_DOWNLOAD_FAILED", `Could not download the macOS runtime: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok || !response.body) {
    throw new RuntimeUnavailableError("RUNTIME_DOWNLOAD_FAILED", `Could not download the macOS runtime (HTTP ${response.status}).`);
  }
  const hash = createHash("sha256");
  let bytes = 0;
  const reader = Readable.fromWeb(response.body);
  reader.on("data", (chunk) => { hash.update(chunk); bytes += chunk.length; });
  try {
    await pipeline(reader, createWriteStream(destination, { mode: 0o600 }));
  } catch (error) {
    throw new RuntimeUnavailableError("RUNTIME_DOWNLOAD_FAILED", `Could not save the macOS runtime: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { sha256: hash.digest("hex"), bytes };
}

/**
 * Return the verified per-architecture macOS runtime, downloading it into the
 * user's cache once. Options exist so the download/verification flow can be
 * tested without network access or a Mac.
 */
export async function ensureMacRuntime({
  arch = process.arch,
  platform = "darwin",
  env = process.env,
  home = os.homedir(),
  fetchImpl = globalThis.fetch,
  tarImpl = runTar,
  assets = MAC_RUNTIME_ASSETS,
} = {}) {
  const key = macRuntimeKey(platform, arch);
  const asset = assets[key];
  if (!asset) {
    throw new RuntimeUnavailableError("RUNTIME_ARCH_UNSUPPORTED", `The macOS runtime is not available for architecture ${arch}. Supported architectures: Apple Silicon (arm64) and Intel (x64).`);
  }
  const root = macRuntimeDirectory({ platform, arch, env, home });
  const ready = await validInstalledRuntime(root, key, assets);
  if (ready) return { ...ready, key, downloaded: false };
  if (!/^[a-f0-9]{64}$/.test(asset.sha256) || !(asset.bytes > 0)) {
    throw new RuntimeUnavailableError("RUNTIME_NOT_PUBLISHED", `The macOS ${arch} runtime release is not published yet.`);
  }
  if (typeof fetchImpl !== "function") {
    throw new RuntimeUnavailableError("RUNTIME_DOWNLOAD_FAILED", "This DSH version does not provide fetch() for downloading the macOS runtime.");
  }
  // Only the manager-owned cache entry is replaced. AUDIO_JOC_RUNTIME_DIR is
  // an explicit override and is never deleted when its marker is missing.
  if (!env.AUDIO_JOC_RUNTIME_DIR) await rm(root, { recursive: true, force: true }).catch(() => {});
  await mkdir(path.dirname(root), { recursive: true });
  const staging = await mkdtemp(path.join(path.dirname(root), `.${key}-download-`));
  try {
    const archive = path.join(staging, "runtime.tar.gz");
    const digest = await downloadToFile(macRuntimeAssetUrl(key, assets), archive, fetchImpl);
    if (digest.sha256 !== asset.sha256 || digest.bytes !== asset.bytes) {
      throw new RuntimeUnavailableError("RUNTIME_CHECKSUM_MISMATCH", `The downloaded macOS runtime failed SHA-256 verification (received ${digest.sha256}, ${digest.bytes} bytes).`);
    }
    const extracted = path.join(staging, "extracted");
    await mkdir(extracted);
    await tarImpl(["-xzf", archive, "-C", extracted]);
    const layout = runtimeLayout(extracted);
    if (!(await executable(layout.python)) || !(await executable(layout.encoder))) {
      throw new RuntimeUnavailableError("RUNTIME_ARCHIVE_INVALID", "The macOS runtime archive is missing its Python interpreter or JOC encoder.");
    }
    await writeFile(path.join(extracted, ".audio-joc-runtime.json"), JSON.stringify({
      version: MAC_RUNTIME_VERSION, key, sha256: digest.sha256, bytes: digest.bytes,
      python: MAC_RUNTIME_PYTHON_VERSION, numpy: MAC_RUNTIME_NUMPY_VERSION, scipy: MAC_RUNTIME_SCIPY_VERSION,
      encoderCommit: MAC_RUNTIME_ENCODER_COMMIT,
    }, null, 2) + "\n", { mode: 0o600 });
    try {
      await rename(extracted, root);
    } catch (error) {
      // A second conversion/DSH process may have completed the same download.
      if (!(await validInstalledRuntime(root, key, assets))) throw error;
    }
    const installed = await validInstalledRuntime(root, key, assets);
    if (!installed) throw new RuntimeUnavailableError("RUNTIME_ARCHIVE_INVALID", "The macOS runtime could not be installed into the user cache.");
    return { ...installed, key, downloaded: true };
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

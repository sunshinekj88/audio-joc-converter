import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat, mkdir, access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ensureMacRuntime, RuntimeUnavailableError } from "./runtime.js";

const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.join(PLUGIN_DIR, "backend", "convert.py");
const PYDEPS = path.join(PLUGIN_DIR, "vendor", "pydeps");
const WINDOWS_ENCODER = path.join(PLUGIN_DIR, "bin", "dolby-atmos-encoder.exe");
const API_BASE = "/api/audio-joc";
const MAX_CONCURRENT = Math.max(1, typeof os.availableParallelism === "function" ? os.availableParallelism() : (os.cpus()?.length || 1));
const CORE_BITRATES = [640, 768, 896];
const GENERATION_DEFAULTS = Object.freeze({
  coreBitrateKbps: 768,
  gainDb: -7.5,
  pan: "hard71",
  jocSelect: "knapsack",
  jocLambda: 0.001,
  emdfBudget: 511,
  surroundPhaseShift: false,
});
const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  ".mp3", ".flac", ".wav", ".wave", ".m4a", ".m4b", ".aac", ".ogg", ".oga", ".opus",
  ".wma", ".ape", ".aiff", ".aif", ".aifc", ".alac", ".mka", ".mp4", ".webm", ".mkv",
  ".ac3", ".eac3", ".mp2", ".wv", ".spx", ".caf", ".amr", ".tak",
]);

class ApiError extends Error {
  constructor(status, message, english = "") {
    super(message);
    this.status = status;
    this.chinese = message;
    this.english = english || message;
  }
}

function normalizeGenerationOptions(raw) {
  if (raw === undefined || raw === null) return { ...GENERATION_DEFAULTS };
  if (typeof raw !== "object" || Array.isArray(raw)) throw new ApiError(400, "生成选项格式无效。", "Invalid generation options format.");
  const value = (key) => raw[key] === undefined ? GENERATION_DEFAULTS[key] : raw[key];
  const numeric = (key) => {
    const input = value(key);
    return typeof input === "number" || (typeof input === "string" && input.trim() !== "") ? Number(input) : NaN;
  };

  const coreBitrateKbps = numeric("coreBitrateKbps");
  if (!Number.isInteger(coreBitrateKbps) || !CORE_BITRATES.includes(coreBitrateKbps)) {
    throw new ApiError(400, "核心码率必须为 640、768 或 896 kbps。", "Core bitrate must be 640, 768 or 896 kbps.");
  }
  const gainDb = numeric("gainDb");
  if (!Number.isFinite(gainDb) || gainDb < -12 || gainDb > 0) {
    throw new ApiError(400, "母带增益必须在 -12 dB 到 0 dB 之间。", "Master gain must be between -12 dB and 0 dB.");
  }
  const pan = value("pan");
  if (!["hard71", "hard51", "vbap"].includes(pan)) {
    throw new ApiError(400, "声像规律必须为 hard71、hard51 或 vbap。", "Panning law must be hard71, hard51 or vbap.");
  }
  const jocSelect = value("jocSelect");
  if (!["knapsack", "greedy"].includes(jocSelect)) {
    throw new ApiError(400, "JOC 选择策略必须为 knapsack 或 greedy。", "JOC fallback strategy must be knapsack or greedy.");
  }
  const jocLambda = numeric("jocLambda");
  if (!Number.isFinite(jocLambda) || jocLambda < 0 || jocLambda > 0.1) {
    throw new ApiError(400, "JOC λ 必须在 0 到 0.1 之间。", "JOC λ must be between 0 and 0.1.");
  }
  const emdfBudget = numeric("emdfBudget");
  if (!Number.isInteger(emdfBudget) || emdfBudget < 64 || emdfBudget > 511) {
    throw new ApiError(400, "EMDF 预算必须为 64 到 511 之间的整数。", "EMDF budget must be an integer between 64 and 511.");
  }
  const surroundPhaseShift = value("surroundPhaseShift");
  if (typeof surroundPhaseShift !== "boolean") throw new ApiError(400, "环绕相位偏移选项必须为布尔值。", "The surround phase shift option must be a boolean.");
  return { coreBitrateKbps, gainDb, pan, jocSelect, jocLambda, emdfBudget, surroundPhaseShift };
}

const BACKEND_ERROR_EN = new Map([
  ["未找到可解码的音频流", "No decodable audio stream was found."],
  ["音频过短或时长无法识别（至少需要 1 秒）", "Audio is too short or its duration is unknown (at least 1 second is required)."],
  ["解码得到的音频过短", "The decoded audio is too short."],
  ["解码后的时长异常", "The decoded duration is inconsistent with the source."],
  ["部分帧的 JOC 元数据未能写入跳过的字段", "JOC metadata could not be written for some frames' skip fields."],
  ["MKA 封装后未保留 E-AC-3 JOC / Atmos 对象码流", "The MKA wrapper did not retain the E-AC-3 JOC / Atmos object stream."],
  ["MKA 封装后声道或采样率校验失败", "Channel layout or sample rate verification failed after MKA wrapping."],
  ["M4A 封装后未保留 E-AC-3 JOC / Atmos 对象码流", "The M4A wrapper did not retain the E-AC-3 JOC / Atmos object stream."],
  ["M4A 封装后声道或采样率校验失败", "Channel layout or sample rate verification failed after M4A wrapping."],
  ["输出格式必须是 m4a、mka 或 ec3", "Output format must be m4a, mka or ec3."],
  ["核心码率必须为 640、768 或 896 kbps", "Core bitrate must be 640, 768 or 896 kbps."],
  ["母带增益必须在 -12 dB 到 0 dB 之间", "Master gain must be between -12 dB and 0 dB."],
  ["JOC λ 必须在 0 到 0.1 之间", "JOC λ must be between 0 and 0.1."],
  ["EMDF 预算必须在 64 到 511 字节之间", "EMDF budget must be between 64 and 511 bytes."],
  ["源文件不存在", "The source file does not exist."],
  ["插件内置的 JOC 编码器缺失", "The plugin's bundled JOC encoder is missing."],
  ["输出文件已存在", "The output file already exists."],
  ["输出未通过 E-AC-3 JOC 格式校验", "The output failed E-AC-3 JOC format verification."],
  ["输出声道或采样率校验失败", "Output channel layout or sample rate verification failed."],
  ["输出文件在转换期间被创建", "The output file was created during conversion."],
  ["音频过长导致内存不足", "Audio is too long and caused insufficient memory."],
]);

function localizeBackendError(message, language) {
  if (language !== "en" || !message) return message;
  const text = String(message);
  if (BACKEND_ERROR_EN.has(text)) return BACKEND_ERROR_EN.get(text);
  let match = /^转换失败：([^:]+): ([\s\S]*)$/.exec(text);
  if (match) return `Conversion failed: ${match[1]}: ${localizeBackendError(match[2], language)}`;
  match = /^音频时长 ([\d.]+) 分钟，超过当前版本 (\d+) 分钟的单曲上限$/.exec(text);
  if (match) return `Audio duration ${match[1]} minutes exceeds this version's ${match[2]}-minute per-track limit.`;
  match = /^E-AC-3 核心解码失败：([\s\S]*)$/.exec(text);
  if (match) return `E-AC-3 core decoding failed: ${match[1]}`;
  match = /^JOC 元数据注入失败：([\s\S]*)$/.exec(text);
  if (match) return `JOC metadata injection failed: ${match[1]}`;
  match = /^完整解码校验失败：([\s\S]*)$/.exec(text);
  if (match) return `Full decode verification failed: ${match[1]}`;
  match = /^外部编码工具执行失败（退出码 (-?\d+)）$/.exec(text);
  if (match) return `External encoder command failed (exit code ${match[1]}).`;
  match = /^外部编码工具执行失败：([\s\S]*)$/.exec(text);
  if (match) return `External encoder command failed: ${match[1]}`;
  match = /^外部编码进程启动失败：([\s\S]*)$/.exec(text);
  if (match) return `Could not start the external encoder process: ${match[1]}`;
  return text;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function publicJob(job) {
  if (!job) return null;
  let weighted = 0;
  let done = 0;
  let failed = 0;
  let cancelled = 0;
  for (const item of job.items) {
    if (item.status === "done") { weighted += 100; done++; }
    else if (item.status === "error") { weighted += 100; failed++; }
    else if (item.status === "cancelled") { weighted += Math.max(0, Math.min(100, item.progress || 0)); cancelled++; }
    else weighted += Math.max(0, Math.min(100, item.progress || 0));
  }
  return {
    id: job.id,
    status: job.status,
    format: job.outputFormat,
    overwrite: job.overwrite,
    concurrency: job.concurrency,
    options: job.options,
    outputDir: job.outputDir,
    total: job.items.length,
    completed: done,
    failed,
    cancelled,
    settled: done + failed + cancelled,
    overallProgress: job.items.length ? Math.round((weighted / job.items.length) * 10) / 10 : 0,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error || null,
    items: job.items.map((item) => ({
      id: item.id,
      input: item.input,
      name: item.name,
      size: item.size,
      output: item.output,
      status: item.status,
      progress: item.progress,
      stage: item.stage,
      detail: item.detail,
      message: item.message || null,
      overwritten: Boolean(item.overwritten),
      outputSize: Number.isFinite(item.outputSize) ? item.outputSize : null,
      durationMs: item.startedAt && item.finishedAt ? item.finishedAt - item.startedAt : null,
    })),
  };
}

async function exists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function sanitizeStem(input) {
  const parsed = path.parse(input);
  const stem = parsed.name.trim();
  return stem || "audio";
}

export function createAudioJocService(ctx, config = {}) {
  let ffmpeg = config.ffmpeg || "ffmpeg";
  let ffprobe = config.ffprobe || "ffprobe";
  let python = config.python || "python";
  let encoder = config.encoder || WINDOWS_ENCODER;
  let pyDeps = config.pydeps || PYDEPS;
  let environment = null;
  let environmentPromise = null;
  const jobs = new Map();
  let latestJob = null;
  let activeJob = null;
  const activeChildren = new Set();
  let dialogChild = null;
  let dialogOpen = false;
  let planning = false;
  let disposed = false;
  const previewTokens = new Map();
  const previewByItem = new Map();
  const auxiliaryChildren = new Set();
  const systemPlaybackDirs = new Set();

  function pythonEnv() {
    const old = process.env.PYTHONPATH ? path.delimiter + process.env.PYTHONPATH : "";
    return {
      ...process.env,
      PYTHONPATH: pyDeps + old,
      PYTHONUTF8: "1",
      PYTHONIOENCODING: "utf-8",
      PYTHONDONTWRITEBYTECODE: "1",
    };
  }

  function runtimeApiError(error, language) {
    const english = language === "en";
    const detail = error instanceof Error ? error.message : String(error);
    const code = error && error.code;
    if (code === "RUNTIME_ARCH_UNSUPPORTED") {
      return new ApiError(503,
        `当前 macOS 架构不受支持：${process.arch}。仅支持 Apple Silicon（arm64）与 Intel（x64）。`,
        `This macOS architecture is not supported: ${process.arch}. Apple Silicon (arm64) and Intel (x64) are supported.`);
    }
    if (code === "RUNTIME_NOT_PUBLISHED") {
      return new ApiError(503,
        `当前版本尚未发布适用于 macOS ${process.arch} 的运行依赖，请更新或重新安装插件。`,
        `The runtime dependencies for macOS ${process.arch} have not been published for this version. Update or reinstall the plugin.`);
    }
    if (code === "RUNTIME_CHECKSUM_MISMATCH") {
      return new ApiError(503,
        "下载的 macOS 运行依赖未通过 SHA-256 完整性校验，已停止安装。请检查网络连接后重试。",
        "The downloaded macOS runtime dependencies failed SHA-256 integrity verification and were not installed. Check the network connection and try again.");
    }
    if (code === "RUNTIME_ARCHIVE_INVALID") {
      return new ApiError(503,
        "macOS 运行时归档无效或不完整，无法安装。请重试或重新安装插件。",
        "The macOS runtime archive is invalid or incomplete and could not be installed. Try again or reinstall the plugin.");
    }
    if (code === "RUNTIME_DOWNLOAD_FAILED") {
      return new ApiError(503,
        `无法自动下载 macOS 运行时依赖：${detail}。请检查网络连接后重试。`,
        `Could not download the macOS runtime dependencies: ${detail}. Check the network connection and try again.`);
    }
    return new ApiError(503,
      `无法准备 macOS 运行时依赖：${detail}`,
      `Could not prepare the macOS runtime dependencies: ${detail}`);
  }

  async function findMacTool(name, configured) {
    if (configured) return configured;
    const dirs = [
      "/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", "/usr/bin",
      ...String(process.env.PATH || "").split(path.delimiter).filter(Boolean),
    ];
    for (const dir of new Set(dirs)) {
      const candidate = path.join(dir, name);
      try {
        await access(candidate, fsConstants.X_OK);
        const info = await stat(candidate);
        if (info.isFile()) return candidate;
      } catch {}
    }
    return null;
  }

  async function resolveEnvironment(language = "zh") {
    if (environment) return environment;
    if (!environmentPromise) {
      environmentPromise = (async () => {
        let next;
        if (process.platform === "win32") {
          next = {
            platform: "win32", arch: process.arch,
            python: config.python || "python",
            encoder: config.encoder || WINDOWS_ENCODER,
            pydeps: config.pydeps || PYDEPS,
            ffmpeg: config.ffmpeg || "ffmpeg",
            ffprobe: config.ffprobe || "ffprobe",
          };
        } else if (process.platform === "darwin") {
          let runtime;
          try {
            runtime = config.runtime || await ensureMacRuntime();
          } catch (error) {
            throw runtimeApiError(error, language);
          }
          const resolvedFfmpeg = await findMacTool("ffmpeg", config.ffmpeg);
          const resolvedFfprobe = await findMacTool("ffprobe", config.ffprobe);
          if (!resolvedFfmpeg || !resolvedFfprobe) {
            const missing = [!resolvedFfmpeg ? "ffmpeg" : "", !resolvedFfprobe ? "ffprobe" : ""].filter(Boolean).join(" / ");
            throw new ApiError(503,
              `未找到 ${missing}。请先安装 FFmpeg（推荐在 macOS 终端运行：brew install ffmpeg），然后重试。`,
              `${missing} was not found. Install FFmpeg first (on macOS: brew install ffmpeg), then try again.`);
          }
          next = {
            platform: "darwin", arch: process.arch,
            python: config.python || runtime.python,
            encoder: config.encoder || runtime.encoder,
            pydeps: config.pydeps || runtime.pydeps,
            ffmpeg: resolvedFfmpeg,
            ffprobe: resolvedFfprobe,
            runtimeRoot: runtime.root,
            downloaded: Boolean(runtime.downloaded),
          };
        } else {
          throw new ApiError(503,
            `当前系统不受支持：${process.platform}/${process.arch}。此插件支持 Windows 与 macOS（Apple Silicon / Intel）。`,
            `This platform is not supported: ${process.platform}/${process.arch}. This plugin supports Windows and macOS (Apple Silicon / Intel).`);
        }
        python = next.python;
        encoder = next.encoder;
        pyDeps = next.pydeps;
        ffmpeg = next.ffmpeg;
        ffprobe = next.ffprobe;
        environment = next;
        return next;
      })();
    }
    try {
      return await environmentPromise;
    } catch (error) {
      environmentPromise = null;
      if (error instanceof ApiError) throw error;
      throw runtimeApiError(error, language);
    }
  }

  async function planJobInner(body, language = "zh") {
    if (!body || !Array.isArray(body.inputs) || body.inputs.length === 0) {
      throw new ApiError(400, "请先选择至少一个音乐文件。", "Select at least one music file first.");
    }
    const outputDirRaw = typeof body.outputDir === "string" ? body.outputDir.trim() : "";
    if (outputDirRaw && !path.isAbsolute(outputDirRaw)) {
      throw new ApiError(400, "自定义输出目录必须是绝对路径。", "The custom output folder must be an absolute path.");
    }
    const outputDir = outputDirRaw ? path.resolve(outputDirRaw) : null;
    const outputFormat = typeof body.outputFormat === "string" && body.outputFormat.trim()
      ? body.outputFormat.trim().toLowerCase() : "m4a";
    if (!["m4a", "mka", "ec3"].includes(outputFormat)) {
      throw new ApiError(400, "输出格式必须是 m4a、mka 或 ec3。", "Output format must be m4a, mka or ec3.");
    }
    if (body.overwrite !== undefined && typeof body.overwrite !== "boolean") {
      throw new ApiError(400, "覆盖选项格式无效。", "Invalid overwrite option.");
    }
    const overwrite = body.overwrite !== false;
    const options = normalizeGenerationOptions(body.options);
    if (outputDir) {
      try {
        await mkdir(outputDir, { recursive: true });
        const info = await stat(outputDir);
        if (!info.isDirectory()) throw new Error("not a directory");
      } catch {
        throw new ApiError(400, `无法创建或访问输出目录：${outputDir}`, `Could not create or access the output folder: ${outputDir}`);
      }
    }

    const seen = new Set();
    const inputs = [];
    for (const raw of body.inputs) {
      if (typeof raw !== "string" || !raw.trim()) throw new ApiError(400, "文件列表包含无效路径。", "The file list contains an invalid path.");
      if (!path.isAbsolute(raw)) throw new ApiError(400, `不是绝对路径：${raw}`, `Not an absolute path: ${raw}`);
      const resolved = path.resolve(raw);
      const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
      if (!seen.has(key)) { seen.add(key); inputs.push(resolved); }
    }

    const reserved = new Set();
    const items = [];
    for (const input of inputs) {
      let info;
      try { info = await stat(input); } catch { throw new ApiError(400, `文件不存在或无法访问：${input}`, `File does not exist or cannot be accessed: ${input}`); }
      if (!info.isFile()) throw new ApiError(400, `不是普通文件：${input}`, `Not a regular file: ${input}`);
      const destDir = outputDir || path.dirname(input);
      const stem = sanitizeStem(input);
      let target = "";
      for (let n = 0; n < 10000; n++) {
        const candidate = path.join(destDir, `${stem}${n ? ` (${n})` : ""}.${outputFormat}`);
        const key = process.platform === "win32" ? candidate.toLowerCase() : candidate;
        // A selected source is immutable, even when overwrite is enabled. This
        // also covers same-stem inputs such as Song.mp3 + Song.mka running in
        // parallel, where one output name could otherwise target another input.
        if (reserved.has(key) || seen.has(key)) continue;
        if (await exists(candidate)) {
          // Overwrite applies only to the normal unnumbered name. Once a name
          // had to be numbered to avoid another input in this batch, keep the
          // same never-overwrite behavior for that fallback name.
          if (!overwrite || n > 0) continue;
          let replaceable = false;
          try { replaceable = (await stat(candidate)).isFile(); } catch {}
          if (!replaceable) continue;
        }
        target = candidate; reserved.add(key); break;
      }
      if (!target) throw new ApiError(500, `无法为 ${path.basename(input)} 分配输出文件名。`, `Could not allocate an output filename for ${path.basename(input)}.`);
      items.push({
        id: randomUUID(), input, name: path.basename(input), size: info.size, output: target, outputSize: null,
        status: "queued", progress: 0, stage: "queued", detail: "等待转换", message: "",
        startedAt: null, finishedAt: null,
      });
    }
    const jobEnvironment = await resolveEnvironment(language);
    return {
      id: randomUUID(), status: "running", language: language === "en" ? "en" : "zh", outputFormat, overwrite, options, concurrency: Math.min(MAX_CONCURRENT, items.length),
      outputDir, createdAt: Date.now(), environment: jobEnvironment,
      startedAt: null, finishedAt: null, items, error: null,
    };
  }

  async function planJob(body, language = "zh") {
    if (activeJob || planning) throw new ApiError(409, "已有转换任务正在运行，请等待完成或先取消。", "A conversion task is already running. Wait for it to finish or cancel it first.");
    planning = true;
    try {
      return await planJobInner(body, language);
    } finally {
      planning = false;
    }
  }

  function startJob(job) {
    jobs.set(job.id, job);
    latestJob = job;
    activeJob = job;
    void runJob(job);
    return job;
  }

  function killTree(child) {
    if (!child || child.killed) return;
    if (process.platform === "win32" && child.pid) {
      try {
        spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" })
          .on("error", () => { try { child.kill(); } catch {} });
      } catch { try { child.kill(); } catch {} }
    } else {
      // POSIX children are launched as process-group leaders so cancelling
      // also reaches FFmpeg/encoder grandchildren spawned by the Python host.
      try { process.kill(-child.pid, "SIGTERM"); }
      catch { try { child.kill("SIGTERM"); } catch {} }
    }
  }

  function runBackend(job, item, tempDir) {
    return new Promise((resolve) => {
      if (disposed) { resolve({ code: -1, error: job.language === "en" ? "Plugin is disabled" : "插件已停用" }); return; }
      const env = job.environment || environment;
      const args = [
        "-u", BACKEND, "--input", item.input, "--output", item.output, "--format", job.outputFormat, "--temp-dir", tempDir,
        "--ffmpeg", env.ffmpeg, "--ffprobe", env.ffprobe, "--encoder", env.encoder,
      ];
      if (job.overwrite) args.push("--overwrite");
      const options = job.options || GENERATION_DEFAULTS;
      args.push(
        "--core-bitrate", String(options.coreBitrateKbps),
        "--gain-db", String(options.gainDb),
        "--pan", options.pan,
        "--joc-select", options.jocSelect,
        "--joc-lambda", String(options.jocLambda),
        "--emdf-budget", String(options.emdfBudget),
      );
      if (options.surroundPhaseShift) args.push("--surround-phase-shift");
      const spawnOptions = { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: pythonEnv() };
      if (process.platform !== "win32") spawnOptions.detached = true;
      const child = spawn(env.python, args, spawnOptions);
      activeChildren.add(child);
      let stdoutBuf = "";
      let stderrBuf = "";
      let resultPayload = null;
      let errorMessage = "";
      let settled = false;
      const finish = (payload) => {
        if (settled) return;
        settled = true;
        activeChildren.delete(child);
        resolve(payload);
      };
      const consumeLines = (chunk) => {
        stdoutBuf += chunk;
        let idx;
        while ((idx = stdoutBuf.indexOf("\n")) >= 0) {
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (line.startsWith("@@PROGRESS ")) {
            try {
              const p = JSON.parse(line.slice(11));
              item.progress = Math.max(item.progress, Math.min(99, Number(p.progress) || 0));
              item.stage = String(p.stage || item.stage);
              item.detail = String(p.detail || "");
            } catch {}
          } else if (line.startsWith("@@RESULT ")) {
            try { resultPayload = JSON.parse(line.slice(9)); } catch {}
          } else if (line.startsWith("@@ERROR ")) {
            errorMessage = line.slice(8).trim();
          }
        }
      };
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", consumeLines);
      child.stderr.on("data", (chunk) => { stderrBuf = (stderrBuf + chunk).slice(-8000); });
      child.on("error", (err) => {
        if (job.cancelRequested) finish({ code: -1, cancelled: true, error: "已取消" });
        else finish({ code: -1, error: job.language === "en" ? `Could not start Python backend: ${err.message}` : `无法启动 Python 后端：${err.message}` });
      });
      child.on("close", (code) => {
        if (stdoutBuf.trim()) consumeLines("\n");
        // A parsed result is the commit marker printed immediately after the
        // atomic replace. If cancellation races after that point, report the
        // committed file as done rather than falsely claiming it was canceled.
        if (resultPayload) {
          finish({ code: 0, result: resultPayload });
        } else if (job.cancelRequested) {
          finish({ code: code ?? -1, cancelled: true, error: "已取消" });
        } else {
          const lastErr = stderrBuf.trim().split(/\r?\n/).filter(Boolean).slice(-1)[0];
          finish({ code: code ?? -1, error: localizeBackendError(errorMessage, job.language) || lastErr || (job.language === "en" ? `Conversion backend exited with code ${code}` : `转换后端退出码 ${code}`) });
        }
      });
    });
  }

  async function cleanupRetry(dir) {
    for (let i = 0; i < 4; i++) {
      try { await rm(dir, { recursive: true, force: true }); return; } catch { await new Promise((r) => setTimeout(r, 250)); }
    }
  }

  function resolveResultItem(body) {
    if (!body || typeof body.jobId !== "string" || typeof body.itemId !== "string") {
      throw new ApiError(400, "缺少转换任务或结果项标识。", "Missing conversion job or result identifier.");
    }
    const job = jobs.get(body.jobId);
    if (!job) throw new ApiError(404, "转换任务不存在或已过期。", "The conversion job does not exist or has expired.");
    const item = job.items.find((entry) => entry.id === body.itemId);
    if (!item) throw new ApiError(404, "找不到对应的转换结果。", "The corresponding conversion result was not found.");
    if (item.status !== "done") throw new ApiError(409, "只能播放或打开已完成的输出。", "Only completed outputs can be played or opened.");
    return item;
  }

  async function outputInfo(item) {
    try {
      const info = await stat(item.output);
      if (!info.isFile()) throw new Error("not a file");
      return info;
    } catch {
      throw new ApiError(404, "输出文件不存在，可能已被移动或删除。", "The output file no longer exists. It may have been moved or deleted.");
    }
  }

  function runAuxiliary(argv, timeoutMs = 120000, env = process.env) {
    return new Promise((resolve, reject) => {
      let stderr = "";
      let settled = false;
      const spawnOptions = { windowsHide: true, stdio: ["ignore", "ignore", "pipe"], env };
      if (process.platform !== "win32") spawnOptions.detached = true;
      const child = spawn(argv[0], argv.slice(1), spawnOptions);
      auxiliaryChildren.add(child);
      const timer = setTimeout(() => { try { killTree(child); } catch {} }, timeoutMs);
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        auxiliaryChildren.delete(child);
        if (error) reject(error); else resolve();
      };
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-8000); });
      child.on("error", (error) => finish(error));
      child.on("close", (code) => {
        if (code === 0) finish();
        else {
          const detail = stderr.trim().split(/\r?\n/).filter(Boolean).slice(-1)[0];
          finish(new Error(detail || `FFmpeg 退出码 ${code}`));
        }
      });
    });
  }

  async function preparePreview(body) {
    const item = resolveResultItem(body);
    const info = await outputInfo(item);
    const cacheKey = `${body.jobId}:${body.itemId}:${info.mtimeMs}:${info.size}`;
    const existingToken = previewByItem.get(cacheKey);
    if (existingToken) {
      const existing = previewTokens.get(existingToken);
      if (existing) {
        return { token: existingToken, url: `${API_BASE}/playback?token=${existingToken}` };
      }
      previewByItem.delete(cacheKey);
      previewTokens.delete(existingToken);
    }
    const token = randomUUID();
    const previewDir = await mkdtemp(path.join(os.tmpdir(), "dsh-audio-joc-preview-"));
    const previewFile = path.join(previewDir, "preview.mp3");
    const args = [
      ffmpeg, "-v", "error", "-y", "-i", item.output, "-map", "0:a:0", "-vn",
      "-ac", "2", "-ar", "48000", "-c:a", "libmp3lame", "-b:a", "192k",
      "-id3v2_version", "3", "-metadata", `title=${item.name}`, previewFile,
    ];
    try {
      await runAuxiliary(args);
      const data = await readFile(previewFile);
      if (!data.length) throw new Error("未生成预览音频");
      // Keep audition audio in memory only. Chromium can retain file handles
      // after an <audio> element is removed, which would make temp cleanup flaky.
      previewTokens.set(token, { data, key: cacheKey });
      previewByItem.set(cacheKey, token);
      while (previewTokens.size > 8) {
        const oldest = previewTokens.keys().next().value;
        const stale = previewTokens.get(oldest);
        previewTokens.delete(oldest);
        if (stale && previewByItem.get(stale.key) === oldest) previewByItem.delete(stale.key);
      }
    } catch (error) {
      throw new ApiError(500, `无法生成播放预览：${error instanceof Error ? error.message : String(error)}`, `Could not generate the playback preview: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      try { await rm(previewDir, { recursive: true, force: true }); } catch {}
    }
    return { token, url: `${API_BASE}/playback?token=${token}` };
  }

  async function servePreview(token, rangeHeader, headOnly) {
    const entry = token ? previewTokens.get(token) : null;
    if (!entry) throw new ApiError(404, "播放预览不存在或已过期，请重新点击播放。", "The playback preview does not exist or has expired. Click Play again.");
    const data = entry.data;
    const size = data.length;
    if (!size) throw new ApiError(503, "播放预览暂时不可用。", "Playback preview is temporarily unavailable.");
    let start = 0;
    let end = size - 1;
    let status = 200;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
      if (match && (match[1] || match[2])) {
        if (!match[1]) {
          const suffix = Number(match[2]);
          start = Math.max(0, size - suffix);
        } else {
          start = Number(match[1]);
          if (match[2]) end = Math.min(size - 1, Number(match[2]));
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= size) {
          return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}`, "accept-ranges": "bytes", "cache-control": "no-store" } });
        }
        status = 206;
      }
    }
    const length = end - start + 1;
    const headers = {
      "content-type": "audio/mpeg",
      "accept-ranges": "bytes",
      "content-length": String(length),
      "content-range": `bytes ${start}-${end}/${size}`,
      "cache-control": "no-store",
    };
    if (headOnly) return new Response(null, { status, headers });
    return new Response(data.subarray(start, end + 1), { status, headers });
  }

  function launchDetached(command, args, extra = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: false, ...extra });
      child.once("error", reject);
      child.once("spawn", () => { child.unref(); resolve(); });
    });
  }

  async function revealOutput(body) {
    const item = resolveResultItem(body);
    await outputInfo(item);
    let command;
    let args;
    if (process.platform === "win32") { command = "explorer.exe"; args = [`/select,"${item.output}"`]; }
    else if (process.platform === "darwin") { command = "open"; args = ["-R", item.output]; }
    else { command = "xdg-open"; args = [path.dirname(item.output)]; }
    // Explorer parses its raw command line rather than argv: keep /select,"<path>"
    // as one verbatim token so spaces and commas select the file instead of Documents.
    await launchDetached(command, args, process.platform === "win32" ? { windowsVerbatimArguments: true } : {});
  }

  async function playWithSystemPlayer(body) {
    const item = resolveResultItem(body);
    await outputInfo(item);
    if (process.platform === "win32" || process.platform === "darwin") {
      let playbackTarget = item.output;
      if (path.extname(item.output).toLowerCase() === ".ec3") {
        // Windows and macOS often have no handler for the raw .ec3 extension. Wrap the
        // already-encoded packets in a temporary MKA so the system's default
        // Matroska/audio player can play the actual output without re-encoding.
        await releaseSystemPlaybackDirs();
        const dir = await mkdtemp(path.join(os.tmpdir(), "dsh-audio-joc-system-"));
        systemPlaybackDirs.add(dir);
        const wrapped = path.join(dir, "JOC-system-playback.mka");
        try {
          await runAuxiliary([
            ffmpeg, "-v", "error", "-y", "-i", item.output, "-map", "0:a:0", "-c:a", "copy",
            "-disposition:a:0", "default", "-f", "matroska", wrapped,
          ]);
          playbackTarget = wrapped;
        } catch (error) {
          try { await rm(dir, { recursive: true, force: true }); systemPlaybackDirs.delete(dir); } catch {}
          throw error;
        }
      }
      if (process.platform === "win32") {
        const script = "$ErrorActionPreference='Stop'; Start-Process -FilePath $env:AJC_AUDIO_JOC_OUTPUT";
        const encoded = Buffer.from(script, "utf16le").toString("base64");
        await runAuxiliary(
          ["powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
          30000,
          { ...process.env, AJC_AUDIO_JOC_OUTPUT: playbackTarget },
        );
      } else {
        await launchDetached("open", [playbackTarget]);
      }
      return;
    }
    await launchDetached("xdg-open", [item.output]);
  }

  async function releaseSystemPlaybackDirs() {
    for (const dir of Array.from(systemPlaybackDirs)) {
      try { await rm(dir, { recursive: true, force: true }); systemPlaybackDirs.delete(dir); } catch {}
    }
  }

  async function runJob(job) {
    let tempDir = null;
    try {
      tempDir = await mkdtemp(path.join(os.tmpdir(), "dsh-audio-joc-"));
      job.startedAt = Date.now();
      let nextIndex = 0;
      const worker = async () => {
        while (!job.cancelRequested) {
          const index = nextIndex++;
          if (index >= job.items.length) return;
          const item = job.items[index];
          if (item.status !== "queued") continue;
          item.status = "running";
          item.startedAt = Date.now();
          item.stage = "preparing";
          item.detail = "正在分析音乐文件";
          item.progress = 2;
          let outcome;
          try {
            outcome = await runBackend(job, item, tempDir);
          } catch (error) {
            outcome = { code: -1, error: error instanceof Error ? error.message : String(error) };
          }
          item.finishedAt = Date.now();
          if (outcome.code === 0 && outcome.result) {
            item.status = "done"; item.progress = 100; item.stage = "done"; item.detail = "转换完成"; item.message = null;
            item.overwritten = Boolean(outcome.result?.overwritten);
            item.outputSize = Number.isFinite(Number(outcome.result?.bytes)) ? Number(outcome.result.bytes) : null;
            if (outcome.result?.output) item.output = outcome.result.output;
          } else if (outcome.cancelled || job.cancelRequested) {
            item.status = "cancelled"; item.stage = "cancelled"; item.detail = "已取消"; item.message = null;
          } else {
            item.status = "error"; item.stage = "error";
            item.message = outcome.error || (job.language === "en" ? "Conversion failed" : "转换失败");
            item.detail = "转换失败";
          }
        }
      };
      const workerCount = Math.max(1, Math.min(job.concurrency || 1, job.items.length));
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
      if (job.cancelRequested) {
        for (const item of job.items) {
          if (item.status === "queued") { item.status = "cancelled"; item.stage = "cancelled"; item.detail = "已取消"; }
        }
      }
    } catch (error) {
      job.error = error instanceof Error ? error.message : String(error);
      for (const item of job.items) {
        if (item.status === "queued" || item.status === "running") {
          item.status = "error"; item.stage = "error"; item.detail = "任务失败"; item.message = job.error;
        }
      }
    } finally {
      if (tempDir) await cleanupRetry(tempDir);
      job.finishedAt = Date.now();
      if (job.items.every((x) => x.status === "done")) job.status = "completed";
      else if (job.cancelRequested) job.status = "cancelled";
      else if (job.items.some((x) => x.status === "done")) job.status = "partial";
      else job.status = "failed";
      for (const child of Array.from(activeChildren)) { try { killTree(child); } catch {} }
      activeChildren.clear();
      if (activeJob === job) activeJob = null;
    }
  }

  function cancelActive() {
    if (!activeJob) return null;
    activeJob.cancelRequested = true;
    for (const item of activeJob.items) {
      if (item.status === "queued") { item.status = "cancelled"; item.stage = "cancelled"; item.detail = "已取消"; }
    }
    for (const child of Array.from(activeChildren)) { try { killTree(child); } catch {} }
    return activeJob;
  }

  async function scanAudioFolder(folder) {
    if (typeof folder !== "string" || !folder.trim() || !path.isAbsolute(folder.trim())) {
      throw new ApiError(400, "所选文件夹路径无效。", "The selected folder path is invalid.");
    }
    const root = path.resolve(folder.trim());
    let info;
    try { info = await stat(root); } catch { throw new ApiError(400, "所选文件夹不存在或无法访问。", "The selected folder does not exist or cannot be accessed."); }
    if (!info.isDirectory()) throw new ApiError(400, "所选路径不是文件夹。", "The selected path is not a folder.");

    const paths = [];
    let skippedDirectories = 0;
    const pending = [root];
    while (pending.length) {
      const dir = pending.pop();
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if (dir === root) throw new ApiError(400, `无法读取所选文件夹：${error.message}`, `Could not read the selected folder: ${error.message}`);
        skippedDirectories++;
        continue;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          pending.push(full);
        } else if (entry.isFile() && SUPPORTED_AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
          paths.push(full);
        }
      }
    }
    paths.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    return { folder: root, recursive: true, paths, total: paths.length, skippedDirectories };
  }

  function pickFilesMac(locale = "zh") {
    return new Promise((resolve, reject) => {
      if (dialogOpen) { resolve({ paths: [], busy: true }); return; }
      dialogOpen = true;
      const english = String(locale).toLowerCase().startsWith("en");
      const prompt = english ? "Choose music files (multiple)" : "选择音乐文件（可多选）";
      // osascript is part of macOS. The prompt is passed as a separate argument
      // so file names and both UI languages never become AppleScript source.
      const script = [
        "on run argv",
        "  set promptText to item 1 of argv",
        "  try",
        "    set pickedFiles to choose file with prompt promptText with multiple selections allowed",
        "  on error number -128",
        '    return ""',
        "  end try",
        "  set outputLines to {}",
        "  repeat with pickedFile in pickedFiles",
        "    set end of outputLines to POSIX path of pickedFile",
        "  end repeat",
        '  set AppleScript\'s text item delimiters to linefeed',
        "  return outputLines as text",
        "end run",
      ].join("\n");
      const child = spawn("/usr/bin/osascript", ["-l", "AppleScript", "-e", script, prompt], { stdio: ["ignore", "pipe", "pipe"] });
      dialogChild = child;
      let out = "";
      let err = "";
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => { out += chunk; });
      child.stderr.on("data", (chunk) => { err = (err + chunk).slice(-4000); });
      child.once("error", (error) => { dialogOpen = false; dialogChild = null; reject(error); });
      child.once("close", (code) => {
        dialogOpen = false;
        dialogChild = null;
        if (code !== 0) {
          if (/\(-128\)|User canceled|用户取消/i.test(err)) { resolve({ enabled: true, paths: [] }); return; }
          reject(new Error(err.trim() || (english ? `macOS file picker exited with code ${code}` : `macOS 文件选择器退出码 ${code}`)));
          return;
        }
        const text = out.replace(/\r?\n$/, "");
        resolve({ enabled: true, paths: text ? text.split(/\r?\n/).filter(Boolean) : [] });
      });
    });
  }

  function pickFilesWindows(locale = "zh") {
    return new Promise((resolve, reject) => {
      if (dialogOpen) { resolve({ paths: [], busy: true }); return; }
      dialogOpen = true;
      const english = String(locale).toLowerCase().startsWith("en");
      const title = english ? "Choose music files (multiple)" : "选择音乐文件（可多选）";
      const filter = english
        ? "Music files|*.mp3;*.flac;*.wav;*.m4a;*.aac;*.ogg;*.opus;*.wma;*.ape;*.aiff;*.aif;*.alac;*.mka;*.mp4;*.webm|All files|*.*"
        : "音乐文件|*.mp3;*.flac;*.wav;*.m4a;*.aac;*.ogg;*.opus;*.wma;*.ape;*.aiff;*.aif;*.alac;*.mka;*.mp4;*.webm|所有文件|*.*";
      const script = [
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
        "Add-Type -AssemblyName System.Windows.Forms",
        "$dialog = New-Object System.Windows.Forms.OpenFileDialog",
        "$dialog.Title = '" + title + "'",
        "$dialog.Multiselect = $true",
        "$dialog.CheckFileExists = $true",
        "$dialog.Filter = '" + filter + "'",
        "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {",
        "  $result = @{ enabled = $true; paths = @($dialog.FileNames) }",
        "} else { $result = @{ enabled = $true; paths = @() } }",
        "[Console]::Out.Write(($result | ConvertTo-Json -Compress -Depth 4))",
      ].join("\n");
      const encoded = Buffer.from(script, "utf16le").toString("base64");
      let out = "";
      let err = "";
      let child;
      try {
        child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-STA", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      } catch (e) {
        dialogOpen = false;
        reject(e);
        return;
      }
      dialogChild = child;
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (d) => { out += d; });
      child.stderr.on("data", (d) => { err += d; });
      child.on("error", (e) => { dialogOpen = false; dialogChild = null; reject(e); });
      child.on("close", (code) => {
        dialogOpen = false; dialogChild = null;
        if (code !== 0) { reject(new Error(err.trim() || (english ? `File picker exited with code ${code}` : `文件选择器退出码 ${code}`))); return; }
        try {
          const text = out.replace(/^\uFEFF/, "").trim();
          const start = text.indexOf("{"); const end = text.lastIndexOf("}");
          const parsed = JSON.parse(text.slice(start, end + 1));
          resolve({ enabled: true, paths: Array.isArray(parsed.paths) ? parsed.paths : (parsed.paths ? [parsed.paths] : []) });
        } catch (e) { reject(new Error(english ? "Could not parse the file selection result." : "无法解析文件选择结果")); }
      });
    });
  }

  function pickFiles(locale = "zh") {
    if (process.platform === "darwin") return pickFilesMac(locale);
    if (process.platform === "win32") return pickFilesWindows(locale);
    return Promise.reject(new Error("Unsupported platform for native file picker"));
  }

  async function handle(request) {
    const url = new URL(request.url);
    const route = url.pathname;
    const language = String(request.headers.get("x-audio-joc-language") || "").toLowerCase().startsWith("en") ? "en" : "zh";
    const invalidBody = language === "en" ? "Invalid request body." : "请求格式无效";
    try {
      if (route === `${API_BASE}/health`) {
        if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
        return json({
          ok: true, version: "1.8.1", api: API_BASE, maxConcurrent: MAX_CONCURRENT, overwriteDefault: true, folderScan: true,
          coreBitrateOptions: CORE_BITRATES, generationDefaults: GENERATION_DEFAULTS, maxDurationSeconds: 600,
        });
      }
      if (route === `${API_BASE}/pick-files`) {
        if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
        let locale = "zh";
        try { const body = await request.json(); locale = body && typeof body.locale === "string" ? body.locale : locale; } catch {}
        try { const picked = await pickFiles(locale); return json(picked); }
        catch (error) {
          const pickerEnglish = String(locale).toLowerCase().startsWith("en") || language === "en";
          return json({ error: pickerEnglish ? `Could not open the file picker: ${error.message}` : `无法打开文件选择器：${error.message}` }, 500);
        }
      }
      if (route === `${API_BASE}/scan-folder`) {
        if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
        let body;
        try { body = await request.json(); } catch { return json({ error: invalidBody }, 400); }
        return json(await scanAudioFolder(body && body.folder));
      }
      if (route === `${API_BASE}/playback`) {
        if (request.method === "POST") {
          let body;
          try { body = await request.json(); } catch { return json({ error: invalidBody }, 400); }
          const preview = await preparePreview(body);
          return json({ url: preview.url, mediaType: "audio/mpeg" });
        }
        if (request.method === "GET" || request.method === "HEAD") {
          return await servePreview(url.searchParams.get("token") || "", request.headers.get("range"), request.method === "HEAD");
        }
        return json({ error: "Method not allowed" }, 405);
      }
      if (route === `${API_BASE}/reveal`) {
        if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
        let body;
        try { body = await request.json(); } catch { return json({ error: invalidBody }, 400); }
        await revealOutput(body);
        return json({ ok: true });
      }
      if (route === `${API_BASE}/play-system`) {
        if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
        let body;
        try { body = await request.json(); } catch { return json({ error: invalidBody }, 400); }
        await playWithSystemPlayer(body);
        return json({ ok: true });
      }
      if (route === `${API_BASE}/jobs` && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: invalidBody }, 400); }
        const job = await planJob(body, language);
        startJob(job);
        return json({ job: publicJob(job) }, 202);
      }
      if (route === `${API_BASE}/jobs/current` && request.method === "GET") {
        return json({ job: publicJob(latestJob) });
      }
      if (route === `${API_BASE}/jobs/cancel` && request.method === "POST") {
        const job = cancelActive();
        return json({ job: publicJob(job) });
      }
      return json({ error: "Not found" }, 404);
    } catch (error) {
      if (error instanceof ApiError) return json({ error: language === "en" ? error.english : error.chinese }, error.status);
      return json({ error: language === "en" ? `Plugin service error: ${error instanceof Error ? error.message : String(error)}` : `插件服务异常：${error instanceof Error ? error.message : String(error)}` }, 500);
    }
  }

  async function handleNode(req, res) {
    let bodyText = "";
    if (req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      bodyText = Buffer.concat(chunks).toString("utf8");
    }
    const fakeRequest = {
      method: req.method,
      url: "http://local" + (req.url || "/"),
      headers: { get: (name) => req.headers[String(name).toLowerCase()] ?? null },
      async json() { return JSON.parse(bodyText); },
    };
    const response = await handle(fakeRequest);
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    res.end(Buffer.from(await response.arrayBuffer()));
  }

  function routes() {
    return [
      { kind: "exact", path: `${API_BASE}/health`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/pick-files`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/scan-folder`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/playback`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/reveal`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/play-system`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/jobs`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/jobs/current`, auth: "required", handler: handleNode },
      { kind: "exact", path: `${API_BASE}/jobs/cancel`, auth: "required", handler: handleNode },
    ];
  }

  async function dispose() {
    disposed = true;
    if (activeJob) activeJob.cancelRequested = true;
    for (const child of Array.from(activeChildren)) { try { killTree(child); } catch {} }
    if (dialogChild) { try { dialogChild.kill(); } catch {} }
    for (const child of auxiliaryChildren) { try { killTree(child); } catch {} }
    auxiliaryChildren.clear();
    previewTokens.clear();
    previewByItem.clear();
    await releaseSystemPlaybackDirs();
    activeChildren.clear();
    dialogChild = null;
  }

  return {
    routes, handle, planJob, startJob, cancelActive, pickFiles, scanAudioFolder, dispose,
    _debug: { PYDEPS, WINDOWS_ENCODER, BACKEND, resolveEnvironment, getEnvironment: () => environment },
  };
}

export const inject = ["webServer"];

export function apply(ctx, config = {}) {
  const service = createAudioJocService(ctx, config);
  ctx.effect(() => {
    const disposers = service.routes().map((route) => ctx.webServer.register(route));
    return () => {
      for (const dispose of disposers) { try { dispose(); } catch {} }
      void service.dispose();
    };
  });
}

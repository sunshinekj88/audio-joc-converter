window.__ModuleLoader__.load({
  id: "@local/audio-joc-converter",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback, useReducer } = React;
    const API = "/api/audio-joc";
    const PANEL_ID = "audio-joc";
    const GENERATION_DEFAULTS = Object.freeze({
      coreBitrateKbps: 768, gainDb: -7.5, pan: "hard71", jocSelect: "knapsack",
      jocLambda: 0.001, emdfBudget: 511, surroundPhaseShift: false,
    });
    const CORE_BITRATES = [640, 768, 896];
    const UI_LANGUAGE_KEY = "audio-joc-converter.ui-language";
    const uiLanguageListeners = new Set();
    let sessionUiPreference;

    function detectSystemUiLanguage() {
      let primary = "";
      try {
        const nav = window.navigator || {};
        primary = (Array.isArray(nav.languages) && nav.languages[0]) || nav.language || "";
      } catch {}
      return /^zh(?:[-_]|$)/i.test(String(primary).trim()) ? "zh" : "en";
    }

    function normalizeUiPreference(value) {
      if (value === "auto" || value === "zh" || value === "en") return value;
      if (typeof value === "string" && /^zh(?:[-_]|$)/i.test(value.trim())) return "zh";
      if (typeof value === "string" && /^en(?:[-_]|$)/i.test(value.trim())) return "en";
      return null;
    }

    function getUiPreference() {
      if (sessionUiPreference !== undefined) return sessionUiPreference;
      try { return normalizeUiPreference(window.localStorage.getItem(UI_LANGUAGE_KEY)) || "auto"; }
      catch { return "auto"; }
    }

    function resolveUiLanguage(preference = getUiPreference()) {
      return preference === "zh" || preference === "en" ? preference : detectSystemUiLanguage();
    }

    function setUiPreference(value) {
      const normalized = normalizeUiPreference(value) || "auto";
      sessionUiPreference = normalized;
      try {
        if (normalized === "auto") window.localStorage.removeItem(UI_LANGUAGE_KEY);
        else window.localStorage.setItem(UI_LANGUAGE_KEY, normalized);
      } catch {}
      for (const listener of Array.from(uiLanguageListeners)) { try { listener(); } catch {} }
    }

    function subscribeUiLanguage(listener) {
      uiLanguageListeners.add(listener);
      return () => uiLanguageListeners.delete(listener);
    }

    function makeUiTranslator(preference = getUiPreference()) {
      const language = resolveUiLanguage(preference);
      const dictionary = language === "zh" ? ZH : EN;
      const translate = (key, params) => {
        const template = Object.prototype.hasOwnProperty.call(dictionary, key) ? dictionary[key] : (EN[key] || key);
        if (!params) return template;
        return template.replace(/\{(\w+)\}/g, (match, name) => Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match);
      };
      translate.language = language;
      translate.preference = preference;
      return translate;
    }

    const EN = {
      "title": "Audio JOC converter",
      "subtitle": "Convert stereo music into 5.1-channel E‑AC‑3 + Atmos-compatible object audio, with each output kept alongside its source by default.",
      "open": "Open Audio JOC converter",
      "language.label": "Interface language",
      "language.hint": "Defaults to the system display language. Non-Chinese, non-English systems use English. A manual choice is saved on this device.",
      "language.followSystem": "System default ({language})",
      "language.chinese": "Chinese (Simplified)",
      "language.english": "English",
      "notice": "Research-grade object audio: 12 dynamic objects plus an LFE bed. Software decoders such as Cavern can restore the height layers; certified Atmos hardware may fall back to the 5.1 core.",
      "step.select": "Choose music files",
      "step.select.hint": "MP3, FLAC, WAV, M4A, AAC, OGG, OPUS and other formats that FFmpeg can decode. Select several at once.",
      "add": "Add music files",
      "adding": "Waiting for file picker…",
      "chooseSourceFolder": "Choose folder",
      "choosingSourceFolder": "Scanning folder…",
      "clear": "Clear",
      "dismiss": "Dismiss",
      "empty.title": "No files selected yet",
      "empty.body": "Select one or more songs. Each file is converted separately to the format you choose: M4A, MKA or EC3.",
      "count": "{n} selected",
      "remove": "Remove {name}",
      "step.output": "Output location and format",
      "output.hint": "Leave empty to save each result beside its source file. Use the overwrite option below to control files with the same name.",
      "output.placeholder": "Same folder as each source file",
      "chooseFolder": "Choose folder…",
      "choosingFolder": "Choosing…",
      "useSource": "Use source folder",
      "format.label": "Output format",
      "format.groupLabel": "Choose output format",
      "format.m4a": "M4A (recommended)",
      "format.m4aHint": "Audio-branded MP4 with E‑AC‑3 JOC. Windows Explorer directly shows the original title, #, contributing artists, album artist, album, composer, genre, year and cover art.",
      "format.mka": "MKA (Matroska)",
      "format.mkaHint": "Matroska with embedded tags and cover, but Windows’ built-in Explorer does not show #, contributing artists or album for MKA. Choose M4A to see those columns.",
      "format.ec3": "EC3 (raw bitstream)",
      "format.ec3Hint": "Elementary E‑AC‑3 JOC stream only. Raw EC3 cannot embed tags or cover art, so metadata is not carried over.",
      "options.title": "Generation options",
      "options.subtitle": "Every adjustable encoder setting is listed here. Each control shows its allowed values or range; the starting values are the current defaults.",
      "options.defaultsInUse": "Defaults in use",
      "options.modified": "{n} changed",
      "options.reset": "Restore defaults",
      "options.defaultLabel": "Default: {value}",
      "options.on": "On",
      "options.off": "Off",
      "options.coreBitrate": "Core bitrate",
      "options.coreBitrateHint": "Allowed values: 640, 768 or 896 kbps.",
      "options.gain": "Master gain",
      "options.gainHint": "Range: -12.0 to 0.0 dB, step 0.5 dB.",
      "options.pan": "Downmix panning law",
      "options.panHint": "Allowed values: hard71, hard51 or vbap. Downmix and JOC analysis use the same law.",
      "options.pan.hard71": "hard71 · 7.1 nearest-speaker",
      "options.pan.hard51": "hard51 · 5.1 nearest-speaker",
      "options.pan.vbap": "vbap · Vector-based panning",
      "options.jocSelect": "JOC fallback strategy",
      "options.jocSelectHint": "Allowed values: knapsack or greedy.",
      "options.jocSelect.knapsack": "knapsack · Huffman-aware search",
      "options.jocSelect.greedy": "greedy · fast local choice",
      "options.jocLambda": "JOC rate–distortion λ",
      "options.jocLambdaHint": "Range: 0 to 0.1, step 0.0001. Zero disables refinement.",
      "options.emdfBudget": "EMDF metadata budget",
      "options.emdfBudgetHint": "Range: 64 to 511 bytes, integer. 511 is the hard limit.",
      "options.surroundPhaseShift": "Surround +90° phase shift",
      "options.surroundPhaseShiftHint": "Values: off or on. Default off; applied to both downmix and JOC analysis.",
      "overwrite.label": "Overwrite existing files with the same name",
      "overwrite.hintOn": "Default on. An existing output is replaced only after the new conversion fully succeeds. Failure or cancellation keeps the original file intact.",
      "overwrite.hintOff": "Default on. Off: existing files are kept and a numbered name is assigned automatically, such as Song (1).m4a or Song (2).m4a.",
      "step.run": "Start conversion",
      "convert": "Convert selected files",
      "starting": "Starting…",
      "cancel": "Cancel conversion",
      "cancelling": "Cancelling…",
      "rerun": "Convert again",
      "job.title": "Conversion results",
      "job.empty": "Your batch progress and results will appear here.",
      "job.idle": "Not started",
      "job.progressLabel": "Overall conversion progress",
      "job.status.running": "Converting",
      "job.status.completed": "All complete",
      "job.status.partial": "Partly complete",
      "job.status.failed": "Failed",
      "job.status.cancelled": "Cancelled",
      "job.overall": "{settled} of {total} finished",
      "job.doneCount": "{done} succeeded",
      "job.failCount": "{failed} failed",
      "job.cancelCount": "{n} cancelled",
      "job.current": "Working on {name}",
      "job.currentMany": "Converting {n} files in parallel",
      "job.concurrency": "up to {n} at once",
      "item.queued": "Waiting",
      "item.done": "Completed",
      "item.overwritten": "Completed · overwritten",
      "item.error": "Failed",
      "item.cancelled": "Cancelled",
      "item.running": "Converting",
      "item.size": "{size} MB",
      "item.saved": "Saved to:",
      "item.outputSize": "Generated file size: {size} MB",
      "play": "Play",
      "playButton": "Play (stereo preview)",
      "systemPlay": "Default player",
      "systemPlayTitle": "Open this result in the system default audio player",
      "openingPlayer": "Opening…",
      "pause": "Pause",
      "preparingPlayback": "Preparing…",
      "playTitle": "Play a stereo browser preview decoded from this E‑AC‑3 JOC output",
      "openFolder": "Open folder",
      "openingFolder": "Opening…",
      "playback.error": "Playback failed: {message}",
      "systemPlayback.error": "Could not open the default player: {message}",
      "notice.error.reveal": "Could not open the folder: {message}",
      "stage.preparing": "Analysing audio",
      "stage.mastering": "Building spatial objects",
      "stage.rendering_core": "Rendering 5.1 core",
      "stage.encoding_core": "Encoding E-AC-3 core",
      "stage.encoding_objects": "Writing Atmos objects and JOC data",
      "stage.verifying": "Verifying stream",
      "stage.packaging_metadata": "Packaging metadata and cover",
      "stage.finalizing": "Finishing output",
      "stage.done": "Completed",
      "stage.error": "Failed",
      "stage.cancelled": "Cancelled",
      "stage.queued": "Waiting",
      "notice.error.pick": "Could not open the file picker: {message}",
      "notice.error.folder": "Could not open the folder picker: {message}",
      "notice.error.scanFolder": "Could not scan the selected folder: {message}",
      "notice.folder.none": "No supported audio files were found in the selected folder or its subfolders.",
      "notice.folder.result": "Folder scan complete (including subfolders). Newly added: {added}; already in the list: {duplicate}.",
      "notice.folder.resultSkipped": "Folder scan complete (including subfolders). Newly added: {added}; already in the list: {duplicate}. Warning: unreadable subfolders: {skipped}; some files may be missing.",
      "notice.error.start": "Could not start conversion: {message}",
      "notice.error.cancel": "Could not cancel: {message}",
      "notice.error.network": "Cannot reach the converter service. Is the plugin enabled?",
      "error.previewMissingUrl": "missing preview URL",
      "error.pickerUnavailable": "directory picker unavailable",
      "error.audioElement": "browser audio element error",
    };
    const ZH = {
      "title": "音频 JOC 转换器",
      "subtitle": "把立体声音乐转换为 5.1 声道 E‑AC‑3 + Atmos 兼容对象音频；每个输出默认保存在对应源文件旁。",
      "open": "打开音频 JOC 转换器",
      "language.label": "界面语言",
      "language.hint": "默认跟随系统显示语言；非中文或英文系统使用英文。手动选择会保存在本机。",
      "language.followSystem": "跟随系统（{language}）",
      "language.chinese": "简体中文",
      "language.english": "English",
      "notice": "研究级对象音频：12 个动态对象＋1 个 LFE 底床。Cavern 等软件解码器可还原高度层；认证 Atmos 硬件可能回退播放 5.1 核心。",
      "step.select": "选择音乐文件",
      "step.select.hint": "支持 MP3、FLAC、WAV、M4A、AAC、OGG、OPUS 等 FFmpeg 可解码格式，可一次多选。",
      "add": "添加音乐文件",
      "adding": "等待文件选择…",
      "chooseSourceFolder": "选择文件夹",
      "choosingSourceFolder": "正在扫描文件夹…",
      "clear": "清空",
      "dismiss": "关闭",
      "empty.title": "还没有选择文件",
      "empty.body": "选择一个或多个歌曲，每个文件会单独转换为你选择的格式：M4A、MKA 或 EC3。",
      "count": "已选择 {n} 个文件",
      "remove": "移除 {name}",
      "step.output": "输出位置与格式",
      "output.hint": "留空即保存到各源文件所在目录。是否覆盖同名文件由下方选项控制。",
      "output.placeholder": "默认：与各源文件相同目录",
      "chooseFolder": "选择文件夹…",
      "choosingFolder": "选择中…",
      "useSource": "恢复源目录",
      "format.label": "生成格式",
      "format.groupLabel": "选择生成格式",
      "format.m4a": "M4A（推荐）",
      "format.m4aHint": "带音频品牌标识的 MP4 容器，仍为 E‑AC‑3 JOC。Windows 资源管理器可直接显示原曲标题、#、参与创作的艺术家、专辑艺术家、唱片集、作曲家、流派、年份及封面。",
      "format.mka": "MKA（Matroska）",
      "format.mkaHint": "Matroska 容器，文件内已嵌入标签和封面，但 Windows 资源管理器内置不显示 MKA 的 #、参与创作的艺术家和唱片集；要直接查看这些列请选 M4A。",
      "format.ec3": "EC3（原始码流）",
      "format.ec3Hint": "仅原始 E‑AC‑3 JOC 码流。EC3 文件本身无法嵌入标签或封面，因此不会保留元数据。",
      "options.title": "生成选项",
      "options.subtitle": "这里列出所有可调的编码设置；每项显示允许值或范围，初始值即当前默认值。",
      "options.defaultsInUse": "使用默认值",
      "options.modified": "已修改 {n} 项",
      "options.reset": "恢复默认值",
      "options.defaultLabel": "默认：{value}",
      "options.on": "开启",
      "options.off": "关闭",
      "options.coreBitrate": "核心码率",
      "options.coreBitrateHint": "可选值：640 / 768 / 896 kbps。",
      "options.gain": "母带增益",
      "options.gainHint": "范围：-12.0 至 0.0 dB，步进 0.5 dB。",
      "options.pan": "下混声像规律",
      "options.panHint": "可选值：hard71 / hard51 / vbap；下混与 JOC 分析使用同一规律。",
      "options.pan.hard71": "hard71 · 7.1 最近扬声器",
      "options.pan.hard51": "hard51 · 5.1 最近扬声器",
      "options.pan.vbap": "vbap · 矢量幅度声像",
      "options.jocSelect": "JOC 回退选择策略",
      "options.jocSelectHint": "可选值：knapsack / greedy。",
      "options.jocSelect.knapsack": "knapsack · 霍夫曼感知的率失真搜索",
      "options.jocSelect.greedy": "greedy · 逐对象快速贪心",
      "options.jocLambda": "JOC 率失真权重 λ",
      "options.jocLambdaHint": "范围：0 至 0.1，步进 0.0001；0 表示关闭率失真迭代优化。",
      "options.emdfBudget": "EMDF 元数据预算",
      "options.emdfBudgetHint": "范围：64 至 511 字节的整数；511 是硬上限。",
      "options.surroundPhaseShift": "环绕声道 +90° 相位偏移",
      "options.surroundPhaseShiftHint": "可选：关闭 / 开启。默认关闭；同时应用于下混与 JOC 分析。",
      "overwrite.label": "覆盖同名文件",
      "overwrite.hintOn": "默认开启。开：仅在新转换完整成功后替换已有同名输出；失败或取消不会破坏原文件。",
      "overwrite.hintOff": "默认开启。关：保留已有文件并自动编号，例如“名称 (1).m4a”“名称 (2).m4a”。",
      "step.run": "开始转换",
      "convert": "转换所选文件",
      "starting": "正在启动…",
      "cancel": "取消转换",
      "cancelling": "正在取消…",
      "rerun": "再次转换",
      "job.title": "转换结果",
      "job.empty": "批量进度和结果会显示在这里。",
      "job.idle": "尚未开始",
      "job.progressLabel": "整体转换进度",
      "job.status.running": "转换中",
      "job.status.completed": "全部完成",
      "job.status.partial": "部分完成",
      "job.status.failed": "转换失败",
      "job.status.cancelled": "已取消",
      "job.overall": "已结束 {settled} / {total}",
      "job.doneCount": "成功 {done}",
      "job.failCount": "失败 {failed}",
      "job.cancelCount": "取消 {n}",
      "job.current": "正在处理 {name}",
      "job.currentMany": "正在同时转换 {n} 个文件",
      "job.concurrency": "同时最多 {n} 个",
      "item.queued": "等待中",
      "item.done": "已完成",
      "item.overwritten": "已完成 · 已覆盖同名文件",
      "item.error": "失败",
      "item.cancelled": "已取消",
      "item.running": "转换中",
      "item.size": "{size} MB",
      "item.saved": "保存到：",
      "item.outputSize": "生成文件大小：{size} MB",
      "play": "播放",
      "playButton": "播放（立体声试听）",
      "systemPlay": "默认播放器播放",
      "systemPlayTitle": "调用系统默认音频播放器打开此结果",
      "openingPlayer": "正在打开…",
      "pause": "暂停",
      "preparingPlayback": "正在准备…",
      "playTitle": "播放由该 E‑AC‑3 JOC 输出解码的立体声试听预览",
      "openFolder": "打开所在目录",
      "openingFolder": "正在打开…",
      "playback.error": "播放失败：{message}",
      "systemPlayback.error": "无法调用默认播放器：{message}",
      "notice.error.reveal": "无法打开所在目录：{message}",
      "stage.preparing": "正在分析音频",
      "stage.mastering": "正在构建空间对象",
      "stage.rendering_core": "正在渲染 5.1 核心",
      "stage.encoding_core": "正在编码 E‑AC‑3 核心",
      "stage.encoding_objects": "正在写入全景声对象与 JOC 数据",
      "stage.verifying": "正在校验码流",
      "stage.packaging_metadata": "正在封装原曲标签与封面",
      "stage.finalizing": "正在完成输出",
      "stage.done": "已完成",
      "stage.error": "转换失败",
      "stage.cancelled": "已取消",
      "stage.queued": "等待中",
      "notice.error.pick": "无法打开文件选择器：{message}",
      "notice.error.folder": "无法打开文件夹选择器：{message}",
      "notice.error.scanFolder": "无法扫描所选文件夹：{message}",
      "notice.folder.none": "所选文件夹及其子文件夹中没有找到支持的音频文件。",
      "notice.folder.result": "文件夹扫描完成（含子文件夹）：新增 {added} 个，已在列表中 {duplicate} 个。",
      "notice.folder.resultSkipped": "文件夹扫描完成（含子文件夹）：新增 {added} 个，已在列表中 {duplicate} 个。注意：有 {skipped} 个子文件夹无法读取，可能遗漏部分文件。",
      "notice.error.start": "无法启动转换：{message}",
      "notice.error.cancel": "无法取消：{message}",
      "notice.error.network": "无法连接转换服务，插件是否已启用？",
      "error.previewMissingUrl": "缺少预览地址",
      "error.pickerUnavailable": "目录选择器不可用",
      "error.audioElement": "浏览器音频元素错误",
    };

    const CSS = `
.ajc-panel, .ajc-panel * { box-sizing: border-box; }
.ajc-panel { min-height: 100%; height: 100%; overflow: auto; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: 14px/1.5 system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif; }
.ajc-shell { max-width: 1000px; margin: 0 auto; padding: 32px clamp(20px, 4vw, 48px) 64px; }
.ajc-hero { display: flex; flex-wrap: wrap; gap: 18px; align-items: center; margin-bottom: 22px; }
.ajc-hero-icon { width: 58px; height: 58px; flex: 0 0 auto; border-radius: 17px; display: grid; place-items: center; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); }
.ajc-hero h1 { margin: 0 0 4px; font-size: clamp(22px, 3vw, 30px); line-height: 1.2; letter-spacing: -.025em; font-weight: 680; }
.ajc-hero p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 14px; max-width: 760px; }
.ajc-language { display: flex; align-items: center; gap: 7px; margin-left: auto; align-self: flex-start; flex: 0 0 auto; }
.ajc-language-label { color: var(--dsw-alias-label-secondary); font-size: 12px; white-space: nowrap; }
.ajc-language-select { height: 32px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; cursor: pointer; }
.ajc-notice { display: flex; gap: 11px; align-items: flex-start; padding: 12px 15px; border-radius: 12px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 13px; margin-bottom: 20px; }
.ajc-notice svg { flex: 0 0 auto; margin-top: 2px; color: var(--dsw-alias-state-warn-primary); }
.ajc-alert { margin-bottom: 18px; padding: 11px 14px; border-radius: 10px; border: 1px solid var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-state-error-primary); display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
.ajc-alert button { border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 4px; font: inherit; text-decoration: underline; }
.ajc-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; padding: 20px 22px; margin-bottom: 16px; }
.ajc-card-head { display: flex; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.ajc-card-title { display: flex; align-items: center; gap: 10px; font-weight: 650; font-size: 15px; margin: 0; }
.ajc-number { width: 24px; height: 24px; border-radius: 8px; display: inline-grid; place-items: center; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; font-weight: 650; }
.ajc-hint { margin: 6px 0 14px 34px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.ajc-actions { display: flex; flex-wrap: wrap; gap: 9px; align-items: center; }
.ajc-folder-feedback { margin-top: 11px; padding: 8px 11px; border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); display: flex; align-items: flex-start; gap: 7px; font-size: 12.5px; line-height: 1.5; }
.ajc-folder-feedback svg { flex: 0 0 auto; margin-top: 2px; color: var(--dsw-alias-brand-primary); }
.ajc-folder-feedback.warning { border: 1px solid var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-label-primary); }
.ajc-folder-feedback.warning svg { color: var(--dsw-alias-state-warn-primary); }
.ajc-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; min-height: 36px; padding: 7px 13px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-weight: 550; display: inline-flex; align-items: center; justify-content: center; gap: 7px; cursor: pointer; transition: filter .14s, opacity .14s, transform .08s; }
.ajc-btn:hover:not(:disabled) { filter: brightness(1.08); }
.ajc-btn:active:not(:disabled) { transform: translateY(1px); }
.ajc-btn:focus-visible, .ajc-link:focus-visible, .ajc-file-remove:focus-visible, .ajc-text-input:focus-visible, .ajc-side-action:focus-visible, .ajc-format-option:focus-visible, .ajc-format-option:focus-within, .ajc-overwrite:focus-within, .ajc-gen-select:focus-visible, .ajc-gen-range:focus-visible, .ajc-language-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ajc-btn:disabled { opacity: .48; cursor: not-allowed; }
.ajc-btn.primary { background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); border-color: transparent; }
.ajc-btn.danger { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.ajc-btn.ghost { background: transparent; border-color: transparent; color: var(--dsw-alias-label-secondary); padding-inline: 9px; }
.ajc-btn.small { min-height: 30px; font-size: 12.5px; padding: 4px 9px; border-radius: 7px; }
.ajc-empty { border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px; padding: 24px 16px; text-align: center; color: var(--dsw-alias-label-secondary); margin-top: 14px; }
.ajc-empty strong { display: block; color: var(--dsw-alias-label-primary); font-weight: 600; margin: 7px 0 3px; }
.ajc-empty span { font-size: 13px; }
.ajc-filelist { list-style: none; padding: 0; margin: 14px 0 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; overflow: hidden; }
.ajc-file { display: flex; align-items: center; gap: 11px; padding: 10px 12px; min-width: 0; }
.ajc-file + .ajc-file { border-top: 1px solid var(--dsw-alias-border-l1); }
.ajc-file-icon { width: 30px; height: 30px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }
.ajc-file-main { flex: 1 1 auto; min-width: 0; }
.ajc-file-name { display: block; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ajc-file-path { display: block; color: var(--dsw-alias-label-secondary); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
.ajc-file-remove { flex: 0 0 auto; display: grid; place-items: center; width: 30px; height: 30px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); border-radius: 8px; cursor: pointer; }
.ajc-file-remove:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-error-primary); }
.ajc-file-remove:disabled { opacity: .35; cursor: not-allowed; }
.ajc-output-row { display: flex; flex-wrap: wrap; gap: 8px; margin-left: 34px; }
.ajc-text-input { flex: 1 1 320px; min-width: 0; height: 36px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 0 11px; font: inherit; }
.ajc-text-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .85; }
.ajc-text-input:disabled { opacity: .55; }
.ajc-output-hint { margin: 9px 0 0 34px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.ajc-gen-options { margin: 16px 0 0 34px; padding: 14px 14px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-base); }
.ajc-gen-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.ajc-gen-title { display: block; margin: 0; font-size: 13px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.ajc-gen-sub { display: block; margin-top: 3px; max-width: 640px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.45; }
.ajc-gen-head-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.ajc-gen-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(205px, 1fr)); gap: 12px 14px; }
.ajc-gen-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ajc-gen-label-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.ajc-gen-label { color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 600; }
.ajc-gen-default { color: var(--dsw-alias-label-secondary); font-size: 11px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ajc-gen-select { width: 100%; height: 34px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; cursor: pointer; }
.ajc-gen-select:disabled { opacity: .55; cursor: not-allowed; }
.ajc-gen-range-row { display: flex; align-items: center; gap: 9px; height: 34px; }
.ajc-gen-range { flex: 1; min-width: 0; margin: 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.ajc-gen-range:disabled { opacity: .55; cursor: not-allowed; }
.ajc-gen-value { min-width: 72px; text-align: right; color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 650; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ajc-gen-hint { color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.45; }
.ajc-gen-toggles { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; margin-top: 13px; }
.ajc-gen-options .ajc-overwrite { margin: 0; }
.ajc-format-section { margin: 16px 0 0 34px; }
.ajc-field-label { display: block; margin: 0 0 7px; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ajc-format-options { display: flex; flex-wrap: wrap; gap: 10px; }
.ajc-format-option { flex: 1 1 220px; min-width: 0; display: flex; align-items: flex-start; gap: 10px; text-align: left; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer; transition: border-color .14s, background-color .14s; }
.ajc-format-option:hover:not(.disabled) { background: var(--dsw-alias-bg-layer-2); }
.ajc-format-option.selected { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary); }
.ajc-format-option.disabled { opacity: .55; cursor: not-allowed; }
.ajc-radio-dot { flex: 0 0 auto; width: 16px; height: 16px; margin-top: 2px; display: grid; place-items: center; border: 1.5px solid var(--dsw-alias-border-l2); border-radius: 50%; }
.ajc-format-option.selected .ajc-radio-dot { border-color: var(--dsw-alias-brand-primary); }
.ajc-radio-dot::after { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-brand-primary); transform: scale(0); transition: transform .12s ease; }
.ajc-format-option.selected .ajc-radio-dot::after { transform: scale(1); }
.ajc-format-copy { min-width: 0; }
.ajc-format-copy strong { display: block; font-size: 13px; font-weight: 650; }
.ajc-format-copy span { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.45; }
.ajc-overwrite { display: flex; align-items: flex-start; gap: 10px; margin: 14px 0 0 34px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); cursor: pointer; transition: border-color .14s, background-color .14s; }
.ajc-overwrite:hover:not(.disabled) { background: var(--dsw-alias-bg-layer-2); }
.ajc-overwrite.checked { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.ajc-overwrite.disabled { opacity: .55; cursor: not-allowed; }
.ajc-overwrite input { flex: 0 0 auto; width: 17px; height: 17px; margin: 1px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: inherit; }
.ajc-overwrite-copy { min-width: 0; }
.ajc-overwrite-copy strong { display: block; font-size: 13px; font-weight: 650; }
.ajc-overwrite-copy span { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.45; }
.ajc-runbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; padding-top: 2px; }
.ajc-runbar-note { color: var(--dsw-alias-label-secondary); font-size: 13px; display: flex; align-items: center; gap: 8px; }
.ajc-runbar-actions { display: flex; gap: 9px; align-items: center; }
.ajc-btn.run { min-width: 172px; min-height: 40px; font-weight: 650; }
.ajc-spin { animation: ajc-spin 1.15s linear infinite; transform-origin: 50% 50%; }
@keyframes ajc-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ajc-spin { animation-duration: 2.8s; } .ajc-btn, .ajc-progress-fill { transition: none !important; } }
.ajc-card.job { padding-bottom: 12px; }
.ajc-job-summary { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 2px 0 0 34px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.ajc-badge { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); font-size: 11.5px; font-weight: 600; white-space: nowrap; }
.ajc-badge.running { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.ajc-badge.completed, .ajc-badge.done { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.ajc-badge.failed, .ajc-badge.error { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.ajc-badge.partial, .ajc-badge.cancelled { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }
.ajc-badge.queued { color: var(--dsw-alias-label-secondary); }
.ajc-overall { margin: 15px 0 16px; }
.ajc-overall-head { display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--dsw-alias-label-secondary); margin-bottom: 6px; }
.ajc-overall-head strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
.ajc-progress { height: 6px; border-radius: 99px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.ajc-progress-fill { height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); transition: width .35s ease; }
.ajc-progress-fill.success { background: var(--dsw-alias-state-success-primary); }
.ajc-progress-fill.error { background: var(--dsw-alias-state-error-primary); }
.ajc-progress-fill.warn { background: var(--dsw-alias-state-warn-primary); }
.ajc-job-list { list-style: none; padding: 0; margin: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.ajc-job-item { padding: 14px 0 13px; }
.ajc-job-item + .ajc-job-item { border-top: 1px solid var(--dsw-alias-border-l1); }
.ajc-job-row { display: flex; gap: 11px; align-items: flex-start; }
.ajc-item-status { flex: 0 0 auto; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); margin-top: 1px; }
.ajc-item-status.done { color: var(--dsw-alias-state-success-primary); }
.ajc-item-status.error { color: var(--dsw-alias-state-error-primary); }
.ajc-item-status.running { color: var(--dsw-alias-brand-primary); }
.ajc-item-status.cancelled { color: var(--dsw-alias-state-warn-primary); }
.ajc-item-main { flex: 1; min-width: 0; }
.ajc-item-top { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.ajc-item-name { font-weight: 600; overflow-wrap: anywhere; }
.ajc-item-meta { font-size: 12px; color: var(--dsw-alias-label-secondary); flex: 0 0 auto; }
.ajc-item-detail { margin-top: 2px; font-size: 12.5px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.ajc-item-detail.error { color: var(--dsw-alias-state-error-primary); }
.ajc-item-progress { margin-top: 8px; }
.ajc-item-output { margin-top: 5px; font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.ajc-item-output strong { color: var(--dsw-alias-label-primary); font-weight: 550; }
.ajc-item-generated-size { margin-top: 3px; font-size: 12.5px; font-weight: 550; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.ajc-result-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 9px; }
.ajc-result-btn { min-height: 30px; padding: 4px 10px; }
.ajc-result-btn.play { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.ajc-playback-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; overflow-wrap: anywhere; }
.ajc-job-empty { margin: 10px 0 2px 34px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.ajc-footnote { color: var(--dsw-alias-label-secondary); font-size: 12px; text-align: center; margin-top: 22px; }
.ajc-side-action { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border-radius: 8px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.ajc-side-action:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.ajc-side-action.rail { width: 28px; padding: 0; justify-content: center; }
@media (max-width: 650px) {
  .ajc-shell { padding: 22px 14px 44px; }
  .ajc-card { padding: 16px; border-radius: 14px; }
  .ajc-hero { align-items: flex-start; gap: 13px; }
  .ajc-hero-icon { width: 46px; height: 46px; border-radius: 13px; }
  .ajc-hint, .ajc-output-hint, .ajc-format-section, .ajc-overwrite, .ajc-gen-options { margin-left: 0; }
  .ajc-output-row { margin-left: 0; }
  .ajc-job-summary { margin-left: 0; }
  .ajc-runbar { align-items: stretch; }
  .ajc-runbar-actions, .ajc-btn.run { width: 100%; }
  .ajc-runbar-actions .ajc-btn { flex: 1; }
}
`;

    function Icon({ name, size = 18, className, strokeWidth = 1.8 }) {
      const common = {
        width: size, height: size, viewBox: "0 0 24 24", fill: "none",
        stroke: "currentColor", strokeWidth, strokeLinecap: "round", strokeLinejoin: "round",
        "aria-hidden": true, className,
      };
      if (name === "wave") return h("svg", { ...common, viewBox: "0 0 36 36", width: size, height: size },
        h("defs", null, h("linearGradient", { id: "ajc-wave-grad", x1: "4", y1: "6", x2: "32", y2: "30", gradientUnits: "userSpaceOnUse" },
          h("stop", { offset: "0", stopColor: "#36b6c9" }), h("stop", { offset: "1", stopColor: "#6b6ff1" }))),
        h("path", { d: "M18 4.5L29 9v9.2c0 6.3-4.5 10.3-11 13.3-6.5-3-11-7-11-13.3V9l11-4.5Z", fill: "url(#ajc-wave-grad)", opacity: .16, stroke: "none" }),
        h("path", { d: "M18 17v0M14.3 14v6M10.7 11.7v10.6M22.1 13v8M25.7 15.6v3", stroke: "url(#ajc-wave-grad)", strokeWidth: 2.5 }),
        h("path", { d: "M10 6.7L18 3l8 3.7", stroke: "#6b6ff1", strokeWidth: 1.6, opacity: .75 }));
      const paths = {
        plus: h("path", { d: "M12 5v14M5 12h14" }),
        music: h("g", null, h("path", { d: "M9 18V6l10-2v12" }), h("circle", { cx: 6.5, cy: 18, r: 2.5 }), h("circle", { cx: 16.5, cy: 16, r: 2.5 })),
        x: h("path", { d: "m7 7 10 10M17 7 7 17" }),
        folder: h("path", { d: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2.3h7a2 2 0 0 1 2 2v7.7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z" }),
        info: h("g", null, h("circle", { cx: 12, cy: 12, r: 9 }), h("path", { d: "M12 11v5M12 7.7v.2" })),
        check: h("path", { d: "m5 12.5 4.5 4.5L19 7.5" }),
        alert: h("g", null, h("path", { d: "M12 4 3.5 19h17L12 4Z" }), h("path", { d: "M12 9.5v4.3M12 16.4v.2" })),
        spinner: h("path", { d: "M12 3a9 9 0 1 0 9 9", strokeWidth: 2.4 }),
        dash: h("path", { d: "M6 12h12" }),
        clock: h("g", null, h("circle", { cx: 12, cy: 12, r: 8.5 }), h("path", { d: "M12 7.5V12l3 2" })),
        trash: h("g", null, h("path", { d: "M5 7h14M9 7V4.5h6V7M7 7l.8 12h8.4L17 7M10 10.5v5M14 10.5v5" })),
        refresh: h("path", { d: "M19 8V4m0 0h-4m4 0-3.2 3.2A7.5 7.5 0 1 0 19.3 14" }),
        play: h("path", { d: "M8 5.5v13l10.5-6.5L8 5.5Z", fill: "currentColor", stroke: "none" }),
        playExternal: h("g", null, h("rect", { x: 3.5, y: 5, width: 17, height: 14, rx: 2.5 }), h("path", { d: "M10 9v6l5-3-5-3Z", fill: "currentColor", stroke: "none" })),
        pause: h("path", { d: "M8.5 5.5v13M15.5 5.5v13", strokeWidth: 3.2 }),
      };
      return h("svg", common, paths[name] || paths.info);
    }

    function useLocale(ctx) {
      const [, rerender] = useReducer((x) => x + 1, 0);
      useEffect(() => subscribeUiLanguage(rerender), []);
      return makeUiTranslator();
    }

    async function request(ctx, pathname, options = {}) {
      let response;
      try {
        response = await fetch(API + pathname, {
          credentials: "same-origin",
          ...options,
          headers: { "accept": "application/json", "x-audio-joc-language": resolveUiLanguage(), ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) },
        });
      } catch {
        const err = new Error(makeUiTranslator()("notice.error.network"));
        err.network = true;
        throw err;
      }
      let data = null;
      try { data = await response.json(); } catch {}
      if (!response.ok) throw new Error(data && data.error ? data.error : `HTTP ${response.status}`);
      return data;
    }

    function formatSize(bytes) {
      if (!Number.isFinite(bytes)) return "";
      return (bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1);
    }

    function formatLambdaValue(value) {
      return Number(value).toFixed(4).replace(/0+$/, "").replace(/\.$/, "") || "0";
    }

    function formatDuration(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return "";
      const s = Math.round(ms / 1000);
      return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
    }

    function SidebarAction({ ctx, wide }) {
      const t = useLocale(ctx);
      return h("button", {
        type: "button", className: "ajc-side-action" + (wide === false ? " rail" : ""), lang: t.language === "zh" ? "zh-CN" : "en", title: t("open"), "aria-label": t("open"),
        onClick: () => ctx.layout.selectPanel(PANEL_ID),
      }, h("span", { style: { display: "inline-flex" } }, h(Icon, { name: "wave", size: 18 })), wide === false ? null : "JOC");
    }

    function JobItem({ item, jobId, t, playback }) {
      const statusText = t("item." + item.status);
      let statusIcon = "clock";
      if (item.status === "running") statusIcon = "spinner";
      if (item.status === "done") statusIcon = "check";
      if (item.status === "error") statusIcon = "alert";
      if (item.status === "cancelled") statusIcon = "dash";
      const showProgress = item.status === "running";
      const percent = Math.max(0, Math.min(100, item.progress || 0));
      let detail = t("stage." + (item.stage || item.status));
      let detailClass = "ajc-item-detail";
      if (item.status === "error") { detail = `${t("item.error")}${t.language === "zh" ? "：" : ": "}${item.message || t("stage.error")}`; detailClass += " error"; }
      else if (item.status === "done") detail = (item.overwritten ? t("item.overwritten") : t("item.done")) + (item.durationMs ? ` · ${formatDuration(item.durationMs)}` : "");
      else if (item.status === "cancelled") detail = t("item.cancelled");
      else if (item.status === "running") detail = `${detail} · ${Math.round(percent)}%`;
      else detail = t("item.queued");
      const resultKey = `${jobId}:${item.id}`;
      const isActivePreview = playback.previewKey === resultKey;
      const isLoadingPreview = playback.previewLoadingKey === resultKey;
      const isPlayingPreview = isActivePreview && playback.previewPlaying;
      const isRevealing = playback.revealLoadingKey === resultKey;
      const isOpeningPlayer = playback.externalLoadingKey === resultKey;
      const previewError = playback.previewError && playback.previewError.key === resultKey ? playback.previewError.message : "";
      const externalError = playback.externalError && playback.externalError.key === resultKey ? playback.externalError.message : "";
      const revealError = playback.revealError && playback.revealError.key === resultKey ? playback.revealError.message : "";
      const playLabel = isPlayingPreview ? t("pause") : t("playButton");
      return h("li", { className: "ajc-job-item" },
        h("div", { className: "ajc-job-row" },
          h("div", { className: `ajc-item-status ${item.status}`, title: statusText },
            h(Icon, { name: statusIcon, size: item.status === "running" ? 17 : 16, className: item.status === "running" ? "ajc-spin" : "" })),
          h("div", { className: "ajc-item-main" },
            h("div", { className: "ajc-item-top" },
              h("span", { className: "ajc-item-name" }, item.name),
              h("span", { className: "ajc-item-meta" }, t("item.size", { size: formatSize(item.size) }))),
            h("div", { className: detailClass }, detail),
            showProgress ? h("div", { className: "ajc-item-progress" },
              h("div", { className: "ajc-progress", role: "progressbar", "aria-label": t("job.current", { name: item.name }), "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(percent) },
                h("div", { className: "ajc-progress-fill", style: { width: `${percent}%` } }))) : null,
            item.status === "done" ? h(React.Fragment, null,
              h("div", { className: "ajc-item-output" }, h("strong", null, t("item.saved")), " ", item.output),
              Number.isFinite(item.outputSize) ? h("div", { className: "ajc-item-generated-size", title: `${item.outputSize.toLocaleString()} bytes` }, t("item.outputSize", { size: formatSize(item.outputSize) })) : null,
              h("div", { className: "ajc-result-actions" },
                h("button", {
                  type: "button", className: "ajc-btn small ajc-result-btn play",
                  disabled: isLoadingPreview, "aria-pressed": isPlayingPreview,
                  "aria-label": `${playLabel} ${item.name}`,
                  title: t("playTitle"),
                  onClick: () => playback.toggle(jobId, item.id, resultKey),
                },
                h(Icon, { name: isLoadingPreview ? "spinner" : isPlayingPreview ? "pause" : "play", size: 14, className: isLoadingPreview ? "ajc-spin" : "" }),
                isLoadingPreview ? t("preparingPlayback") : playLabel),
                h("button", {
                  type: "button", className: "ajc-btn small ajc-result-btn",
                  disabled: isOpeningPlayer,
                  "aria-label": `${t("systemPlay")}: ${item.name}`,
                  title: t("systemPlayTitle"),
                  onClick: () => playback.playExternal(jobId, item.id, resultKey),
                },
                h(Icon, { name: isOpeningPlayer ? "spinner" : "playExternal", size: 15, className: isOpeningPlayer ? "ajc-spin" : "" }),
                isOpeningPlayer ? t("openingPlayer") : t("systemPlay")),
                h("button", {
                  type: "button", className: "ajc-btn small ajc-result-btn",
                  disabled: isRevealing,
                  "aria-label": `${t("openFolder")}: ${item.name}`,
                  onClick: () => playback.reveal(jobId, item.id, resultKey),
                },
                h(Icon, { name: isRevealing ? "spinner" : "folder", size: 15, className: isRevealing ? "ajc-spin" : "" }),
                isRevealing ? t("openingFolder") : t("openFolder")),
                previewError ? h("span", { className: "ajc-playback-error", role: "alert" }, t("playback.error", { message: previewError })) : null,
                externalError ? h("span", { className: "ajc-playback-error", role: "alert" }, t("systemPlayback.error", { message: externalError })) : null,
                revealError ? h("span", { className: "ajc-playback-error", role: "alert" }, t("notice.error.reveal", { message: revealError })) : null)) : null)));
    }

    function JobCard({ job, t, playback }) {
      if (!job) return h("section", { className: "ajc-card job", "aria-label": t("job.title") },
        h("div", { className: "ajc-card-head" }, h("h2", { className: "ajc-card-title" }, h("span", { className: "ajc-number" }, "3"), t("job.title")),
          h("span", { className: "ajc-badge queued" }, t("job.idle"))),
        h("p", { className: "ajc-job-empty" }, t("job.empty")));
      const active = job.items.find((x) => x.status === "running");
      const activeCount = job.items.filter((x) => x.status === "running").length;
      const running = job.status === "running";
      const tone = job.status === "completed" ? "success" : job.status === "failed" ? "error" : job.status === "partial" || job.status === "cancelled" ? "warn" : "";
      return h("section", { className: "ajc-card job", "aria-label": t("job.title") },
        h("div", { className: "ajc-card-head" },
          h("h2", { className: "ajc-card-title" }, h("span", { className: "ajc-number" }, "3"), t("job.title")),
          h("span", { className: `ajc-badge ${job.status}` }, running ? h(Icon, { name: "spinner", size: 12, className: "ajc-spin" }) : null, t("job.status." + job.status))),
        h("div", { className: "ajc-job-summary", "aria-live": "polite" },
          h("span", null, t("job.overall", { settled: job.settled, total: job.total })),
          job.completed ? h("span", null, "· " + t("job.doneCount", { done: job.completed })) : null,
          job.failed ? h("span", null, "· " + t("job.failCount", { failed: job.failed })) : null,
          job.cancelled ? h("span", null, "· " + t("job.cancelCount", { n: job.cancelled })) : null,
          job.concurrency ? h("span", null, "· " + t("job.concurrency", { n: job.concurrency })) : null),
        h("div", { className: "ajc-overall" },
          h("div", { className: "ajc-overall-head" },
            h("strong", null, running && activeCount > 1 ? t("job.currentMany", { n: activeCount }) : running && active ? t("job.current", { name: active.name }) : t("job.overall", { settled: job.settled, total: job.total })),
            h("span", { style: { fontVariantNumeric: "tabular-nums" } }, `${Math.round(job.overallProgress)}%`)),
          h("div", { className: "ajc-progress", role: "progressbar", "aria-label": t("job.progressLabel"), "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(job.overallProgress) },
            h("div", { className: `ajc-progress-fill ${tone}`, style: { width: `${job.overallProgress}%` } }))),
        h("ul", { className: "ajc-job-list" }, job.items.map((item) => h(JobItem, { key: item.id, item, jobId: job.id, t, playback }))));
    }

    function Panel({ ctx }) {
      const t = useLocale(ctx);
      const [files, setFiles] = useState([]);
      const [outputDir, setOutputDir] = useState("");
      const [outputFormat, setOutputFormat] = useState("m4a");
      const [overwrite, setOverwrite] = useState(true);
      const [generationOptions, setGenerationOptions] = useState(() => ({ ...GENERATION_DEFAULTS }));
      const [job, setJob] = useState(null);
      const [picking, setPicking] = useState(false);
      const [pickingFolder, setPickingFolder] = useState(false);
      const [pickingDir, setPickingDir] = useState(false);
      const [starting, setStarting] = useState(false);
      const [cancelling, setCancelling] = useState(false);
      const [error, setError] = useState("");
      const [folderNotice, setFolderNotice] = useState(null);
      const [previewUrl, setPreviewUrl] = useState("");
      const [previewKey, setPreviewKey] = useState("");
      const [previewLoadingKey, setPreviewLoadingKey] = useState("");
      const [previewPlaying, setPreviewPlaying] = useState(false);
      const [previewError, setPreviewError] = useState(null);
      const [revealLoadingKey, setRevealLoadingKey] = useState("");
      const [revealError, setRevealError] = useState(null);
      const [externalLoadingKey, setExternalLoadingKey] = useState("");
      const [externalError, setExternalError] = useState(null);
      const audioRef = useRef(null);
      const previewRequestRef = useRef(0);
      const jobRef = useRef(null);
      jobRef.current = job;

      useEffect(() => {
        // Feedback already shown was localized in the previous choice. Clear
        // transient messages so no stale-language text survives a switch.
        setError("");
        setFolderNotice(null);
        setPreviewError(null);
        setExternalError(null);
        setRevealError(null);
      }, [t.language]);

      useEffect(() => {
        let alive = true;
        request(ctx, "/jobs/current").then((data) => {
          if (!alive || !data || !data.job) return;
          setJob(data.job);
          if (["m4a", "mka", "ec3"].includes(data.job.format)) setOutputFormat(data.job.format);
          if (typeof data.job.overwrite === "boolean") setOverwrite(data.job.overwrite);
          if (data.job.options && typeof data.job.options === "object") setGenerationOptions({ ...GENERATION_DEFAULTS, ...data.job.options });
        }).catch(() => {});
        return () => { alive = false; };
      }, [ctx]);

      useEffect(() => {
        if (!job || job.status !== "running") return undefined;
        let alive = true;
        let timer = null;
        const tick = async () => {
          try {
            const data = await request(ctx, "/jobs/current");
            if (!alive) return;
            if (data.job && data.job.id === job.id) setJob(data.job);
          } catch (e) {
            if (alive && e.network) setError(e.message);
          }
          if (alive) timer = window.setTimeout(tick, 600);
        };
        timer = window.setTimeout(tick, 450);
        return () => { alive = false; if (timer) window.clearTimeout(timer); };
      }, [ctx, job && job.id, job && job.status]);

      useEffect(() => {
        if (!previewUrl || !previewKey) return undefined;
        const audio = audioRef.current;
        if (!audio) return undefined;
        let cancelled = false;
        setPreviewError(null);
        const started = audio.play();
        if (started && typeof started.catch === "function") {
          started.catch((failure) => {
            if (cancelled || (failure && failure.name === "AbortError")) return;
            setPreviewPlaying(false);
            setPreviewLoadingKey("");
            setPreviewError({ key: previewKey, message: failure && failure.message ? failure.message : String(failure) });
          });
        }
        return () => { cancelled = true; };
      }, [previewUrl, previewKey]);

      useEffect(() => {
        const audio = audioRef.current;
        return () => {
          previewRequestRef.current += 1;
          if (audio) { try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch {} }
        };
      }, []);

      const running = Boolean(job && job.status === "running");
      const locked = running || starting || picking || pickingFolder || pickingDir;

      const stopPreview = useCallback(() => {
        previewRequestRef.current += 1;
        const audio = audioRef.current;
        if (audio) { try { audio.pause(); audio.removeAttribute("src"); } catch {} }
        setPreviewUrl("");
        setPreviewKey("");
        setPreviewLoadingKey("");
        setPreviewPlaying(false);
        setPreviewError(null);
        setRevealError(null);
        setExternalError(null);
      }, []);

      const togglePreview = useCallback(async (jobId, itemId, key) => {
        if (previewLoadingKey === key) return;
        const requestId = ++previewRequestRef.current;
        const audio = audioRef.current;
        setPreviewError(null);
        if (previewKey === key && previewUrl && audio) {
          if (audio.paused) {
            setPreviewLoadingKey(key);
            try { await audio.play(); }
            catch (failure) {
              if (requestId !== previewRequestRef.current) return;
              setPreviewLoadingKey("");
              setPreviewError({ key, message: failure && failure.message ? failure.message : String(failure) });
            }
          } else {
            audio.pause();
          }
          return;
        }
        if (audio) audio.pause();
        setPreviewPlaying(false);
        setPreviewKey(key);
        setPreviewUrl("");
        setPreviewLoadingKey(key);
        try {
          const data = await request(ctx, "/playback", { method: "POST", body: JSON.stringify({ jobId, itemId }) });
          if (requestId !== previewRequestRef.current) return;
          if (!data || !data.url) throw new Error(makeUiTranslator()("error.previewMissingUrl"));
          setPreviewKey(key);
          setPreviewUrl(data.url);
        } catch (failure) {
          if (requestId !== previewRequestRef.current) return;
          setPreviewLoadingKey("");
          setPreviewError({ key, message: failure.message || String(failure) });
        }
      }, [ctx, previewKey, previewUrl, previewLoadingKey]);

      const revealResult = useCallback(async (jobId, itemId, key) => {
        setRevealError(null);
        setRevealLoadingKey(key);
        try {
          await request(ctx, "/reveal", { method: "POST", body: JSON.stringify({ jobId, itemId }) });
        } catch (failure) {
          setRevealError({ key, message: failure.message || String(failure) });
        } finally {
          setRevealLoadingKey("");
        }
      }, [ctx]);

      const playExternal = useCallback(async (jobId, itemId, key) => {
        stopPreview();
        setExternalError(null);
        setExternalLoadingKey(key);
        try {
          await request(ctx, "/play-system", { method: "POST", body: JSON.stringify({ jobId, itemId }) });
        } catch (failure) {
          setExternalError({ key, message: failure.message || String(failure) });
        } finally {
          setExternalLoadingKey("");
        }
      }, [ctx, stopPreview]);

      const addFiles = useCallback(async () => {
        setError("");
        setFolderNotice(null);
        setPicking(true);
        try {
          const data = await request(ctx, "/pick-files", { method: "POST", body: JSON.stringify({ locale: t.language }) });
          if (data.paths && data.paths.length) {
            setFiles((previous) => {
              const seen = new Set(previous.map((p) => p.toLowerCase()));
              const next = [...previous];
              for (const p of data.paths) {
                const key = p.toLowerCase();
                if (!seen.has(key)) { seen.add(key); next.push(p); }
              }
              return next;
            });
          }
        } catch (e) { setError(t("notice.error.pick", { message: e.message })); }
        finally { setPicking(false); }
      }, [ctx, t]);

      const chooseSourceFolder = useCallback(async () => {
        setError("");
        setFolderNotice(null);
        setPickingFolder(true);
        try {
          if (!ctx.uiWorkspace || typeof ctx.uiWorkspace.pickDirectory !== "function") throw new Error(makeUiTranslator()("error.pickerUnavailable"));
          const folder = await ctx.uiWorkspace.pickDirectory();
          if (!folder) return;
          const data = await request(ctx, "/scan-folder", { method: "POST", body: JSON.stringify({ folder }) });
          const paths = data && Array.isArray(data.paths) ? data.paths : [];
          if (!paths.length) { setFolderNotice({ text: t("notice.folder.none"), warning: false }); return; }
          const seen = new Set(files.map((p) => p.toLowerCase()));
          const next = [...files];
          let added = 0;
          let duplicate = 0;
          for (const p of paths) {
            const key = p.toLowerCase();
            if (seen.has(key)) { duplicate++; continue; }
            seen.add(key);
            next.push(p);
            added++;
          }
          if (added) setFiles(next);
          const skipped = Number(data.skippedDirectories) || 0;
          setFolderNotice({ text: t(skipped ? "notice.folder.resultSkipped" : "notice.folder.result", { added, duplicate, skipped }), warning: skipped > 0 });
        } catch (e) { setError(t("notice.error.scanFolder", { message: e.message || String(e) })); }
        finally { setPickingFolder(false); }
      }, [ctx, files, t]);

      const chooseFolder = useCallback(async () => {
        setError("");
        setPickingDir(true);
        try {
          if (!ctx.uiWorkspace || typeof ctx.uiWorkspace.pickDirectory !== "function") throw new Error(makeUiTranslator()("error.pickerUnavailable"));
          const picked = await ctx.uiWorkspace.pickDirectory();
          if (picked) setOutputDir(picked);
        } catch (e) { setError(t("notice.error.folder", { message: e.message })); }
        finally { setPickingDir(false); }
      }, [ctx, t]);

      const start = useCallback(async () => {
        if (!files.length || locked) return;
        setError("");
        setFolderNotice(null);
        stopPreview();
        setStarting(true);
        try {
          const data = await request(ctx, "/jobs", { method: "POST", body: JSON.stringify({ inputs: files, outputDir: outputDir.trim() || null, outputFormat, overwrite, options: generationOptions }) });
          if (data && data.job) setJob(data.job);
        } catch (e) { setError(t("notice.error.start", { message: e.message })); }
        finally { setStarting(false); }
      }, [ctx, files, outputDir, outputFormat, overwrite, generationOptions, locked, t, stopPreview]);

      const cancel = useCallback(async () => {
        if (!running) return;
        setError("");
        setCancelling(true);
        try {
          const data = await request(ctx, "/jobs/cancel", { method: "POST" });
          if (data && data.job) setJob(data.job);
        } catch (e) { setError(t("notice.error.cancel", { message: e.message })); }
        finally { setCancelling(false); }
      }, [ctx, running, t]);

      const changedOptionCount = Object.keys(GENERATION_DEFAULTS).filter((key) => String(generationOptions[key]) !== String(GENERATION_DEFAULTS[key])).length + (overwrite !== true ? 1 : 0);
      const updateOption = (patch) => setGenerationOptions((previous) => ({ ...previous, ...patch }));
      const optionBadge = (value) => t("options.defaultLabel", { value });
      const selectField = (id, labelKey, hintKey, value, choices, onValue, defaultText) => h("div", { className: "ajc-gen-field", key: id },
        h("div", { className: "ajc-gen-label-row" },
          h("label", { htmlFor: id, className: "ajc-gen-label" }, t(labelKey)),
          h("span", { id: `${id}-default`, className: "ajc-gen-default" }, optionBadge(defaultText))),
        h("select", { id, className: "ajc-gen-select", value: String(value), disabled: locked, "aria-describedby": `${id}-default ${id}-hint`, onChange: (e) => onValue(e.target.value) },
          choices.map(([optionValue, optionLabel]) => h("option", { key: optionValue, value: optionValue }, optionLabel))),
        h("span", { id: `${id}-hint`, className: "ajc-gen-hint" }, t(hintKey)));
      const rangeField = (id, labelKey, hintKey, value, min, max, step, onValue, displayText, defaultText) => h("div", { className: "ajc-gen-field", key: id },
        h("div", { className: "ajc-gen-label-row" },
          h("label", { htmlFor: id, className: "ajc-gen-label" }, t(labelKey)),
          h("span", { id: `${id}-default`, className: "ajc-gen-default" }, optionBadge(defaultText))),
        h("div", { className: "ajc-gen-range-row" },
          h("input", { id, className: "ajc-gen-range", type: "range", min, max, step, value, disabled: locked,
            "aria-describedby": `${id}-default ${id}-hint`, "aria-valuetext": displayText, onChange: (e) => onValue(Number(e.target.value)) }),
          h("output", { htmlFor: id, className: "ajc-gen-value" }, displayText)),
        h("span", { id: `${id}-hint`, className: "ajc-gen-hint" }, t(hintKey)));

      const playbackApi = {
        previewKey, previewPlaying, previewLoadingKey, previewError, revealLoadingKey, revealError, externalLoadingKey, externalError,
        toggle: togglePreview, reveal: revealResult, playExternal,
      };

      return h("div", { className: "ajc-panel", lang: t.language === "zh" ? "zh-CN" : "en" },
        h("div", { className: "ajc-shell" },
          h("header", { className: "ajc-hero" },
            h("div", { className: "ajc-hero-icon" }, h(Icon, { name: "wave", size: 38 })),
            h("div", null, h("h1", null, t("title")), h("p", null, t("subtitle"))),
            h("label", { className: "ajc-language", title: t("language.hint") },
              h("span", { className: "ajc-language-label" }, t("language.label")),
              h("select", { className: "ajc-language-select", value: t.preference, "aria-label": t("language.label"), title: t("language.hint"), onChange: (e) => setUiPreference(e.target.value) },
                h("option", { value: "auto" }, t("language.followSystem", { language: detectSystemUiLanguage() === "zh" ? t("language.chinese") : t("language.english") })),
                h("option", { value: "zh" }, t("language.chinese")),
                h("option", { value: "en" }, t("language.english"))))),
          h("div", { className: "ajc-notice" }, h(Icon, { name: "info", size: 17 }), h("span", null, t("notice"))),
          error ? h("div", { className: "ajc-alert", role: "alert" }, h("span", null, error), h("button", { type: "button", onClick: () => setError("") }, t("dismiss"))) : null,
          h("section", { className: "ajc-card", "aria-labelledby": "ajc-select-title" },
            h("div", { className: "ajc-card-head" },
              h("h2", { className: "ajc-card-title", id: "ajc-select-title" }, h("span", { className: "ajc-number" }, "1"), t("step.select")),
              files.length ? h("span", { className: "ajc-badge queued" }, t("count", { n: files.length })) : null),
            h("p", { className: "ajc-hint" }, t("step.select.hint")),
            h("div", { className: "ajc-actions" },
              h("button", { type: "button", className: "ajc-btn primary", onClick: addFiles, disabled: locked || picking || pickingFolder, "aria-busy": picking },
                h(Icon, { name: picking ? "spinner" : "plus", size: 17, className: picking ? "ajc-spin" : "" }), picking ? t("adding") : t("add")),
              h("button", { type: "button", className: "ajc-btn", onClick: chooseSourceFolder, disabled: locked || pickingFolder || picking || pickingDir, "aria-busy": pickingFolder },
                h(Icon, { name: pickingFolder ? "spinner" : "folder", size: 16, className: pickingFolder ? "ajc-spin" : "" }), pickingFolder ? t("choosingSourceFolder") : t("chooseSourceFolder")),
              files.length ? h("button", { type: "button", className: "ajc-btn ghost small", disabled: locked || picking || pickingFolder, onClick: () => { setFiles([]); setFolderNotice(null); } },
                h(Icon, { name: "trash", size: 15 }), t("clear")) : null),
            folderNotice ? h("div", { className: `ajc-folder-feedback${folderNotice.warning ? " warning" : ""}`, role: "status", "aria-live": "polite" },
              h(Icon, { name: folderNotice.warning ? "alert" : "check", size: 15 }), h("span", null, folderNotice.text)) : null,
            files.length === 0 ? h("div", { className: "ajc-empty" },
              h(Icon, { name: "music", size: 27 }),
              h("strong", null, t("empty.title")), h("span", null, t("empty.body"))) :
              h("ul", { className: "ajc-filelist", "aria-label": t("step.select") }, files.map((file, index) => {
                const parts = file.split(/[\\/]/);
                const name = parts[parts.length - 1] || file;
                return h("li", { className: "ajc-file", key: file.toLowerCase() },
                  h("span", { className: "ajc-file-icon" }, h(Icon, { name: "music", size: 16 })),
                  h("span", { className: "ajc-file-main" }, h("span", { className: "ajc-file-name", title: name }, name), h("span", { className: "ajc-file-path", title: file }, file)),
                  h("button", { type: "button", className: "ajc-file-remove", disabled: locked || pickingFolder, title: t("remove", { name }), "aria-label": t("remove", { name }),
                    onClick: () => setFiles((previous) => previous.filter((_, i) => i !== index)) }, h(Icon, { name: "x", size: 16 })));
              }))),
          h("section", { className: "ajc-card", "aria-labelledby": "ajc-output-title" },
            h("div", { className: "ajc-card-head" }, h("h2", { className: "ajc-card-title", id: "ajc-output-title" }, h("span", { className: "ajc-number" }, "2"), t("step.output"))),
            h("p", { className: "ajc-hint" }, t("output.hint")),
            h("div", { className: "ajc-output-row" },
              h("input", { className: "ajc-text-input", type: "text", value: outputDir, disabled: locked, spellCheck: false,
                placeholder: t("output.placeholder"), "aria-label": t("step.output"), onChange: (e) => setOutputDir(e.target.value) }),
              h("button", { type: "button", className: "ajc-btn", onClick: chooseFolder, disabled: locked || pickingDir || pickingFolder, "aria-busy": pickingDir },
                h(Icon, { name: pickingDir ? "spinner" : "folder", size: 17, className: pickingDir ? "ajc-spin" : "" }), pickingDir ? t("choosingFolder") : t("chooseFolder")),
              outputDir ? h("button", { type: "button", className: "ajc-btn ghost small", onClick: () => setOutputDir(""), disabled: locked }, t("useSource")) : null),
            h("div", { className: "ajc-gen-options", role: "group", "aria-labelledby": "ajc-gen-title" },
              h("div", { className: "ajc-gen-head" },
                h("div", null,
                  h("span", { className: "ajc-gen-title", id: "ajc-gen-title" }, t("options.title")),
                  h("span", { className: "ajc-gen-sub" }, t("options.subtitle"))),
                h("div", { className: "ajc-gen-head-actions" },
                  h("span", { className: `ajc-badge ${changedOptionCount ? "partial" : "completed"}` }, changedOptionCount ? t("options.modified", { n: changedOptionCount }) : t("options.defaultsInUse")),
                  changedOptionCount ? h("button", { type: "button", className: "ajc-btn ghost small", disabled: locked, onClick: () => { setGenerationOptions({ ...GENERATION_DEFAULTS }); setOverwrite(true); } }, t("options.reset")) : null)),
              h("div", { className: "ajc-gen-grid" },
                selectField("ajc-opt-bitrate", "options.coreBitrate", "options.coreBitrateHint", generationOptions.coreBitrateKbps,
                  CORE_BITRATES.map((rate) => [String(rate), `${rate} kbps`]),
                  (value) => updateOption({ coreBitrateKbps: Number(value) }), `${GENERATION_DEFAULTS.coreBitrateKbps} kbps`),
                rangeField("ajc-opt-gain", "options.gain", "options.gainHint", generationOptions.gainDb, -12, 0, 0.5,
                  (value) => updateOption({ gainDb: value }), `${Number(generationOptions.gainDb).toFixed(1)} dB`, `${GENERATION_DEFAULTS.gainDb.toFixed(1)} dB`),
                selectField("ajc-opt-pan", "options.pan", "options.panHint", generationOptions.pan,
                  [["hard71", t("options.pan.hard71")], ["hard51", t("options.pan.hard51")], ["vbap", t("options.pan.vbap")]],
                  (value) => updateOption({ pan: value }), GENERATION_DEFAULTS.pan),
                selectField("ajc-opt-joc-select", "options.jocSelect", "options.jocSelectHint", generationOptions.jocSelect,
                  [["knapsack", t("options.jocSelect.knapsack")], ["greedy", t("options.jocSelect.greedy")]],
                  (value) => updateOption({ jocSelect: value }), GENERATION_DEFAULTS.jocSelect),
                rangeField("ajc-opt-joc-lambda", "options.jocLambda", "options.jocLambdaHint", generationOptions.jocLambda, 0, 0.1, 0.0001,
                  (value) => updateOption({ jocLambda: value }), formatLambdaValue(generationOptions.jocLambda), formatLambdaValue(GENERATION_DEFAULTS.jocLambda)),
                rangeField("ajc-opt-emdf-budget", "options.emdfBudget", "options.emdfBudgetHint", generationOptions.emdfBudget, 64, 511, 1,
                  (value) => updateOption({ emdfBudget: value }), `${generationOptions.emdfBudget} B`, `${GENERATION_DEFAULTS.emdfBudget} B`)),
              h("div", { className: "ajc-gen-toggles" },
                h("label", { className: `ajc-overwrite${overwrite ? " checked" : ""}${locked ? " disabled" : ""}` },
                  h("input", { type: "checkbox", checked: overwrite, disabled: locked, onChange: (e) => setOverwrite(e.target.checked) }),
                  h("span", { className: "ajc-overwrite-copy" }, h("strong", null, t("overwrite.label")), h("span", null, t(overwrite ? "overwrite.hintOn" : "overwrite.hintOff")))),
                h("label", { className: `ajc-overwrite${generationOptions.surroundPhaseShift ? " checked" : ""}${locked ? " disabled" : ""}` },
                  h("input", { type: "checkbox", checked: generationOptions.surroundPhaseShift, disabled: locked, onChange: (e) => updateOption({ surroundPhaseShift: e.target.checked }) }),
                  h("span", { className: "ajc-overwrite-copy" }, h("strong", null, t("options.surroundPhaseShift")), h("span", null, t("options.surroundPhaseShiftHint")))))),
            h("div", { className: "ajc-format-section" },
              h("span", { className: "ajc-field-label", id: "ajc-format-label" }, t("format.label")),
              h("div", { className: "ajc-format-options", role: "radiogroup", "aria-labelledby": "ajc-format-label" },
                [["m4a", "format.m4a", "format.m4aHint"], ["mka", "format.mka", "format.mkaHint"], ["ec3", "format.ec3", "format.ec3Hint"]].map(([value, titleKey, hintKey]) => {
                  const selected = outputFormat === value;
                  return h("label", { key: value, className: `ajc-format-option${selected ? " selected" : ""}${locked ? " disabled" : ""}` },
                    h("input", {
                      type: "radio", name: "ajc-output-format", value, checked: selected, disabled: locked,
                      onChange: () => setOutputFormat(value),
                      style: { position: "absolute", opacity: 0, pointerEvents: "none" },
                    }),
                    h("span", { className: "ajc-radio-dot", "aria-hidden": true }),
                    h("span", { className: "ajc-format-copy" }, h("strong", null, t(titleKey)), h("span", null, t(hintKey))));
                })))),
          h("div", { className: "ajc-runbar" },
            h("div", { className: "ajc-runbar-note" }, h(Icon, { name: "wave", size: 20 }),
              files.length ? t("step.run") + ` · ${t("count", { n: files.length })}` : t("step.run")),
            h("div", { className: "ajc-runbar-actions" },
              running ? h("button", { type: "button", className: "ajc-btn danger", onClick: cancel, disabled: cancelling, "aria-busy": cancelling },
                h(Icon, { name: cancelling ? "spinner" : "x", size: 16, className: cancelling ? "ajc-spin" : "" }), cancelling ? t("cancelling") : t("cancel")) : null,
              h("button", { type: "button", className: "ajc-btn primary run", onClick: start, disabled: !files.length || locked, "aria-busy": starting },
                h(Icon, { name: starting ? "spinner" : job && job.status !== "running" ? "refresh" : "wave", size: 18, className: starting ? "ajc-spin" : "" }),
                starting ? t("starting") : job && job.status !== "running" ? t("rerun") : t("convert")))),
          h(JobCard, { job, t, playback: playbackApi }),
          h("div", { className: "ajc-footnote" }, "E‑AC‑3 JOC · 48 kHz · 12 objects + LFE")),
        h("audio", {
          ref: audioRef, src: previewUrl || undefined, preload: "none", hidden: true,
          onPlaying: () => { setPreviewPlaying(true); setPreviewLoadingKey(""); setPreviewError(null); },
          onPause: () => setPreviewPlaying(false),
          onEnded: () => { setPreviewPlaying(false); setPreviewLoadingKey(""); if (audioRef.current) { try { audioRef.current.currentTime = 0; } catch {} } },
          onError: () => { if (previewUrl) { setPreviewPlaying(false); setPreviewLoadingKey(""); setPreviewError({ key: previewKey, message: makeUiTranslator()("error.audioElement") }); } },
        }));
    }

    return {
      inject: ["slots", "locale", "layout", "uiWorkspace"],
      apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement("style");
          style.setAttribute("data-audio-joc-converter", "styles");
          style.textContent = CSS;
          document.head.appendChild(style);
          return () => style.remove();
        });
        ctx.effect(() => {
          const disposers = [
            ctx.locale.register("audioJoc", "en", EN),
            ctx.locale.register("audioJoc", "zh", ZH),
            ctx.locale.register("audioJoc", "zh-CN", ZH),
          ];
          return () => disposers.forEach((dispose) => dispose());
        });
        ctx.slots.inject("main", () => ctx.slots.register({ name: "main", key: PANEL_ID }, () => h(Panel, { ctx })));
        ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({ name: "sidebar.footer.action", id: "audio-joc-converter", order: 20 }, (props) => h(SidebarAction, { ctx, wide: props && props.wide })));
      },
      _debug: { detectSystemUiLanguage, resolveUiLanguage, normalizeUiPreference, getUiPreference, setUiPreference, makeUiTranslator },
    };
  },
});

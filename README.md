# Audio JOC converter · 音频 JOC 转换器

**选择说明语言 / Choose documentation language:** [简体中文](#简体中文说明) · [English](#english-readme)

---

## 简体中文说明

用于 DeepSeek Harness（DSH）的跨平台音频插件（Windows x64、macOS Apple Silicon / Intel）：**把立体声音乐源转换为 5.1 声道 E‑AC‑3 + Atmos 兼容对象音频**，自动选择当前系统的依赖，支持文件或整个文件夹批量处理、并发转换、原曲标签迁移、生成选项调节、覆盖控制和多种播放方式。

- 点击 DSH 侧栏底部的 **JOC** 打开插件。
- **立体声 → 5.1 声道 E‑AC‑3 + Atmos**：输入的立体声（2 声道）音乐先进行空间分解，再生成 48 kHz、6 声道的 5.1 E‑AC‑3 核心，并写入 Atmos 兼容的 Dolby Digital Plus JOC 动态对象元数据（12 个动态音频对象＋1 个 LFE 底床）。最终封装为便于 Windows 资源管理器显示标签的 M4A（推荐）、MKA 或原始 EC3。
- **界面语言**默认跟随系统显示语言：中文系统显示简体中文，英文系统显示英文，其他系统语言（如日语、法语、德语等）回退为英文。插件右上角的「界面语言」可由用户手动改为 **简体中文** 或 **English**，也可选回「跟随系统」；手动选择只影响本插件，并保存在本机，重新加载或重新打开后仍然生效。界面文案、输入校验提示和转换错误反馈都会使用所选语言，插件区域同时设置对应的 `lang` 标记供读屏正确发音。
- **添加音乐文件**：在 Windows 或 macOS 原生文件选择器中多选音乐。也可点击旁边的 **选择文件夹**，递归扫描所选目录及全部子目录，自动加入所有支持的音频（扩展名不区分大小写），去重并按自然顺序排列；文本、图片和不支持的文件会忽略。没有单次文件数上限。
- **输出位置**：留空时每个输出保存到对应源文件旁，也可选择统一输出文件夹。
- **生成选项** 位于「生成格式」上方，完整列出每个可调编码选项的当前值、默认值以及可选值或范围，包括核心码率、母带增益、下混声像规律、JOC 回退策略、JOC 率失真权重 λ、EMDF 元数据预算、环绕 +90° 相位偏移和覆盖同名文件。初始为默认值，可一键恢复默认值，自定义设置随任务保存。

| 生成格式 | 用途与说明 |
| --- | --- |
| **M4A（推荐）** | 带音频品牌标识的 MP4 容器，内部仍是同一条 E‑AC‑3 JOC 码流。Windows 资源管理器可直接显示标题、`#`（音轨号）、参与创作的艺术家、专辑艺术家、唱片集、作曲家、流派、年份、碟号及封面。 |
| **MKA（Matroska）** | 适合需要 Matroska 兼容的场景。标签与封面已写入文件，但 Windows 内置资源管理器不会显示 MKA 的 `#`、参与创作的艺术家和唱片集；要在资源管理器直接查看这些列，请选 M4A。 |
| **EC3（原始码流）** | 仅原始 E‑AC‑3 JOC 码流，不嵌入标签或封面。 |

- **并发转换**：最大同时转换数取本机可用逻辑处理器数量；选中文件较少时全部同时开始，超过上限时其余文件排队并自动补位。
- **覆盖同名文件** 默认开启：仅在新文件完整编码并校验成功后，才原子替换旧同名输出；失败或取消不会破坏旧文件。关闭后保留旧文件并自动使用 `名称 (1).m4a`、`名称 (2).m4a` 等编号。任何被选中的源文件都受保护，绝不会被当作覆盖目标。
- 每个成功结果都会显示 **生成文件大小**，并提供：
  - **播放（立体声试听）**：浏览器内试听，由 5.1 核心下混为立体声 MP3；这只是快速试听，不是 Atmos 对象还原。
  - **默认播放器播放**：调用系统默认播放器打开实际输出。
  - **打开所在目录**：在资源管理器中定位并选中生成文件。
- 最终音频采样率固定为 48 kHz；输出为有损 E‑AC‑3 JOC，不提供 16/24/32-bit 之类的 PCM 采样位数（位深）选项。内部 24-bit 对象母版只是临时中间文件。
- 这是**研究级的对象化 Atmos 兼容码流，不是 Dolby 官方认证成品**。支持 E‑AC‑3 JOC 对象还原的播放器或工具才能还原高度与对象层，普通播放器通常只解码 5.1 核心。

### Windows / macOS 运行时与 macOS 说明

v1.8.0 支持 **Windows x64** 与 **macOS Apple Silicon（arm64）/ Intel（x64）**，Host 自动检查当前 `process.platform` 和 CPU 架构，不需要用户手动选择依赖：

- **Windows**：继续使用插件包内现有的 `bin/dolby-atmos-encoder.exe` 与 `vendor/pydeps`，使用系统 Python（含 NumPy）以及 PATH 中的 FFmpeg/FFprobe；现有 Windows 功能不变。
- **macOS**：首次转换时自动从本仓库 GitHub Releases 下载与当前架构匹配的运行时到 `~/Library/Caches/audio-joc-converter/runtimes/v1.8.0/darwin-arm64` 或 `darwin-x64`。归档包含为对应架构构建的 JOC 编码器、可重定位 CPython 3.12.16、NumPy 2.5.5 与 SciPy 1.18.1；无需系统安装 Python 或 pip 包。下载必须通过 SHA-256 和字节数校验后才会解压安装，失败会给出中文或英文错误并可在下次重试；已验证的缓存可离线复用，不写入插件目录。
- **macOS 的 FFmpeg 依赖**：仍需单独安装 FFmpeg/FFprobe（其中须含原生 `eac3` 编码器及试听用的 `libmp3lame`）。推荐在 Mac 终端运行 `brew install ffmpeg`。插件会自动检查 `/opt/homebrew/bin`、`/usr/local/bin`、`/opt/local/bin`、`/usr/bin` 及 `PATH`，因此从 Finder 启动 DSH 不要求手动配置 Homebrew PATH。
- **macOS 原生操作**：文件多选使用系统自带 `osascript` 文件面板；输出目录选择沿用 DSH；浏览器试听、系统默认播放器（原始 EC3 先无损封装为临时 MKA）、在 Finder 中定位输出均已适配；取消转换会终止该任务的 Python/FFmpeg/编码器进程组。原生文件面板的提示文字跟随中文或英文界面语言。

如果在 macOS 安装时遇到 `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`，且被列为 `dsh-better-sidebar`、`dsh-neartoken`、`dsh-rewind-plugin`、`ws`、`yaml` 等名称：这些不是本仓库的依赖或锁文件条目。本仓库没有 `pnpm-lock.yaml`、没有 npm 依赖，包名是 `@local/audio-joc-converter`。该检查针对的是 **DSH profile 已有的锁文件**，在新增 Git 插件触发 pnpm 的供应链复查时出现。请先退出 DSH，备份 profile 的 `package.json`、`pnpm-workspace.yaml` 与 `pnpm-lock.yaml`（macOS 默认通常在 `~/.dsh/profiles/desktop`），然后在该 profile 目录运行错误提示建议的 `pnpm clean --lockfile` 和 `pnpm install`，用当前策略重新解析依赖；不要直接关闭 `minimumReleaseAge` 或设置 `trustLockfile: true` 绕过检查。若重建后仍失败，请保留锁文件备份和完整日志进一步排查，不要绕过供应链策略。

### 开源许可（MIT）

本项目原创的插件源代码、界面与文档使用 **MIT License** 开源，版权声明为 `Copyright (c) 2026 sunshinekj88`。完整许可文本见 [LICENSE](LICENSE)。

MIT 许可允许使用、复制、修改、合并、发布、分发、再许可和销售本项目原创代码，但须保留版权声明与许可声明；软件按“现状”提供，不附带明示或暗示的担保。

**第三方组件不在 MIT 授权范围内**：Windows 随包附带及 macOS 运行时归档中的 `dolby-atmos-encoder` 仍受其上游非商业、相同方式共享等条款约束；NumPy/SciPy 遵循 BSD 条款，CPython 遵循 PSF 许可，外部 FFmpeg 遵循其构建许可证。再分发插件或运行时归档时须同时遵守这些条款，尤其不得将研究编码器视为 MIT 组件或直接用于商业再分发。详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)、`vendor/licenses/` 及运行时归档内的许可证文件。

**详细中文说明：** [docs/DETAIL.md](docs/DETAIL.md)

**English documentation:** [README English](#english-readme) · [Detailed English guide](docs/DETAIL.en.md)

---

## English README

A cross-platform DeepSeek Harness (DSH) audio plugin for Windows x64 and macOS Apple Silicon/Intel that **converts stereo music sources into 5.1-channel E‑AC‑3 + Atmos-compatible object audio**. It selects the current system's dependencies automatically and supports batch processing for files or entire folders, concurrent conversion, source metadata transfer, adjustable generation options, overwrite control and multiple playback actions.

- Open it from the **JOC** action at the foot of the DSH sidebar.
- **Stereo → 5.1-channel E‑AC‑3 + Atmos**: stereo (2-channel) music is spatially decomposed into a 48 kHz, six-channel 5.1 E‑AC‑3 core with Atmos-compatible Dolby Digital Plus JOC object metadata (12 dynamic audio objects plus one LFE bed). Results are wrapped as metadata-rich M4A for Windows Explorer (recommended), MKA, or raw EC3.
- **Interface language** follows the system display language by default: Chinese systems show Simplified Chinese, English systems show English, and other system languages (for example Japanese, French or German) fall back to English. The **Interface language** selector at the top right lets you manually choose **简体中文** or **English**, or return to **System default**. A manual choice affects only this plugin, is saved on this device, and survives reloading or reopening. Interface copy, input-validation feedback and conversion errors all use the selected language, and the plugin regions carry the matching `lang` attribute for assistive pronunciation.
- **Add music files**: multi-select music in the native Windows or macOS file picker. Or click **Choose folder** beside it to recursively scan the selected folder and all subfolders, automatically add every supported audio file (case-insensitive extensions), remove duplicates and sort naturally. Text, images and unsupported files are ignored. There is no batch file-count limit.
- **Output location**: leave empty to save each result beside its source, or choose a shared output folder.
- **Generation options** sits above **Output format** and lists every tunable encoder setting with its current value, default and allowed choices or range: core bitrate, master gain, downmix panning law, JOC fallback strategy, JOC rate–distortion λ, EMDF metadata budget, surround +90° phase shift and overwrite behavior. Values start at their defaults, can be restored with one click, and travel with the job.

| Output format | Purpose and behavior |
| --- | --- |
| **M4A (recommended)** | Audio-branded MP4 containing the same E‑AC‑3 JOC stream. Windows Explorer natively shows the title, `#` track number, contributing artists, album artist, album, composer, genre, year, disc and cover art. |
| **MKA (Matroska)** | For Matroska compatibility. Tags and cover are embedded, but Windows' built-in Explorer does not show MKA `#`, contributing-artist or album columns. Choose M4A to see those columns in Explorer. |
| **EC3 (raw bitstream)** | Raw E‑AC‑3 JOC elementary stream only; no embedded tags or cover. |

- **Concurrent conversion**: the active limit is the number of available logical processors. If fewer files are selected, all start together; additional files queue and backfill automatically as workers finish.
- **Overwrite existing same-name files** is on by default: an old output is atomically replaced only after full encoding and verification. Failure or cancellation before commit leaves it intact. Turn it off to keep old files and automatically assign `Name (1).m4a`, `Name (2).m4a`, and so on. Selected source files are always protected and can never be overwritten as targets.
- Every successful result reports the **generated file size** and offers:
  - **Play (stereo preview)**: browser audition decoded from the 5.1 core to a stereo MP3. This is a quick preview, not object rendering.
  - **Default player**: opens the actual output in the system-associated player.
  - **Open folder**: reveals and selects the generated file in the system file manager.
- The final sample rate is fixed at 48 kHz. Output is lossy E‑AC‑3 JOC, so there is no selectable 16/24/32-bit PCM sample bit depth; the internal 24-bit object master is only a temporary intermediate.
- This is a **research-grade object-coded Atmos-compatible bitstream, not a Dolby-certified product**. Reproduction of heights and objects requires a player or tool that understands E‑AC‑3 JOC; ordinary players usually decode only the 5.1 core.

### Windows / macOS runtimes and macOS notes

v1.8.0 supports **Windows x64** and **macOS on Apple Silicon (arm64) and Intel (x64)**. The Host checks `process.platform` and the CPU architecture automatically, so users never choose dependencies by hand:

- **Windows** keeps using the plugin's existing `bin/dolby-atmos-encoder.exe` and `vendor/pydeps`, system Python with NumPy, and FFmpeg/FFprobe from PATH. Existing Windows behavior is unchanged.
- **macOS** downloads the runtime matching the current architecture from this repository's GitHub Releases on the first conversion, into `~/Library/Caches/audio-joc-converter/runtimes/v1.8.0/darwin-arm64` or `darwin-x64`. The archive contains a JOC encoder built natively for that architecture, relocatable CPython 3.12.16, NumPy 2.5.5 and SciPy 1.18.1. No system Python installation or pip packages are needed. A download is installed only after its SHA-256 digest and byte count match; failures produce a localized error and can be retried. The verified cache is reused offline and never written into the plugin directory.
- **FFmpeg on macOS** is still a separately installed prerequisite (with the native `eac3` encoder and `libmp3lame` for preview). Run `brew install ffmpeg` in Terminal. The plugin checks `/opt/homebrew/bin`, `/usr/local/bin`, `/opt/local/bin`, `/usr/bin` and `PATH` automatically, so starting DSH from Finder does not require manually configuring Homebrew's PATH.
- **Native macOS operations**: multi-select uses the system `osascript` file panel; output-folder selection continues to use DSH; browser preview, the default player (raw EC3 is first losslessly wrapped as a temporary MKA), and Reveal in Finder are adapted. Cancellation terminates the job's Python/FFmpeg/encoder process group. The native file panel follows the English or Chinese interface language.

If installing on macOS reports `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` for `dsh-better-sidebar`, `dsh-neartoken`, `dsh-rewind-plugin`, `ws`, or `yaml`, those are not dependencies or lockfile entries from this repository. This repository has no `pnpm-lock.yaml`, declares no npm dependencies, and its package name is `@local/audio-joc-converter`. The check is against an **existing DSH profile lockfile** when adding a Git plugin triggers pnpm's supply-chain revalidation. Quit DSH, back up the profile's `package.json`, `pnpm-workspace.yaml`, and `pnpm-lock.yaml` (on macOS normally under `~/.dsh/profiles/desktop`), then in that profile directory run `pnpm clean --lockfile` followed by `pnpm install` as the error recommends, so dependencies are resolved afresh under the active policies. Do not simply disable `minimumReleaseAge` or set `trustLockfile: true` to bypass verification. If rebuilding still fails, preserve the lockfile backup and full log for further diagnosis rather than bypassing the policy.

### License (MIT)

The plugin source code, interface and documentation originally authored for this project are released under the **MIT License**, with the copyright notice `Copyright (c) 2026 sunshinekj88`. The complete license text is in [LICENSE](LICENSE).

The MIT License permits use, copying, modification, merger, publication, distribution, sublicensing and sale of this project's original code, provided the copyright and permission notices are retained. The software is provided “as is”, without express or implied warranty.

**Third-party components are not relicensed under MIT.** The `dolby-atmos-encoder` shipped in the Windows bundle and in the macOS runtime archives remains subject to its upstream non-commercial, share-alike and other terms; NumPy and SciPy remain BSD-licensed, CPython uses the PSF license, and external FFmpeg follows its build's license. Redistributing the plugin or a runtime archive requires compliance with those terms as well. In particular, do not treat the research encoder as an MIT component or use that component for commercial redistribution. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), `vendor/licenses/`, and the license files inside each runtime archive.

**Detailed English guide:** [docs/DETAIL.en.md](docs/DETAIL.en.md)

**中文说明：** [README 中文](#简体中文说明) · [详细中文说明](docs/DETAIL.md)

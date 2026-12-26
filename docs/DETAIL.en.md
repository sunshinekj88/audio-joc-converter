# Audio JOC converter — detailed guide

**Documentation language:** [简体中文](DETAIL.md) · English · [README](../README.md#english-readme)

Click **JOC** at the bottom of the DSH sidebar to open the batch conversion panel. This plugin **converts stereo (2-channel) music into 5.1-channel E‑AC‑3 + Atmos-compatible object audio**: the result is a 48 kHz, six-channel E‑AC‑3 core with Atmos-compatible JOC dynamic-object metadata.

## Cross-platform runtimes and dependency selection

In v1.8.0 the Host checks `process.platform` and `process.arch` when creating a conversion job and selects the current system's dependencies automatically. No user configuration is required:

| OS / architecture | JOC encoder | Python, NumPy and SciPy | FFmpeg / FFprobe |
| --- | --- | --- | --- |
| Windows x64 | bundled `bin/dolby-atmos-encoder.exe` | system `python` with bundled `vendor/pydeps` | `ffmpeg` / `ffprobe` from PATH |
| macOS Apple Silicon arm64 | matching native Mach-O downloaded to the user cache | CPython 3.12.16 + NumPy 2.5.5 + SciPy 1.18.1 in the runtime archive | installed Homebrew/MacPorts/system binaries discovered automatically |
| macOS Intel x64 | matching native Mach-O downloaded to the user cache | the same components from the x86_64 archive | same as above |

The first macOS conversion downloads `audio-joc-darwin-arm64-v1.8.0.tar.gz` or `audio-joc-darwin-x64-v1.8.0.tar.gz` from this repository's GitHub Releases tag `runtime-v1.8.0`. It is installed under `~/Library/Caches/audio-joc-converter/runtimes/v1.8.0/darwin-<arch>/`. The download must match both the SHA-256 digest and byte count pinned in `runtime.js`; only then is the archive extracted with the system `/usr/bin/tar`. The installation checks for the Python interpreter, encoder, and NumPy/SciPy files before atomically moving it into the cache with a version marker. A download that fails verification is not installed or executed. Failed downloads can be retried on the next conversion; a verified cache works offline. The first download needs access to `github.com` and GitHub's release asset hosts.

FFmpeg remains a separately installed prerequisite on macOS (with the native `eac3` encoder and `libmp3lame` for preview): `brew install ffmpeg`. The plugin checks `/opt/homebrew/bin`, `/usr/local/bin`, `/opt/local/bin`, `/usr/bin`, and `PATH`, so it does not depend on the minimal PATH provided when an app starts from Finder. Missing FFmpeg/FFprobe is reported before conversion in the selected interface language. On macOS, adding music opens the native multi-select `osascript` panel; cancelling returns an empty selection. Reveal uses `open -R`, the default player uses `open`, and raw EC3 is first losslessly wrapped as a temporary MKA. Conversion/preview subprocesses are managed in process groups, so cancelling terminates Python, FFmpeg, and the encoder. Other operating systems receive an explicit unsupported-platform message when planning a job.

## Interface language

The plugin interface language **defaults from the system display language**, rather than blindly following a later DSH-wide language preference:

- A primary system language of Chinese (`zh`, `zh-CN`, `zh-TW`, `zh-HK`, and so on) shows Simplified Chinese.
- A primary system language of English (`en`, `en-US`, `en-GB`, and so on) shows English.
- Every other system language (for example Japanese, French or German) falls back to English; missing language information also uses English.

The **Interface language** selector at the top right offers **System default**, **简体中文**, and **English**. It shows “System default (what the system resolves to)”; that parenthetical always reflects actual system-language detection, even while the other parts of the UI are manually set to another language. A manual choice affects only this plugin and does not change the DSH shell language. It is stored in this renderer's `localStorage` under `audio-joc-converter.ui-language` as `zh` or `en`, so it survives reopening the panel or reloading DSH. Choosing **System default** clears the manual override and returns to automatic system detection. This selection also controls plugin-requested localized content such as the native file picker title, input-validation errors and conversion-backend errors. Switching language clears already-visible transient notices from the previous language. The plugin panel and sidebar action set `lang="zh-CN"` or `lang="en"` without changing the DSH shell's global locale.

## How to use

1. Add input in either of two ways:
   - Click **Add music files** to select files in the native Windows or macOS picker. Common FFmpeg-decodable formats are supported, including MP3, FLAC, WAV, M4A, AAC, OGG, OPUS, WMA, APE and AIFF.
   - Click **Choose folder** beside it and choose a folder. The plugin recursively scans that folder and every subfolder, adds all supported audio files, sorts them naturally by path and skips paths already in the list. Supported extensions are matched case-insensitively. Unsupported text/image files are ignored and symbolic-link folders are skipped to avoid cycles. The status line reports how many files were added and how many were already listed. An empty folder reports that no supported audio was found without clearing the existing list. If a subfolder cannot be read, the status includes a warning with the unreadable count instead of claiming a complete scan. File picker, folder scan and output-folder picker lock the Convert action so a job cannot start from a stale list. There is no file-count limit and no hidden 1 MB request-body cap.
2. **Output location:** leave empty to save each output beside its source. You can also click **Choose folder** or enter an absolute path to send all outputs to one directory.
3. **Generation options** sits above **Output format**. It exposes every safely adjustable encoder setting. Each control shows its current value, the original default and the allowed choices, range and step. The header reads **Defaults in use** initially; after changes it shows **N changed** and offers **Restore defaults**. Options lock during a job, are saved with the job and are restored with it. Complete list:

| Option | Default | Allowed values or range | Effect |
| --- | --- | --- | --- |
| Core bitrate | `768 kbps` | `640` / `768` / `896 kbps` | 5.1 E‑AC‑3 core bitrate. These three presets were verified to complete JOC injection; other tested rates fail with the bundled encoder and are not offered. |
| Master gain | `-7.5 dB` | `-12.0` to `0.0 dB`, step `0.5 dB` | Overall gain/headroom before the 13-channel object master is written. |
| Downmix panning law | `hard71` | `hard71` / `hard51` / `vbap` | Passed to both downmix and Atmos JOC analysis so both stages use the same law. |
| JOC fallback strategy | `knapsack` | `knapsack` / `greedy` | Per-object fine/coarse fallback selection strategy. |
| JOC rate–distortion λ | `0.001` | `0` to `0.1`, step `0.0001` | Huffman-aware rate–distortion matrix refinement weight; `0` disables the refinement. |
| EMDF metadata budget | `511 B` | Integer from `64` to `511` bytes | JOC/EMDF skip-field budget; `511` is the format's hard limit. |
| Surround +90° phase shift | Off | Off / On | Applied consistently to both downmix and JOC analysis. |
| Overwrite same-name files | On | On / Off | When on, a successful result atomically replaces the same-name output. Turn off to keep old files and auto-number outputs. |

   Default output and a custom combination (`896 kbps`, `-12 dB`, `hard51`, `greedy`, λ=`0`, EMDF=`64 B`, phase shift on) both passed FFprobe as `Dolby Digital Plus + Dolby Atmos`, 6-channel/48 kHz streams. The default test sample measured about `860 kbps` overall versus about `951 kbps` for the custom combination, confirming that the controls actually change encoding.
4. Choose the output format under **Output format**:
   - **M4A (recommended for Explorer-visible metadata):** an audio-branded `.m4a` produced by FFmpeg's MP4 muxer. It carries the same E‑AC‑3 JOC object audio, standard source tags and embedded cover art. Windows Explorer's native property system shows title, `#` (track number), contributing artists, album artist, album, composer, genre, year, disc, comments and related fields. The cover is stored as embedded M4A artwork. Tagged MP3 and FLAC inputs were verified through Windows Shell properties such as `System.Music.TrackNumber`, `System.Music.Artist` and `System.Music.AlbumTitle`.
   - **MKA (Matroska):** stores title, track, artists, album artist, album, composer, genre, date, disc, comments and cover inside `.mka`. However, Windows' built-in Explorer property handler exposes only part of that data on this machine (title, composer, genre and publisher were visible; `#`, contributing artists and album were not). Keep MKA for player/Matroska compatibility. Choose M4A when you need those columns directly in Explorer. Third-party property handlers such as Icaros may change what is shown, but this plugin neither installs nor depends on them.
   - **EC3 (raw bitstream):** raw `.ec3` only. It cannot carry general tags or cover art in the file, and the UI warns about this before conversion.
5. **Overwrite same-name files** is one of the generation options and is on by default. A same-name target is replaced atomically only after that individual file has been fully encoded and verified. Failure or cancellation before commit leaves the original untouched. Once an atomic replace completes and the committed result marker is returned, the item is recorded as completed even if a cancel request arrives at almost the same moment. When off, existing files are preserved and outputs receive numbered names such as `Name (1).m4a`, `Name (2).m4a`, `Name (1).mka` or `Name (1).ec3`. The other format is never generated as a side effect.
6. Click **Convert selected files**. A worker pool runs up to the number of available logical CPUs (12 on this machine). If selected files are under the cap they all start together; with more files, the first batch runs at the cap and each freed worker immediately takes the next queued file. The result card shows the job's concurrency cap, active worker count, independent per-file progress, per-item success/failure and final saved path. Every successful item also reports **generated file size**, derived from the bytes actually written to disk. Concurrency raises CPU and memory use; speed depends on cores, RAM and storage. Cancelling stops every active encoding subprocess.
7. **Selected inputs are always protected.** Output planning treats every input path in the current selection as non-overwriteable. Even with overwrite on, converting an MKA to MKA will not target itself; selecting same-stem `Song.mp3` and `Song.mka` in one directory and producing MKA gives both items numbered outputs instead of replacing one input while another worker reads it. When several selected inputs map to the same base output name in one directory, the first uses the base name according to overwrite settings (unless it conflicts with an input path), and the rest receive non-conflicting numbered names.
8. Every successful item offers three actions: **Play (stereo preview)**, **Default player**, and **Open folder**. Switching to or leaving the browser preview stops the previous audition. External playback is managed independently by the system player.

## What each output contains

- Stereo to 5.1-channel E‑AC‑3 + Atmos: stereo input is spatially decomposed into front centre, left/right main stage, surround, upper sides and overhead height layers, encoded as a **48 kHz, six-channel (5.1) E‑AC‑3 core**, then given Atmos-compatible **E‑AC‑3 JOC dynamic-object metadata** (12 dynamic audio objects plus one LFE bed). All three containers carry the same stream; default core bitrate is 768 kbps, selectable as 640/768/896 kbps in Generation options.
- Containers: M4A is an audio-branded MP4 with standard tags, embedded cover and a default audio track. MKA is Matroska with embedded tags, cover and a default audio track (but Windows' built-in Explorer exposes only a subset of fields). EC3 is the raw elementary stream with no container, tags or cover.
- Spatial layout: lead melody/vocal anchored to front centre; left/right front main stage; rear ambience; upper sides; top-front left/right; top-rear left/right; a high-harmonic halo above centre.
- Source files are never modified. Individual tracks over 10 minutes are not accepted. A single job may contain any number of files. The active concurrency limit is the machine's available logical processor count; extra files wait in the queue. Concurrency increases CPU and memory use; real speed depends on cores, RAM and disk.
- Outputs are checked with FFprobe for `Dolby Digital Plus + Dolby Atmos`, 48 kHz, six channels and a full-stream EAC3 decode.
- Sample rate is fixed at 48 kHz. Final audio is lossy E‑AC‑3 JOC, so there is no selectable PCM sample bit depth (16/24/32-bit). Internal processing uses floating-point PCM; the temporary object master is written as 24-bit PCM, but that intermediate precision is fixed and does not change the final bitstream's decoded precision.

## Playback and certification (important)

**Play (stereo preview)** uses the browser's audio player. On demand, the plugin backend decodes the M4A/MKA/EC3 to a temporary 192 kbps, 48 kHz stereo MP3 for audition; the first click may take a second or two to prepare. It is a downmix of the 5.1 core intended for a quick check, not object rendering or original Dolby Atmos output, and never modifies the output file. Preview data stays only in plugin memory (up to eight tracks are cached); disk temporary files are deleted immediately after generation, and memory cache is released when the plugin unloads/reloads. Leaving the plugin page or starting another conversion stops the current audition.

**Default player** launches the actual output through the operating system's file association, without a browser or substitute preview. It first stops any active browser audition. M4A and MKA go directly to the system default player with tags and cover; M4A is recommended so both player metadata and Explorer columns work. Raw `.ec3` often has no usable file association on Windows, so for an EC3 result the plugin losslessly wraps the same encoded packets in a temporary MKA before calling the system default player. That wrapper lives under `dsh-audio-joc-system-*` and is cleaned on the next default-player call or plugin reload. If Windows has no player associated with `.m4a` or `.mka`, set one under Default apps. Whether an external player restores object audio depends on the player itself; ordinary players usually decode only the 5.1 core.

This is a **research-grade object-coded Atmos-compatible bitstream, not a Dolby-certified product**. Ordinary playback paths such as FFmpeg/VLC usually decode only the 5.1 core. Software that understands E‑AC‑3 JOC object reconstruction (for example Cavern/Salsa) or research tools may recover objects and height layers. Certified Atmos hardware may fall back to plain 5.1/Dolby Surround because the stream lacks proprietary Dolby certification. The plugin does not and cannot forge Dolby certification.

## Runtime dependencies and troubleshooting

- `ffmpeg` and `ffprobe` must be installed and available on the DSH process PATH, with native `eac3` encoder support (development/test environment: FFmpeg 8.1.1 full build).
- `python` must be available with NumPy. The plugin bundles the SciPy runtime files it needs.
- If a file or directory picker cannot open, make sure the DSH desktop window is running in the local interactive desktop session.
- Working files are created under the system temp directory in `dsh-audio-joc-*`, `dsh-audio-joc-preview-*` and `dsh-audio-joc-system-*`. Conversion/browser-preview files are cleaned immediately after completion, failure or cancellation. The EC3 wrapper for the default player is cleaned on the next call or plugin reload. No temporary files are written into source folders.

## Source and build

Host side in `index.js`: registers authenticated same-origin HTTP routes, drives the native Windows multi-select dialog, recursively scans source folders and filters supported extensions, manages the concurrent conversion pool sized by available logical processors, progress, multi-process cancellation, atomic overwrite or automatic numbered output, and on-demand MP3 previews with HTTP Range support. It also launches the system default player and reveals outputs in the system file manager. Client side in `client.js` registers the `main` panel (key `audio-joc`) and sidebar action, uses DSH theme variables and localization, and needs no external CDN or frontend build. `backend/convert.py` performs spatial decomposition and encoding, plus standard tag and cover packing into audio-branded MP4 for M4A or Matroska for MKA. `bin/dolby-atmos-encoder.exe` is the bundled open-source research encoder. See `THIRD_PARTY_NOTICES.md` for details.

## License

The plugin source code, interface and documentation originally authored for this project are released under the **MIT License**, `Copyright (c) 2026 sunshinekj88`; see [LICENSE](../LICENSE) for the complete text. Third-party components are not MIT-licensed and remain under their respective upstream terms. In particular, the bundled research encoder carries non-commercial and share-alike terms that also apply when redistributing the complete plugin bundle; see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

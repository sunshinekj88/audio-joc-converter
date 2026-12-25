# Audio JOC converter

DSH Web GUI plugin for batch-converting music files into object-coded E‑AC‑3 JOC audio.

- Open it from the **JOC** action at the foot of the sidebar.
- Select one or many music files, or click **Choose folder** beside **Add music files** to scan the selected folder and all its subfolders and add every supported audio file automatically. Duplicate paths are skipped. There is no batch file-count limit.
- Leave the output field empty to write beside every source, or pick a different output folder.
- A dedicated **Generation options** area sits above the format cards. It lists every tunable encoder setting with its starting default, current control value and allowed choices or range. It includes core bitrate, master gain, downmix panning law, JOC fallback strategy, JOC rate–distortion λ, EMDF metadata budget, surround +90° phase shift and overwrite behavior. **Restore defaults** resets them; custom values travel with the job and return when the panel is reopened.
- Choose **M4A (recommended)** to wrap the 48 kHz E‑AC‑3 JOC stream (12 dynamic objects + one LFE bed) in an audio-branded MP4 container that Windows Explorer reads natively: title, `#`, contributing artists, album artist, album, composer, genre, year, disc and cover art are visible in its music columns. **MKA** remains available for Matroska compatibility, but Windows' built-in Explorer does not surface its `#`, contributing-artist or album tags. **EC3** is the raw elementary stream without embedded metadata.
- Conversions run concurrently: up to the machine's available logical processors (12 on the development machine), or all selected files at once when fewer are selected. The queue refills automatically as files finish.
- **Overwrite files with the same name** is checked by default. An existing output is replaced only after the new file has been fully encoded and verified; a failure or a cancellation before commit leaves it untouched. Selected source files are always protected, even if an output name would coincide with one. Uncheck it to keep existing files and assign automatic numbered names instead.
- Every completed result has **Play (stereo preview)** for an in-browser audition, **Default player** to open the actual output in the system-associated player, and **Open folder** to reveal the generated file.
- Each successful result also reports the generated output's file size.

See [docs/DETAIL.md](docs/DETAIL.md) for usage, technical details, and the important certification/playback limitations.

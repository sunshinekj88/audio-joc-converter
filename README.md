# Audio JOC converter

DSH Web GUI plugin for batch-converting music files into object-coded E‑AC‑3 JOC audio.

- Open it from the **JOC** action at the foot of the sidebar.
- Select one or many music files, leave the output field empty to write beside every source, or pick a different folder.
- Choose **MKA (recommended)** to wrap the 48 kHz E‑AC‑3 JOC stream (12 dynamic objects + one LFE bed) in Matroska with the source title, track number, artists, album, other tags and cover art; or choose **EC3** for the raw elementary stream only. Raw EC3 cannot embed those tags, and the UI says so before conversion.
- Conversions run concurrently: up to the machine's available logical processors (12 on the development machine), or all selected files at once when fewer are selected. The queue refills automatically as files finish.
- **Overwrite files with the same name** is checked by default. An existing output is replaced only after the new file has been fully encoded and verified; a failure or a cancellation before commit leaves it untouched. Selected source files are always protected, even if an output name would coincide with one. Uncheck it to keep existing files and assign automatic numbered names instead.
- Every completed result has **Play (stereo preview)** for an in-browser audition, **Default player** to open the actual output in the system-associated player, and **Open folder** to reveal the generated file.

See [docs/DETAIL.md](docs/DETAIL.md) for usage, technical details, and the important certification/playback limitations.

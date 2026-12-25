# Audio JOC converter

DSH Web GUI plugin for batch-converting music files into object-coded E‑AC‑3 JOC audio.

- Open it from the **JOC** action at the foot of the sidebar.
- Select one or many music files, leave the output field empty to write beside every source, or pick a different folder.
- Choose **MKA (recommended)** to wrap the 48 kHz E‑AC‑3 JOC stream (12 dynamic objects + one LFE bed) in Matroska with the source title, track number, artists, album, other tags and cover art; or choose **EC3** for the raw elementary stream only. Raw EC3 cannot embed those tags, and the UI says so before conversion.
- Every completed result has **Play (stereo preview)** for an in-browser audition, **Default player** to open the actual output in the system-associated player, and **Open folder** to reveal the generated file.

See [docs/DETAIL.md](docs/DETAIL.md) for usage, technical details, and the important certification/playback limitations.

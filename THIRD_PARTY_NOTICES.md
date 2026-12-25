# Third-party components

This local, non-commercial plugin bundles the following components.

## dolby-atmos-encoder (research implementation)

The bundled `bin/dolby-atmos-encoder.exe` was compiled from the open-source research project [yuygfgg/dolby-atmos-encoder](https://github.com/yuygfgg/dolby-atmos-encoder), a fork/continuation of [raress96/dolby-atmos-encoder](https://github.com/raress96/dolby-atmos-encoder). It writes Dolby Atmos Master → E‑AC‑3 JOC metadata for interoperability research. It is not affiliated with or endorsed by Dolby Laboratories and cannot produce Dolby-certified hardware authentication.

The upstream implementation includes code adapted from [VoidXH/Cavern](https://github.com/VoidXH/Cavern), whose licence is non-commercial and share-alike. The encoder repository is distributed under those terms; see `vendor/licenses/dolby-atmos-encoder-LICENSE.txt`. Do not sell or commercially redistribute this bundled encoder.

“Dolby”, “Dolby Atmos”, “Dolby Digital Plus” and “Dolby TrueHD” are trademarks of Dolby Laboratories.

## SciPy

`vendor/pydeps` contains unmodified SciPy 1.18.1 runtime files (BSD-3-Clause) used for zero-phase filtering in the backend. See `vendor/licenses/scipy-LICENSE.txt`.

## FFmpeg

The plugin invokes the separately installed FFmpeg/FFprobe executables for decoding, E‑AC‑3 core encoding and verification. FFmpeg is not bundled. Its licence depends on the installed build (the local build is GPL-enabled).

## NumPy / Python

The backend uses the locally installed Python and NumPy runtime. They are not bundled.

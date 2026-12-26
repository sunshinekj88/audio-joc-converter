# Third-party components

## Project licence and third-party scope

The original plugin source code, interface and documentation authored for this project are released under the MIT License; see `LICENSE`. Copyright (c) 2026 sunshinekj88.

The MIT License does **not** replace, override or relicense the third-party components listed below. This includes the runtime archives published in GitHub Releases and downloaded automatically on macOS. Each bundled, downloaded or external component remains under its own upstream licence. In particular, the research encoder is non-commercial and share-alike, so redistribution of the complete bundle or a runtime archive must also comply with that component's terms. Do not describe the encoder as MIT-licensed or use it commercially without first reviewing the applicable third-party terms.

This plugin bundles the following third-party components.

## dolby-atmos-encoder (research implementation)

The Windows `bin/dolby-atmos-encoder.exe` and the macOS `encoder/dolby-atmos-encoder` in the `runtime-v1.8.0` GitHub Release were compiled natively from the open-source research project [yuygfgg/dolby-atmos-encoder](https://github.com/yuygfgg/dolby-atmos-encoder), pinned to commit `5ba4f291b775179e169d929c48aafa05071db774`, a fork/continuation of [raress96/dolby-atmos-encoder](https://github.com/raress96/dolby-atmos-encoder). It writes Dolby Atmos Master → E‑AC‑3 JOC metadata for interoperability research. It is not affiliated with or endorsed by Dolby Laboratories and cannot produce Dolby-certified hardware authentication.

The upstream implementation includes code adapted from [VoidXH/Cavern](https://github.com/VoidXH/Cavern), whose licence is non-commercial and share-alike. The encoder repository is distributed under those terms; see `vendor/licenses/dolby-atmos-encoder-LICENSE.txt`. Do not sell or commercially redistribute this bundled encoder.

“Dolby”, “Dolby Atmos”, “Dolby Digital Plus” and “Dolby TrueHD” are trademarks of Dolby Laboratories.

## SciPy

`vendor/pydeps` contains unmodified SciPy 1.18.1 runtime files (BSD-3-Clause) used for zero-phase filtering in the Windows backend. See `vendor/licenses/scipy-LICENSE.txt`.

The macOS runtime archives published with `runtime-v1.8.0` contain unmodified prebuilt NumPy 2.5.5 and SciPy 1.18.1 wheels installed from PyPI (both BSD-3-Clause), together with the relocatable CPython 3.12.16 distribution from [astral-sh/python-build-standalone](https://github.com/astral-sh/python-build-standalone) (Python Software Foundation License and bundled third-party notices). Their package metadata and licence files are retained in the archive. These archives are downloaded on first macOS conversion rather than stored in this Git repository.

## FFmpeg

The plugin invokes separately installed FFmpeg/FFprobe executables on Windows and macOS for decoding, E‑AC‑3 core encoding, verification and preview. FFmpeg is not bundled or downloaded by the plugin. Its licence depends on the installed build (for example the Homebrew build on macOS; the Windows test build was GPL-enabled).

## NumPy / Python

On Windows the backend uses the locally installed Python and NumPy runtime; they are not bundled there. macOS uses the pinned runtime archive described above.

#!/usr/bin/env python3
"""Convert one stereo music file into an object-coded E-AC-3 JOC stream.

This is the batch backend used by the Audio JOC Converter DSH plugin. Every
object is derived from the supplied music; the source file is never modified.
The output is an uncertified research stream, not a Dolby-certified product.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import struct
import subprocess
import sys
import uuid
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt


SR = 48000
MAX_DURATION_SECONDS = 600.0


def progress(percent: float, stage: str, detail: str = "") -> None:
    print("@@PROGRESS " + json.dumps({"progress": round(percent, 2), "stage": stage, "detail": detail}), flush=True)


def result(payload: dict) -> None:
    print("@@RESULT " + json.dumps(payload, ensure_ascii=False), flush=True)


def fail(message: str) -> None:
    print("@@ERROR " + str(message).replace("\n", " "), flush=True)


def run(cmd: list[str], *, capture: bool = True, binary: bool = False) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=True,
        text=not binary,
        encoding=None if binary else "utf-8",
        errors=None if binary else "replace",
    )


def load_stereo(source: Path, ffmpeg: str, ffprobe: str) -> np.ndarray:
    probe = run([
        ffprobe, "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=codec_name,sample_rate,channels:format=duration",
        "-of", "json", str(source),
    ])
    info = json.loads(probe.stdout)
    streams = info.get("streams") or []
    if not streams:
        raise ValueError("未找到可解码的音频流")
    try:
        duration = float(info.get("format", {}).get("duration") or 0)
    except (TypeError, ValueError):
        duration = 0.0
    if duration < 1.0:
        raise ValueError("音频过短或时长无法识别（至少需要 1 秒）")
    if duration > MAX_DURATION_SECONDS:
        raise ValueError(f"音频时长 {duration / 60:.1f} 分钟，超过当前版本 {MAX_DURATION_SECONDS / 60:.0f} 分钟的单曲上限")
    expected = int(round(duration * SR))
    progress(4, "preparing", "正在解码并重采样到 48 kHz")
    p = subprocess.run(
        [ffmpeg, "-v", "error", "-i", str(source), "-map", "0:a:0", "-vn",
         "-f", "f32le", "-ar", str(SR), "-ac", "2", "pipe:1"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
    )
    x = np.frombuffer(p.stdout, dtype="<f4").reshape(-1, 2).astype(np.float64)
    if len(x) < SR // 2:
        raise ValueError("解码得到的音频过短")
    # Container duration estimates can differ by a few milliseconds; keep decoded samples.
    if expected and len(x) > int(expected * 1.08) + SR:
        raise ValueError("解码后的时长异常")
    return x


def filt(x: np.ndarray, btype: str, freq, order: int = 2) -> np.ndarray:
    sos = butter(order, freq, btype=btype, fs=SR, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def build_stems(x: np.ndarray) -> tuple[list[np.ndarray], list[tuple[float, float, float]]]:
    left = x[:, 0]
    right = x[:, 1]
    mid = 0.5 * (left + right)
    side = 0.5 * (left - right)

    mid_core = filt(mid, "bandpass", [180.0, 6500.0], 2)
    mid_air = filt(mid, "highpass", 4200.0, 2)
    mid_air = filt(mid_air, "lowpass", 14500.0, 2)
    centre = 0.90 * mid_core
    halo = 0.95 * mid_air

    side_ears = filt(side, "bandpass", [220.0, 1800.0], 2)
    side_upper = filt(side, "bandpass", [1800.0, 4500.0], 2)
    side_air = filt(side, "bandpass", [4500.0, 14500.0], 2)
    side_to_room = filt(side, "highpass", 220.0, 2)

    h = 0.36
    k_rear = 1.10
    k_upper = 1.05
    k_tf = 2.80
    k_tr = 2.35

    front_l = left - 0.5 * centre - 0.5 * halo - h * side_to_room
    front_r = right - 0.5 * centre - 0.5 * halo + h * side_to_room
    rear_l = k_rear * side_ears
    rear_r = -rear_l
    upper_l = k_upper * side_upper
    upper_r = -upper_l
    top_front_l = k_tf * side_air
    top_front_r = -top_front_l

    delay = int(round(0.014 * SR))
    rear_air = np.zeros_like(side_air)
    rear_air[delay:] = side_air[:-delay]
    top_rear_l = k_tr * rear_air
    top_rear_r = -top_rear_l
    lfe = 0.45 * filt(mid, "lowpass", 105.0, 4)

    stems = [
        centre, front_l, front_r, rear_l, rear_r,
        upper_l, upper_r, top_front_l, top_front_r,
        top_rear_l, top_rear_r, halo,
    ]
    positions = [
        (0.00, 0.86, 0.08),
        (-0.58, 0.72, 0.10),
        (0.58, 0.72, 0.10),
        (-0.80, -0.58, 0.10),
        (0.80, -0.58, 0.10),
        (-0.86, 0.05, 0.56),
        (0.86, 0.05, 0.56),
        (-0.56, 0.40, 0.93),
        (0.56, 0.40, 0.93),
        (-0.58, -0.46, 0.94),
        (0.58, -0.46, 0.94),
        (0.00, 0.24, 0.97),
    ]
    return [lfe, *stems], positions


OBJECT_NAMES = [
    "Lead_Melody_Centre", "Front_Stage_L", "Front_Stage_R",
    "Rear_Ambience_L", "Rear_Ambience_R", "Upper_Side_L", "Upper_Side_R",
    "Air_Shimmer_TopFront_L", "Air_Shimmer_TopFront_R",
    "Air_Bloom_TopRear_L", "Air_Bloom_TopRear_R", "High_Harmonic_Halo_TopCentre",
]


def write_manifest(out_dir: Path, positions) -> Path:
    manifest = out_dir / "master.atmos"
    metadata = out_dir / "master.atmos.metadata"
    manifest.write_text(
        'version: "1.0.0"\n'
        "presentations:\n"
        "- audio: master.atmos.audio\n"
        "  metadata: master.atmos.metadata\n"
        "  bedInstances:\n"
        "  - channels:\n"
        "    - channel: LFE\n"
        "      ID: 3\n"
        "  objects:\n"
        + "".join(f"  - ID: {10 + i}\n" for i in range(len(OBJECT_NAMES))),
        encoding="utf-8",
    )
    lines = ["sampleRate: 48000", "events:", "- ID: 3", "  samplePos: 0", "  active: true"]
    for i, (name, (px, py, pz)) in enumerate(zip(OBJECT_NAMES, positions)):
        lines += [
            f"- ID: {10 + i}", "  samplePos: 0", "  active: true",
            f"  pos: [{px:.5f}, {py:.5f}, {pz:.5f}]",
            "  rampLength: 0", "  trimBypass: false", f"  name: {name}",
        ]
    metadata.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return manifest


def write_caf(path: Path, stems: list[np.ndarray]) -> None:
    n = len(stems[0])
    ch = len(stems)
    header = bytearray()
    header += b"caff" + struct.pack(">HH", 1, 0)
    header += b"desc" + struct.pack(">Q", 32)
    header += struct.pack(">d", float(SR))
    header += b"lpcm" + struct.pack(">IIIII", 0xC, ch * 3, 1, ch, 24)
    data_bytes = n * ch * 3
    header += b"data" + struct.pack(">Q", data_bytes + 4) + struct.pack(">I", 0)
    rng = np.random.default_rng(20261225)
    with open(path, "wb") as f:
        f.write(header)
        for start in range(0, n, 16384):
            stop = min(start + 16384, n)
            block = np.stack([s[start:stop] for s in stems], axis=1)
            block = block * 8388608.0 + (rng.random(block.shape) - rng.random(block.shape))
            pcm = np.clip(np.rint(block), -8388608, 8388607).astype(">i4")
            f.write(pcm.view(np.uint8).reshape(-1, 4)[:, 1:].tobytes())


def inject_objects(
    ffmpeg: str, encoder: str, core: Path, manifest: Path, out: Path, *,
    pan: str, joc_select: str, joc_lambda: float, emdf_budget: int, surround_phase_shift: bool,
) -> str:
    dec = subprocess.Popen(
        [ffmpeg, "-v", "error", "-drc_scale", "0", "-i", str(core),
         "-f", "f32le", "-ac", "6", "-ar", "48000", "pipe:1"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    enc_cmd = [
        encoder, "atmos", str(core), str(manifest), "--out", str(out),
        "--pan", pan, "--core-pcm", "-", "--core-delay", "256",
        "--joc-lambda", str(joc_lambda), "--joc-select", joc_select, "--emdf-budget", str(emdf_budget),
    ]
    if surround_phase_shift:
        enc_cmd.append("--surround-phase-shift")
    enc = subprocess.Popen(enc_cmd, stdin=dec.stdout, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    dec.stdout.close()
    enc_stdout, _ = enc.communicate()
    dec_err = dec.stderr.read()
    dec.wait()
    text = enc_stdout.decode("utf-8", "replace")
    if dec.returncode != 0:
        raise RuntimeError("E-AC-3 核心解码失败：" + dec_err.decode("utf-8", "replace")[-400:])
    if enc.returncode != 0 or not out.exists():
        raise RuntimeError("JOC 元数据注入失败：" + text[-600:])
    if "aux fallback 0" not in text:
        raise RuntimeError("部分帧的 JOC 元数据未能写入跳过的字段")
    return text


COVER_TYPES = {
    "mjpeg": ("jpg", "image/jpeg"),
    "png": ("png", "image/png"),
    "webp": ("webp", "image/webp"),
    "bmp": ("bmp", "image/bmp"),
}


def package_tagged_mka(ffmpeg: str, ffprobe: str, source: Path, raw_ec3: Path, output_mka: Path, work: Path) -> int:
    """Wrap the E-AC-3 JOC stream in MKA and carry over source tags and cover."""
    probe = run([
        ffprobe, "-v", "error", "-show_entries",
        "format_tags:stream=index,codec_type,codec_name:stream_disposition=attached_pic",
        "-of", "json", str(source),
    ])
    info = json.loads(probe.stdout)
    tags = (info.get("format") or {}).get("tags") or {}
    cover = None
    for stream in info.get("streams") or []:
        disposition = stream.get("disposition") or {}
        if (stream.get("codec_type") == "video"
                and int(disposition.get("attached_pic") or 0) == 1
                and stream.get("codec_name") in COVER_TYPES):
            cover = stream
            break

    command = [
        ffmpeg, "-v", "error", "-y", "-i", str(raw_ec3), "-i", str(source),
        "-map", "0:a:0", "-map_metadata", "1", "-map_chapters", "-1", "-c:a", "copy",
        "-disposition:a:0", "default",
    ]
    cover_path = None
    cover_ext = ""
    cover_mime = ""
    if cover is not None:
        cover_ext, cover_mime = COVER_TYPES[cover["codec_name"]]
        candidate = work / f"cover.{cover_ext}"
        try:
            run([ffmpeg, "-v", "error", "-y", "-i", str(source), "-map", f"0:{cover['index']}",
                 "-frames:v", "1", "-c:v", "copy", str(candidate)])
            if candidate.is_file() and candidate.stat().st_size > 0:
                cover_path = candidate
        except subprocess.CalledProcessError:
            # Tags are the must-have; a malformed embedded picture must not lose them.
            cover_path = None
    if cover_path is not None:
        command += [
            "-attach", str(cover_path),
            "-metadata:s:t", f"mimetype={cover_mime}", "-metadata:s:t", f"filename=cover.{cover_ext}",
        ]
    command += ["-f", "matroska", str(output_mka)]
    run(command)

    verified = run([
        ffprobe, "-v", "error", "-show_entries",
        "stream=codec_name,profile,channels,sample_rate,codec_type:format_tags=title,track,artist,album,album_artist,composer,genre,date,disc",
        "-of", "json", str(output_mka),
    ])
    data = json.loads(verified.stdout)
    audio = next((s for s in data.get("streams") or [] if s.get("codec_type") == "audio"), {})
    if audio.get("codec_name") != "eac3" or "Atmos" not in str(audio.get("profile", "")):
        raise RuntimeError("MKA 封装后未保留 E-AC-3 JOC / Atmos 对象码流")
    if int(audio.get("channels") or 0) != 6 or int(audio.get("sample_rate") or 0) != 48000:
        raise RuntimeError("MKA 封装后声道或采样率校验失败")
    return len(tags)


def package_tagged_m4a(ffmpeg: str, ffprobe: str, source: Path, raw_ec3: Path, output_m4a: Path, work: Path) -> int:
    """Wrap E-AC-3 JOC in an audio-branded MP4/M4A that Windows Shell maps to music columns."""
    probe = run([
        ffprobe, "-v", "error", "-show_entries",
        "format_tags:stream=index,codec_type,codec_name:stream_disposition=attached_pic",
        "-of", "json", str(source),
    ])
    info = json.loads(probe.stdout)
    tags = (info.get("format") or {}).get("tags") or {}
    cover = None
    for stream in info.get("streams") or []:
        disposition = stream.get("disposition") or {}
        if (stream.get("codec_type") == "video"
                and int(disposition.get("attached_pic") or 0) == 1
                and stream.get("codec_name") in COVER_TYPES):
            cover = stream
            break

    command = [ffmpeg, "-v", "error", "-y", "-i", str(raw_ec3), "-i", str(source)]
    cover_path = None
    cover_ext = ""
    if cover is not None:
        cover_ext = COVER_TYPES[cover["codec_name"]][0]
        candidate = work / f"cover.{cover_ext}"
        try:
            run([ffmpeg, "-v", "error", "-y", "-i", str(source), "-map", f"0:{cover['index']}",
                 "-frames:v", "1", "-c:v", "copy", str(candidate)])
            if candidate.is_file() and candidate.stat().st_size > 0:
                cover_path = candidate
        except subprocess.CalledProcessError:
            cover_path = None
    if cover_path is not None:
        command += ["-i", str(cover_path)]
    command += ["-map", "0:a:0"]
    if cover_path is not None:
        command += ["-map", "2:v:0", "-c:v", "copy", "-disposition:v:0", "attached_pic"]
    command += [
        "-map_metadata", "1", "-map_chapters", "-1", "-c:a", "copy",
        "-movflags", "+faststart", "-brand", "M4A ", "-f", "mp4", str(output_m4a),
    ]
    run(command)

    verified = run([
        ffprobe, "-v", "error", "-show_entries",
        "stream=codec_name,profile,channels,sample_rate,codec_type:format_tags=title,track,artist,album,album_artist,composer,genre,date,disc,comment",
        "-of", "json", str(output_m4a),
    ])
    data = json.loads(verified.stdout)
    audio = next((s for s in data.get("streams") or [] if s.get("codec_type") == "audio"), {})
    if audio.get("codec_name") != "eac3" or "Atmos" not in str(audio.get("profile", "")):
        raise RuntimeError("M4A 封装后未保留 E-AC-3 JOC / Atmos 对象码流")
    if int(audio.get("channels") or 0) != 6 or int(audio.get("sample_rate") or 0) != 48000:
        raise RuntimeError("M4A 封装后声道或采样率校验失败")
    return len(tags)


def convert(args) -> None:
    source = Path(args.input).expanduser().resolve()
    target = Path(args.output).expanduser().resolve()
    output_format = str(args.format).lower()
    if output_format not in {"m4a", "mka", "ec3"}:
        raise ValueError("输出格式必须是 m4a、mka 或 ec3")
    if args.core_bitrate not in {640, 768, 896}:
        raise ValueError("核心码率必须为 640、768 或 896 kbps")
    if not (-12.0 <= args.gain_db <= 0.0):
        raise ValueError("母带增益必须在 -12 dB 到 0 dB 之间")
    if not (0.0 <= args.joc_lambda <= 0.1):
        raise ValueError("JOC λ 必须在 0 到 0.1 之间")
    if not (64 <= args.emdf_budget <= 511):
        raise ValueError("EMDF 预算必须在 64 到 511 字节之间")
    ffmpeg = args.ffmpeg
    ffprobe = args.ffprobe
    encoder = str(Path(args.encoder).resolve())
    overwrite = bool(args.overwrite)
    if not source.is_file():
        raise ValueError("源文件不存在")
    if not Path(encoder).is_file():
        raise ValueError("插件内置的 JOC 编码器缺失")
    if target.exists() and not overwrite:
        raise FileExistsError("输出文件已存在")

    work_root = Path(args.temp_dir).resolve() if args.temp_dir else None
    if work_root:
        work_root.mkdir(parents=True, exist_ok=True)
    # Create with normal inherited ACLs; tempfile.mkdtemp's owner-only ACL can be
    # too restrictive for the managed subprocess environment on Windows.
    parent = work_root if work_root else Path(os.environ.get("TEMP") or os.environ.get("TMP") or ".")
    parent.mkdir(parents=True, exist_ok=True)
    work = parent / ("audio-joc-" + uuid.uuid4().hex)
    work.mkdir()
    target.parent.mkdir(parents=True, exist_ok=True)
    staged = target.with_name(target.name + f".partial-{os.getpid()}")
    try:
        x = load_stereo(source, ffmpeg, ffprobe)
        progress(10, "mastering", "正在分离主旋律、后方环境、高位侧与天空层")
        stems, positions = build_stems(x)
        source_duration = len(x) / SR
        # Adjustable master headroom, applied before the 13-channel master is written.
        gain = 10.0 ** (args.gain_db / 20.0)
        scaled = [np.asarray(s * gain, dtype=np.float32) for s in stems]
        master_dir = work / "master"
        master_dir.mkdir()
        manifest = write_manifest(master_dir, positions)
        progress(30, "mastering", "正在写入 13 声道对象母版")
        write_caf(master_dir / "master.atmos.audio", scaled)
        del x, stems, scaled

        progress(42, "rendering_core", "正在渲染 5.1 核心")
        pre_wav = work / "core_pre.wav"
        downmix_cmd = [encoder, "downmix", str(manifest), "--out", str(pre_wav), "--pan", args.pan, "--gain-db", "0"]
        if args.surround_phase_shift:
            downmix_cmd.append("--surround-phase-shift")
        p = run(downmix_cmd)
        core = work / "core.eac3"
        progress(54, "encoding_core", f"正在编码 {args.core_bitrate} kbps E-AC-3 核心")
        run([ffmpeg, "-v", "error", "-y", "-i", str(pre_wav), "-map", "0:a:0",
             "-c:a", "eac3", "-b:a", f"{args.core_bitrate}k", "-minrate", f"{args.core_bitrate}k", "-maxrate", f"{args.core_bitrate}k",
             "-ar", "48000", "-ac", "6", "-dialnorm", "-21", "-f", "eac3", str(core)])
        pre_wav.unlink(missing_ok=True)
        progress(66, "encoding_objects", "正在写入 12 个动态对象、空间坐标与 JOC 边信息")
        temp_out = work / "atmos_objects.ec3"
        inject_objects(
            ffmpeg, encoder, core, manifest, temp_out,
            pan=args.pan, joc_select=args.joc_select, joc_lambda=args.joc_lambda,
            emdf_budget=args.emdf_budget, surround_phase_shift=args.surround_phase_shift,
        )
        core.unlink(missing_ok=True)
        progress(88, "verifying", "正在验证 Atmos 对象码流")
        probe = run([ffprobe, "-v", "error", "-show_entries", "stream=codec_name,profile,channels,sample_rate:format=duration,size",
                     "-of", "json", str(temp_out)])
        info = json.loads(probe.stdout)
        stream = (info.get("streams") or [{}])[0]
        if stream.get("codec_name") != "eac3" or "Atmos" not in str(stream.get("profile", "")):
            raise RuntimeError("输出未通过 E-AC-3 JOC 格式校验")
        if int(stream.get("channels") or 0) != 6 or int(stream.get("sample_rate") or 0) != 48000:
            raise RuntimeError("输出声道或采样率校验失败")
        strict = subprocess.run([ffmpeg, "-v", "error", "-xerror", "-err_detect", "explode", "-i", str(temp_out),
                                 "-map", "0:a:0", "-f", "null", "-"], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if strict.returncode != 0:
            raise RuntimeError("完整解码校验失败：" + strict.stderr.decode("utf-8", "replace")[-400:])
        tag_count = 0
        final_temp = temp_out
        if output_format == "mka":
            progress(93, "packaging_metadata", "正在封装带原曲标签与封面的 MKA")
            final_temp = work / "tagged_with_source_metadata.mka"
            tag_count = package_tagged_mka(ffmpeg, ffprobe, source, temp_out, final_temp, work)
        elif output_format == "m4a":
            progress(93, "packaging_metadata", "正在封装资源管理器可见标签的 M4A")
            final_temp = work / "tagged_for_windows_shell.m4a"
            tag_count = package_tagged_m4a(ffmpeg, ffprobe, source, temp_out, final_temp, work)
        progress(96, "finalizing", "正在写入目标文件")
        shutil.copyfile(final_temp, staged)
        if target.exists() and not overwrite:
            raise FileExistsError("输出文件在转换期间被创建")
        replaced_existing = bool(overwrite and target.exists())
        size = staged.stat().st_size
        os.replace(staged, target)
        # Print the commit marker immediately after the atomic replace. Node
        # prioritizes this marker over a cancel that races after replacement.
        result({
            "output": str(target), "bytes": size, "format": output_format,
            "overwritten": replaced_existing,
            "metadata_tags": tag_count, "embedded_metadata": output_format in {"mka", "m4a"},
            "duration_seconds": source_duration,
            "codec": "eac3", "profile": "Dolby Digital Plus + Dolby Atmos",
            "sample_rate": 48000, "objects": 12, "lfe": 1,
            "options": {
                "coreBitrateKbps": args.core_bitrate, "gainDb": args.gain_db,
                "pan": args.pan, "jocSelect": args.joc_select, "jocLambda": args.joc_lambda,
                "emdfBudget": args.emdf_budget, "surroundPhaseShift": args.surround_phase_shift,
            },
        })
        progress(100, "done", "转换完成")
    finally:
        try:
            staged.unlink(missing_ok=True)
        except OSError:
            pass
        shutil.rmtree(work, ignore_errors=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--output", required=True)
    ap.add_argument("--format", choices=["m4a", "mka", "ec3"], default="m4a")
    ap.add_argument("--overwrite", action="store_true")
    ap.add_argument("--temp-dir")
    ap.add_argument("--ffmpeg", default="ffmpeg")
    ap.add_argument("--ffprobe", default="ffprobe")
    ap.add_argument("--encoder", required=True)
    ap.add_argument("--core-bitrate", type=int, choices=[640, 768, 896], default=768)
    ap.add_argument("--gain-db", type=float, default=-7.5)
    ap.add_argument("--pan", choices=["hard71", "hard51", "vbap"], default="hard71")
    ap.add_argument("--joc-select", choices=["knapsack", "greedy"], default="knapsack")
    ap.add_argument("--joc-lambda", type=float, default=0.001)
    ap.add_argument("--emdf-budget", type=int, default=511)
    ap.add_argument("--surround-phase-shift", action="store_true")
    args = ap.parse_args()
    try:
        convert(args)
        return 0
    except subprocess.CalledProcessError as exc:
        stderr = (exc.stderr or "").strip() if isinstance(exc.stderr, str) else ""
        fail("外部编码工具执行失败" + ("：" + stderr[-500:] if stderr else f"（退出码 {exc.returncode}）"))
    except subprocess.SubprocessError as exc:
        fail("外部编码进程启动失败：" + str(exc))
    except FileExistsError as exc:
        fail(str(exc))
    except ValueError as exc:
        fail(str(exc))
    except MemoryError:
        fail("音频过长导致内存不足")
    except Exception as exc:
        fail(f"转换失败：{type(exc).__name__}: {exc}")
    return 1


if __name__ == "__main__":
    sys.exit(main())

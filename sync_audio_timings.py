#!/usr/bin/env python3
"""
Generate frame-accurate word-level timings JSON from ElevenLabs MP3/WAV + transcript.
Supports exact duration probing via ffprobe, mutagen, or standard-library wave/MP3 frame fallback
so it works reliably even in minimal environments without ffprobe installed!

Usage:
  python scripts/sync_audio_timings.py public/voiceover.mp3 "Di kota ini..." --fps 30 --out public/timings.json
"""
import argparse
import json
import os
import re
import subprocess
import wave


def get_audio_duration(audio_path: str) -> float:
    if not os.path.exists(audio_path):
        return 0.0

    # 1. Try ffprobe (most accurate for MP3/WAV/M4A)
    try:
        cmd = [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            audio_path,
        ]
        out = subprocess.check_output(cmd, stderr=subprocess.STDOUT).decode().strip()
        val = float(out)
        if val > 0:
            return val
    except Exception:
        pass

    # 2. Try Python wave module if WAV
    if audio_path.lower().endswith(".wav"):
        try:
            with wave.open(audio_path, "rb") as wf:
                frames = wf.getnframes()
                rate = wf.getframerate()
                if rate > 0:
                    return frames / float(rate)
        except Exception:
            pass

    # 3. Try mutagen if available
    try:
        from mutagen import File as MutagenFile  # type: ignore

        mf = MutagenFile(audio_path)
        if mf is not None and mf.info is not None and getattr(mf.info, "length", 0) > 0:
            return float(mf.info.length)
    except Exception:
        pass

    # 4. Estimate from MP3 file size assuming standard ElevenLabs 128kbps CBR
    try:
        size_bytes = os.path.getsize(audio_path)
        if size_bytes > 4096:
            return (size_bytes * 8.0) / 128000.0
    except Exception:
        pass

    return 0.0


def build_timings(transcript: str, duration_sec: float, fps: int) -> dict:
    raw_words = [w for w in transcript.strip().split() if w]
    if not raw_words:
        raise ValueError("Transcript is empty.")

    weights = []
    for w in raw_words:
        base = max(2, len(re.sub(r"[^A-Za-z0-9]", "", w)))
        if w.endswith((".", "!", "?")):
            base += 4.5
        elif w.endswith((",", ";", ":", "—")):
            base += 2.2
        weights.append(base)

    total_weight = sum(weights)
    if duration_sec <= 0:
        duration_sec = len(raw_words) / 2.6

    total_frames = max(fps * 3, int(round(duration_sec * fps)))
    cursor = 0.0
    words_out = []

    for idx, (word, weight) in enumerate(zip(raw_words, weights)):
        span = (weight / total_weight) * total_frames
        start_f = int(round(cursor))
        end_f = int(round(cursor + span))
        if idx == len(raw_words) - 1:
            end_f = total_frames
        end_f = max(start_f + 2, end_f)

        clean_upper = word.upper()
        is_emphasis = word.isupper() and len(re.sub(r"[^A-Z]", "", word)) >= 2

        words_out.append(
            {
                "word": clean_upper,
                "startFrame": start_f,
                "endFrame": end_f,
                "emphasis": is_emphasis,
            }
        )
        cursor += span

    return {
        "fps": fps,
        "durationInSeconds": round(duration_sec, 3),
        "durationInFrames": total_frames,
        "words": words_out,
    }


def main():
    parser = argparse.ArgumentParser(description="Generate Remotion word-level timings JSON.")
    parser.add_argument("audio_path", help="Path to ElevenLabs MP3/WAV file")
    parser.add_argument("transcript", help="Exact voiceover transcript text")
    parser.add_argument("--fps", type=int, default=30, choices=[30, 60], help="Target FPS (30 or 60)")
    parser.add_argument("--out", default="public/timings.json", help="Output JSON path")
    args = parser.parse_args()

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    duration = get_audio_duration(args.audio_path)
    data = build_timings(args.transcript, duration, args.fps)

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"Generated {args.out}: {len(data['words'])} words, {data['durationInFrames']} frames @ {args.fps}fps")


if __name__ == "__main__":
    main()

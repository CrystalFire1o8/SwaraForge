import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from pedalboard import (
    Compressor,
    Gain,
    HighpassFilter,
    HighShelfFilter,
    Limiter,
    LowShelfFilter,
    PeakFilter,
    Pedalboard,
    Reverb,
)

from config import BASE_DIR


def separate_stems(audio_path: Path, out_dir: Path) -> dict[str, Path]:
    """Run Demucs (htdemucs) in a subprocess so GPU VRAM is 100% released on exit."""
    out_dir.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env["TORCH_HOME"] = str(BASE_DIR / "cache" / "torch")
    env["HF_HOME"] = str(BASE_DIR / "cache" / "hf")

    cmd = [
        sys.executable,
        "-m",
        "demucs",
        "-n",
        "htdemucs",
        "-o",
        str(out_dir),
        str(audio_path),
    ]
    result = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"Demucs failed:\n{result.stderr[-800:]}")

    stem_folder = out_dir / "htdemucs" / audio_path.stem
    stems = {}
    for name in ("vocals", "drums", "bass", "other"):
        p = stem_folder / f"{name}.wav"
        if p.exists():
            stems[name] = p

    if not stems:
        raise RuntimeError(f"Demucs finished but no stems found in {stem_folder}")
    return stems


def _load_stereo(path: Path) -> tuple[np.ndarray, int]:
    audio, sr = sf.read(str(path), dtype="float32", always_2d=True)
    if audio.shape[1] == 1:
        audio = np.repeat(audio, 2, axis=1)
    return audio.T, sr  # (channels, samples)


def _stereo_widen(audio: np.ndarray, width: float = 1.25) -> np.ndarray:
    """Mid-Side stereo widener. width > 1.0 widens, width < 1.0 narrows."""
    mid = 0.5 * (audio[0] + audio[1])
    side = 0.5 * (audio[0] - audio[1]) * width
    return np.vstack([mid + side, mid - side]).astype(np.float32)


def _analog_warmth(audio: np.ndarray, drive: float = 1.4, mix: float = 0.15) -> np.ndarray:
    """Subtle soft-clip harmonic exciter to restore life lost in AI audio codecs."""
    saturated = np.tanh(audio * drive) / np.tanh(drive)
    return ((1.0 - mix) * audio + mix * saturated).astype(np.float32)


def mix_and_master(
    stems: dict[str, Path],
    output_path: Path,
    gains_db: dict[str, float] | None = None,
    vocal_polish: bool = True,
    master_polish: bool = True,
) -> Path:
    """Per-stem studio EQ/compression, vocal pocket carving, stereo widening, and master bus."""
    gains_db = gains_db or {"vocals": 0.0, "drums": 0.0, "bass": 0.0, "other": 0.0}

    vocal_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=90.0),
        PeakFilter(cutoff_frequency_hz=280.0, gain_db=-2.0, q=1.2),   # Clear boxiness
        PeakFilter(cutoff_frequency_hz=3800.0, gain_db=-4.0, q=1.6),  # Cut robotic AI fizz
        PeakFilter(cutoff_frequency_hz=6500.0, gain_db=-2.0, q=1.8),  # Tame harsh sibilance
        HighShelfFilter(cutoff_frequency_hz=10500.0, gain_db=2.0),    # Studio air
        Compressor(threshold_db=-20.0, ratio=3.5, attack_ms=8.0, release_ms=110.0),
        Reverb(room_size=0.42, damping=0.55, wet_level=0.18, dry_level=0.90),
    ])

    drums_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=35.0),
        PeakFilter(cutoff_frequency_hz=68.0, gain_db=2.5, q=1.1),     # Kick punch
        PeakFilter(cutoff_frequency_hz=420.0, gain_db=-2.5, q=1.3),   # Remove cardboard mud
        HighShelfFilter(cutoff_frequency_hz=7500.0, gain_db=2.0),     # Crisp hats/snare
        Compressor(threshold_db=-16.0, ratio=3.0, attack_ms=15.0, release_ms=90.0),
    ])

    bass_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=32.0),
        PeakFilter(cutoff_frequency_hz=75.0, gain_db=2.0, q=1.0),     # Deep weight
        PeakFilter(cutoff_frequency_hz=250.0, gain_db=-2.5, q=1.2),   # De-mud low-mids
        Compressor(threshold_db=-18.0, ratio=4.0, attack_ms=12.0, release_ms=120.0),
    ])

    other_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=110.0),                    # Leave sub space for bass
        PeakFilter(cutoff_frequency_hz=2600.0, gain_db=-2.5, q=1.1),  # Carve pocket for vocals
        HighShelfFilter(cutoff_frequency_hz=9000.0, gain_db=1.8),     # Acoustic shimmer
        Compressor(threshold_db=-18.0, ratio=2.0, attack_ms=20.0, release_ms=140.0),
    ])

    master_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=28.0),
        LowShelfFilter(cutoff_frequency_hz=95.0, gain_db=1.2),
        PeakFilter(cutoff_frequency_hz=320.0, gain_db=-1.2, q=1.0),   # Master de-mud
        HighShelfFilter(cutoff_frequency_hz=11000.0, gain_db=1.5),    # Commercial sheen
        Compressor(threshold_db=-14.0, ratio=2.2, attack_ms=25.0, release_ms=160.0),
        Gain(gain_db=3.0),
        Limiter(threshold_db=-0.8, release_ms=80.0),
    ])

    mixed = None
    sample_rate = 44100

    for name, path in stems.items():
        audio, sr = _load_stereo(path)
        sample_rate = sr

        if name == "vocals" and vocal_polish:
            audio = vocal_board(audio, sample_rate)
            audio = _analog_warmth(audio, drive=1.25, mix=0.12)
        elif name == "drums" and master_polish:
            audio = drums_board(audio, sample_rate)
            audio = _analog_warmth(audio, drive=1.5, mix=0.15)
        elif name == "bass" and master_polish:
            audio = bass_board(audio, sample_rate)
            audio = _stereo_widen(audio, width=0.35)  # Keep bass tight & centered
            audio = _analog_warmth(audio, drive=1.6, mix=0.18)
        elif name == "other" and master_polish:
            audio = other_board(audio, sample_rate)
            audio = _stereo_widen(audio, width=1.35)  # Wide, lush instruments

        db = float(gains_db.get(name, 0.0))
        linear = 0.0 if db <= -60.0 else 10.0 ** (db / 20.0)
        audio = audio * linear

        if mixed is None:
            mixed = audio
        else:
            min_len = min(mixed.shape[1], audio.shape[1])
            mixed = mixed[:, :min_len] + audio[:, :min_len]

    if mixed is None:
        raise RuntimeError("No stems available to mix.")

    if master_polish:
        mixed = _analog_warmth(mixed, drive=1.2, mix=0.10)
        mixed = master_board(mixed, sample_rate)

    peak = float(np.max(np.abs(mixed)))
    if peak > 0.99:
        mixed = mixed * (0.99 / peak)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(output_path), mixed.T, sample_rate, subtype="PCM_16")
    return output_path

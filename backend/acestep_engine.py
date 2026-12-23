import gc
import inspect
import os
from pathlib import Path
from typing import Optional

import torch
from config import MODELS_DIR, BASE_DIR

os.environ.setdefault("HF_HOME", str(BASE_DIR / "cache" / "hf"))
os.environ.setdefault("TORCH_HOME", str(BASE_DIR / "cache" / "torch"))
os.environ.setdefault("ACESTEP_CHECKPOINTS_DIR", str(MODELS_DIR))

from acestep.handler import AceStepHandler
from acestep.llm_inference import LLMHandler
from acestep.inference import generate_music, GenerationParams, GenerationConfig


def _call_with_supported_kwargs(fn, kwargs: dict):
    sig = inspect.signature(fn)
    filtered = {k: v for k, v in kwargs.items() if k in sig.parameters}
    return fn(**filtered)


class AceStepEngine:
    def __init__(self):
        self.dit_handler = AceStepHandler()
        self.llm_handler = LLMHandler()
        self.initialized = False
        self.lm_initialized = False
        self.loaded_config: Optional[str] = None

    def initialize(self, config_path: str = "acestep-v15-turbo", init_lm: bool = True) -> dict:
        if not self.initialized or self.loaded_config != config_path:
            # Release previous DiT model cleanly before switching
            if self.initialized:
                self.dit_handler = AceStepHandler()
                gc.collect()
                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
                    torch.cuda.ipc_collect()

            dit_kwargs = {
                "project_root": str(MODELS_DIR),
                "checkpoint_dir": str(MODELS_DIR),
                "config_path": config_path,
                "device": "auto",
                "use_flash_attention": False,
                "compile_model": False,
                "offload_to_cpu": True,
                "offload_dit_to_cpu": True,
                "quantization": None,
            }
            status, ok = _call_with_supported_kwargs(self.dit_handler.initialize_service, dit_kwargs)
            if not ok:
                raise RuntimeError(f"DiT initialization failed ({config_path}): {status}")
            self.initialized = True
            self.loaded_config = config_path

        if init_lm and not self.lm_initialized:
            lm_kwargs = {
                "checkpoint_dir": str(MODELS_DIR),
                "lm_model_path": "acestep-5Hz-lm-1.7B",
                "backend": "pt",
                "device": "auto",
                "offload_to_cpu": True,
            }
            lm_status, lm_ok = _call_with_supported_kwargs(self.llm_handler.initialize, lm_kwargs)
            self.lm_initialized = bool(lm_ok)

        return {
            "dit_initialized": self.initialized,
            "lm_initialized": self.lm_initialized,
            "loaded_config": self.loaded_config,
        }

    def generate(
        self,
        save_dir: Path,
        caption: str,
        lyrics: str,
        duration: float = 45.0,
        bpm: Optional[int] = None,
        keyscale: str = "",
        timesignature: str = "4/4",
        vocal_language: str = "unknown",
        instrumental: bool = False,
        thinking: bool = True,
        seed: int = -1,
        guidance_scale: float = 7.0,
        reference_audio: Optional[str] = None,
        audio_cover_strength: float = 0.6,
        quality_mode: str = "turbo",
    ) -> list[dict]:
        config_path = "acestep-v15-sft" if quality_mode == "sft" else "acestep-v15-turbo"
        steps = 40 if quality_mode == "sft" else 8

        self.initialize(config_path=config_path, init_lm=thinking)

        use_thinking = bool(thinking and self.lm_initialized)
        ref_path = reference_audio if (reference_audio and Path(reference_audio).exists()) else None
        task_type = "cover" if ref_path else "text2music"

        params = GenerationParams(
            task_type=task_type,
            src_audio=ref_path,
            reference_audio=ref_path,
            audio_cover_strength=float(audio_cover_strength),
            caption=caption,
            lyrics="" if instrumental else lyrics,
            instrumental=instrumental,
            vocal_language=vocal_language,
            bpm=bpm if bpm and bpm > 0 else None,
            keyscale=keyscale,
            timesignature=timesignature,
            duration=float(duration),
            inference_steps=steps,
            guidance_scale=min(float(guidance_scale), 5.0) if quality_mode == 'sft' else float(guidance_scale),
            use_adg=(quality_mode == 'sft'),
            shift=3.0 if quality_mode == 'sft' else 1.0,
            seed=seed,
            thinking=use_thinking,
            use_cot_metas=use_thinking,
            use_cot_caption=use_thinking,
            use_cot_language=(vocal_language == "unknown"),
        )

        config = GenerationConfig(
            batch_size=1,
            audio_format="wav",
        )

        save_dir.mkdir(parents=True, exist_ok=True)
        result = generate_music(
            self.dit_handler,
            self.llm_handler,
            params,
            config,
            save_dir=str(save_dir),
        )

        if not result.success:
            raise RuntimeError(result.error or result.status_message or "Generation failed")

        outputs = []
        for item in result.audios:
            raw_path = item.get("path") or item.get("audio_path")
            if raw_path:
                outputs.append({
                    "file_path": str(Path(raw_path)),
                    "seed": item.get("params", {}).get("seed", seed),
                })
        return outputs


acestep_engine = AceStepEngine()





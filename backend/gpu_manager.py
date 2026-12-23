import asyncio
import gc
import torch
import pynvml


class GPUManager:
    def __init__(self):
        self.lock = asyncio.Lock()
        self.active_model: str | None = None

    def get_vram_stats(self) -> dict:
        if not torch.cuda.is_available():
            return {"cuda_available": False}
        pynvml.nvmlInit()
        try:
            handle = pynvml.nvmlDeviceGetHandleByIndex(0)
            mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
            util = pynvml.nvmlDeviceGetUtilizationRates(handle)
            return {
                "cuda_available": True,
                "device": torch.cuda.get_device_name(0),
                "vram_total_gb": round(mem.total / (1024**3), 2),
                "vram_used_gb": round(mem.used / (1024**3), 2),
                "vram_free_gb": round(mem.free / (1024**3), 2),
                "gpu_util_pct": util.gpu,
                "active_model": self.active_model,
            }
        finally:
            pynvml.nvmlShutdown()

    def clear_vram(self):
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            torch.cuda.ipc_collect()


gpu_manager = GPUManager()

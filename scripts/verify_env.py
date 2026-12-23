import shutil
import sys
import torch
import pynvml

print(f"Python Version : {sys.version.split()[0]}")
print(f"PyTorch Version: {torch.__version__}")
print(f"CUDA Available : {torch.cuda.is_available()}")
print(f"FFmpeg Found   : {shutil.which('ffmpeg') is not None}")

if not torch.cuda.is_available():
    print("ERROR: CUDA is not available. Do not proceed to Phase 2.")
    sys.exit(1)

device_name = torch.cuda.get_device_name(0)
pynvml.nvmlInit()
handle = pynvml.nvmlDeviceGetHandleByIndex(0)
mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
pynvml.nvmlShutdown()

print(f"GPU Device     : {device_name}")
print(f"VRAM Total     : {mem.total / (1024**3):.2f} GB")
print(f"VRAM Used      : {mem.used / (1024**3):.2f} GB")
print(f"VRAM Free      : {mem.free / (1024**3):.2f} GB")

x = torch.randn((2048, 2048), device="cuda", dtype=torch.float16)
y = torch.matmul(x, x)
torch.cuda.synchronize()
print(f"FP16 MatMul OK : shape={tuple(y.shape)}, mean={y.mean().item():.4f}")

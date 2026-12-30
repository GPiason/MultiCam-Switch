"""Local, offline Windows build. All generated files stay in build/."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
args = argparse.ArgumentParser()
args.add_argument("--headers", type=Path, required=True, help="Premiere SDK Examples/Headers")
args.add_argument("--zig", type=Path, required=True, help="Path to zig.exe")
args.add_argument("--ffmpeg", type=Path, required=True, help="FFmpeg directory containing bin and LICENSE")
opt = args.parse_args()
zig = opt.zig.resolve(strict=True)
headers = opt.headers.resolve(strict=True)
ff = opt.ffmpeg.resolve(strict=True)
if not (headers / "PrSDKImport.h").is_file():
    args.error("Missing PrSDKImport.h")
out = root / "build"
out.mkdir(exist_ok=True)
stage = out / "stage"
native = out / "native"
setup = out / "setup"
for folder in [native, setup, stage / "panel", setup / "tools"]:
    folder.mkdir(parents=True, exist_ok=True)

def run(cwd, *cmd):
    subprocess.run(cmd, cwd=cwd, check=True)

for f in (root / "codigo").iterdir():
    if f.suffix in {".cpp", ".h", ".def", ".cs", ".py"}:
        shutil.copy2(f, native)
for f in (root / "setup").iterdir():
    if f.suffix in {".py", ".cs", ".manifest"}:
        shutil.copy2(f, setup)
for f in (root / "panel").rglob("*"):
    if f.suffix in {".html", ".xml", ".js", ".jsx"}:
        dest = stage / f.relative_to(root)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, dest)
os.environ["ZIG_LIB_DIR"] = str(zig.parent / "lib")
os.environ["ZIG_LOCAL_CACHE_DIR"] = str(out / "zig-local")
os.environ["ZIG_GLOBAL_CACHE_DIR"] = str(out / "zig-global")
for lib in ["kernel32", "msvcrt"]:
    run(native, zig, "lld-link", "/lib", "/machine:x64", "/def:"+lib+".def", "/out:"+lib+".lib")
run(native, sys.executable, "res.py")
run(native, sys.executable, "build.py", zig, headers, "DuoCam")
shutil.copy2(native / "DuoCam.prm", stage)
csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
run(native, csc, "/nologo", "/platform:x64", "/target:winexe", "/optimize+",
    "/r:System.Windows.Forms.dll", "/out:"+str(stage / "panel/MultiCamKeys.exe"), "MultiCamKeys.cs")
with ZipFile(setup / "tools.zip", "w", ZIP_DEFLATED, compresslevel=5) as archive:
    for rel in ["bin/ffmpeg.exe", "bin/ffprobe.exe", "LICENSE", "README.txt"]:
        src = ff / rel
        shutil.copy2(src, setup / "tools" / src.name)
        archive.write(src, src.name)
run(setup, sys.executable, "build.py")

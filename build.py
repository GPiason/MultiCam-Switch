"""Local, offline Windows build. All generated files stay in build/."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parent
args = argparse.ArgumentParser()
args.add_argument("--headers", type=Path, required=True, help="Premiere SDK Examples/Headers")
args.add_argument("--zig", type=Path, required=True, help="Path to zig.exe")
args.add_argument("--zxpsign", type=Path, required=True, help="Adobe ZXPSignCmd.exe")
args.add_argument("--ffmpeg-zip",type=Path,required=True)
opt = args.parse_args()
os.environ["MCS_FFMPEG_ARCHIVE"]=str(opt.ffmpeg_zip.resolve(strict=True))
os.environ["MCS_SIGNER"] = str(opt.zxpsign.resolve(strict=True))
zig = opt.zig.resolve(strict=True)
headers = opt.headers.resolve(strict=True)
if not (headers / "PrSDKImport.h").is_file():
    args.error("Missing PrSDKImport.h")
out = root / "build"
out.mkdir(exist_ok=True)
import tempfile
stage = Path(tempfile.mkdtemp(prefix="stage-",dir=out))
os.environ["MCS_STAGE"] = str(stage)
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
for lib in ["kernel32", "msvcrt", "user32"]:
    run(native, zig, "lld-link", "/lib", "/machine:x64", "/def:"+lib+".def", "/out:"+lib+".lib")
run(native, sys.executable, "res.py")
run(native, sys.executable, "build.py", zig, headers, "DuoCam")
shutil.copy2(native / "DuoCam.prm", stage)
csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
run(native, csc, "/nologo", "/platform:x64", "/target:winexe", "/optimize+",
    "/r:System.Windows.Forms.dll", "/out:"+str(stage / "panel/MultiCamKeys.exe"), "MultiCamKeys.cs")
run(setup, sys.executable, "build.py")

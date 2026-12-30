"""Build locally. No Adobe binaries or SDK headers are included in the source package."""
import argparse, hashlib, os, shutil, subprocess, sys, tempfile, urllib.request, zipfile
from pathlib import Path

root = Path(__file__).resolve().parent
os.chdir(root)
opts = argparse.ArgumentParser()
opts.add_argument('--sdk',type=Path)
opts.add_argument('--build-only',action='store_true')
args = opts.parse_args()
if not args.sdk:
    import tkinter as tk
    from tkinter import filedialog, messagebox
    window=tk.Tk()
    window.withdraw()
    if not messagebox.askokcancel('MultiCam Switch | Compilação local',
        'Selecione a pasta extraída do Premiere Pro C++ SDK para Windows.\n\n'
        'A preparação baixa Zig, ZXPSignCmd, FFmpeg e Pillow e compila o instalador neste computador. '
        'O instalador gerado localmente não possui certificado de editor do Windows. '
        'Execute apenas se confiar nos fontes.'):
        sys.exit(0)
    folder=filedialog.askdirectory(title='Selecione o Premiere Pro C++ SDK extraído')
    if not folder:
        sys.exit(0)
    args.sdk=Path(folder)
    window.destroy()
matches=list(args.sdk.resolve().rglob('PrSDKImport.h'))
if len(matches)!=1:
    sys.exit('Selecione uma única versão do SDK extraído ou sua pasta Examples/Headers.')
headers=matches[0].parent
build=root/'build'
build.mkdir(exist_ok=True)
def download(url,dest,expected):
    print('Baixando',dest.name,flush=True)
    with urllib.request.urlopen(url,timeout=90) as response, dest.open('xb') as output:
        shutil.copyfileobj(response,output)
    with dest.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=expected:
            sys.exit('SHA-256 inesperado: '+dest.name)
def run(*cmd):
    subprocess.run(cmd,check=True)
with tempfile.TemporaryDirectory(dir=build) as tmp:
    d=Path(tmp)
    signer=d/'ZXPSignCmd.exe'
    download('https://raw.githubusercontent.com/Adobe-CEP/CEP-Resources/master/ZXPSignCMD/4.1.3/x64/ZXPSignCmd.exe',
        signer,'ffc2223167225ce61d024eb463fc5ad1a1be16133f99ef334a646f7311916c98')
    zig='zig-x86_64-windows-0.17.1'
    download('https://ziglang.org/download/0.17.1/'+zig+'.zip',d/'zig.zip',
        'b03f477a1943673e02aca0f570e8030dffd536ce1f45cbc4d3326ec31159562e')
    with zipfile.ZipFile(d/'zig.zip') as z:
        z.extractall(d)
    archive=d/'ffmpeg-9.0.2-full_build.zip'
    download('https://github.com/GyanD/codexffmpeg/releases/download/9.0.2/'+archive.name,
        archive,'759d0a9831c436a0eb331ad36f236c06cb04aaa0005da46571f0e9d3d9206f6b')
    run(sys.executable,'-I','-m','venv',d/'venv')
    python=d/'venv/Scripts/python.exe'
    run(python,'-I','-m','pip','install','--only-binary=:all:','Pillow>=11')
    run(python,'-I','build.py','--headers',headers,'--zig',d/zig/'zig.exe','--zxpsign',signer,'--ffmpeg-zip',archive)
    run(signer,'-verify',build/'setup/panel.zip')
if not args.build_only:
    run(build/'MultiCam-Switch-5.0.0-Offline.exe')

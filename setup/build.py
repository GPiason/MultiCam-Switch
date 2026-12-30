from pathlib import Path
from PIL import Image,ImageDraw
from zipfile import ZipFile,ZIP_DEFLATED
import os,hashlib,subprocess as sp,sys
sys.stdout.reconfigure(encoding='utf8')
src=Path(os.environ['MCS_STAGE'])
out=Path('../MultiCam-Switch-5.0.0-Offline.exe')
csc=Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
ico=Image.new('RGBA',(256,256))
d=ImageDraw.Draw(ico)
d.rounded_rectangle((2,2,253,253),58,'#181e24')
for x,y,c in [(43,46,'#77e5c6'),(137,46,'#ffbf87'),(43,138,'#9bbcff'),(137,138,'#d5afff')]:
 d.rounded_rectangle((x,y,x+75,y+71),14,c)
d.ellipse((82,82,174,174),fill='#181e24')
d.polygon([(116,105),(116,151),(151,128)],fill='#f5ffff')
ico.save('mcs.ico',sizes=[(s,s) for s in [16,24,32,48,64,128,256]])
Path('Info.cs').write_text('''using System.Reflection;
[assembly: AssemblyTitle("MultiCam Switch")]
[assembly: AssemblyCompany("GPiason")]
[assembly: AssemblyProduct("MultiCam Switch")]
[assembly: AssemblyVersion("5.0.0.0")]
[assembly: AssemblyFileVersion("5.0.0.0")]''')
base=[str(csc),'/nologo','/platform:x64','/optimize+','/codepage:65001','/r:System.IO.Compression.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/win32icon:mcs.ico','/win32manifest:app.manifest','Core.cs','Info.cs','Hashes.cs']
ui=['/target:winexe','Setup.cs']
import secrets,tempfile
signer=os.environ["MCS_SIGNER"]
def sign(*args):
 result=sp.run([signer,*args],capture_output=True)
 if result.returncode:
  raise RuntimeError("ZXPSignCmd failed: "+args[0])
with tempfile.TemporaryDirectory() as tmp:
 cert=Path(tmp)/"panel.p12"
 password=secrets.token_hex(24)
 package=Path(tmp)/"panel.zxp"
 sign("-selfSignedCert","BR","SP","GPiason","MultiCam Switch",password,cert,"-validityDays","3650")
 sign("-sign",src/"panel",package,cert,password)
 sign("-verify",package)
 Path("panel.zip").write_bytes(package.read_bytes())
def sha(p):
 with open(p,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest().upper()
def hashes(dic):
 Path('Hashes.cs').write_text('using System.Collections.Generic;static class Hashes {internal static readonly Dictionary<string,string> All=new Dictionary<string,string>{'+','.join('{"'+k+'","'+v+'"}' for k,v in dic.items())+'};}')
def compile_exe(args):sp.check_call(sorted(args,key=lambda a:a.endswith('.cs')))
hashes({})
compile_exe(base+ui+['/define:REMOVE','/out:remove.exe'])
items={'reader':src/'DuoCam.prm','uninstaller':Path('remove.exe'),'panel':Path('panel.zip')}
dic={k:sha(v) for k,v in items.items() if k != 'panel'}
with ZipFile(items["panel"]) as z:
 for name in z.namelist():
  if not name.endswith("/"):dic["panel/"+name]=hashlib.sha256(z.read(name)).hexdigest().upper()
archive=Path(os.environ["MCS_FFMPEG_ARCHIVE"])
if sha(archive)!="759D0A9831C436A0EB331AD36F236C06CB04AAA0005DA46571F0E9D3D9206F6B":
 raise ValueError("Wrong FFmpeg archive")
items["tools"]=Path("offline.zip")
with ZipFile(archive) as source,ZipFile(items["tools"],"w",ZIP_DEFLATED,compresslevel=5) as target:
 for name in ["ffmpeg.exe","ffprobe.exe","LICENSE","README.txt"]:
  key="ffmpeg-9.0.2-full_build/"+("bin/" if name.endswith(".exe") else "")+name
  with source.open(key) as stream,target.open(name,"w") as dest:
   digest=hashlib.sha256()
   while block:=stream.read(1024*1024):
    digest.update(block)
    dest.write(block)
   dic["tools/"+name]=digest.hexdigest().upper()
hashes(dic)
resources=['/resource:'+str(v)+','+k for k,v in items.items()]
compile_exe(base+resources+['/target:exe','/define:TEST','Test.cs','/out:lab.exe'])
compile_exe(base+resources+ui+['/out:'+str(out)])
print(out.resolve(),out.stat().st_size,sha(out))


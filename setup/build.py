from pathlib import Path
from PIL import Image,ImageDraw
from zipfile import ZipFile,ZIP_DEFLATED
import os,hashlib,subprocess as sp,sys
sys.stdout.reconfigure(encoding='utf8')
src=Path('../stage')
out=Path('../MultiCam-Switch-4.5.0-Setup.exe')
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
[assembly: AssemblyVersion("4.5.0.0")]
[assembly: AssemblyFileVersion("4.5.0.0")]''')
base=[str(csc),'/nologo','/platform:x64','/optimize+','/codepage:65001','/r:System.IO.Compression.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/win32icon:mcs.ico','/win32manifest:app.manifest','Core.cs','Info.cs','Hashes.cs']
ui=['/target:winexe','Setup.cs']
with ZipFile('panel.zip','w',ZIP_DEFLATED) as z:
 for f in sorted((src/'panel').rglob('*')):
  if f.is_file():z.write(f,f.relative_to(src/'panel').as_posix())
def sha(p):
 with open(p,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest().upper()
def hashes(dic):
 Path('Hashes.cs').write_text('using System.Collections.Generic;static class Hashes {internal static readonly Dictionary<string,string> All=new Dictionary<string,string>{'+','.join('{"'+k+'","'+v+'"}' for k,v in dic.items())+'};}')
def compile_exe(args):sp.check_call(sorted(args,key=lambda a:a.endswith('.cs')))
hashes({})
compile_exe(base+ui+['/define:REMOVE','/out:remove.exe'])
items={'reader':src/'DuoCam.prm','uninstaller':Path('remove.exe'),'panel':Path('panel.zip'),'tools':Path('tools.zip')}
dic={k:sha(v) for k,v in items.items() if k not in ['tools','panel']}
for tag,folder in [('panel',src/'panel'),('tools',Path('tools'))]:
 with ZipFile(items[tag]) as z:
  for name in z.namelist():dic[tag+'/'+name]=sha(folder/name)
hashes(dic)
resources=['/resource:'+str(v)+','+k for k,v in items.items()]
compile_exe(base+resources+['/target:exe','/define:TEST','Test.cs','/out:lab.exe'])
compile_exe(base+resources+ui+['/out:'+str(out)])
print(out.resolve(),out.stat().st_size,sha(out))


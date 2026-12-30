"""Generate small synthetic clips for manual Premiere testing."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess

videos = [('1920x1080','teal'), ('1280x720','purple'), ('960x540','orange'), ('1080x1920','navy')]
with TemporaryDirectory() as tmp:
    meta = Path(tmp) / 'chapters.txt'
    meta.write_text(';FFMETADATA1\n' + ''.join(
        f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={a}\nEND={b}\ntitle={name}\n'
        for a,b,name in [(0,2000,'Inicio'),(2000,5000,'(cyan) trofeu'),(5000,8000,'(green) final')]))
    for n in (3,4):
        cmd = ['ffmpeg','-n','-v','error']
        for size,color in videos[:n-1]+videos[-1:]:
            cmd += ['-f','lavfi','-i',f'color={color}:s={size}:r=60:d=8,drawbox=x=0:y=0:w=400:h=200:color=white:t=5']
        cmd += ['-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=8','-f','ffmetadata','-i',str(meta)]
        for i in [*range(n),n,n,n]:
            cmd += ['-map',str(i)]
        subprocess.run(cmd + ['-map_chapters',str(n+1),'-c:v','libx264','-threads:v','3',
            '-preset','ultrafast','-c:a','aac',f'Teste-{n}-Faixas.mp4'], check=True)

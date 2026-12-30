# Compilação no Windows x64

Use Python 3.11+ com Pillow, Zig para Windows x64, compilador C# do .NET Framework 4.x, Premiere Pro SDK e FFmpeg com ffprobe. Veja [dependências](THIRD_PARTY.md). Os caminhos abaixo são exemplos.

Execute no PowerShell na raiz do projeto.

~~~powershell
python -m pip install Pillow
python build.py --headers "C:\Dev\PremiereSDK\Examples\Headers" --zig "C:\Dev\zig\zig.exe" --ffmpeg "C:\Dev\ffmpeg"
~~~

A pasta do FFmpeg deve conter bin/ffmpeg.exe, bin/ffprobe.exe, LICENSE e README.txt. Use uma pasta build limpa. O resultado é build/MultiCam-Switch-4.5.0-Setup.exe.

## Testes sem Premiere

Execute com Node.js 22 na raiz do projeto.

~~~powershell
node codigo/backuptest.js
node codigo/capture.js
node codigo/markertest.js
~~~

Para gerar dois MP4s de oito segundos com três ou quatro vídeos, áudio silencioso e capítulos, adicione o FFmpeg com libx264 ao PATH e execute python fixtures.py. Use os arquivos Teste-3-Faixas.mp4 e Teste-4-Faixas.mp4 para conferir o painel no Premiere. Os testes automatizados acima não validam a edição dentro do Premiere.

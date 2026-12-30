# CompilaÃ§Ã£o no Windows x64

Use Python 3.11+ com Pillow, Zig para Windows x64, compilador C# do .NET Framework 4.8 e Premiere Pro SDK. Veja [dependÃªncias](THIRD_PARTY.md). Os caminhos abaixo sÃ£o exemplos.

Execute no PowerShell na raiz do projeto.

~~~powershell
python -m pip install Pillow
python build.py --headers "C:\Dev\PremiereSDK\Examples\Headers" --zig "C:\Dev\zig\zig.exe" --zxpsign "C:\Dev\ZXPSignCmd.exe" --ffmpeg-zip "C:\Dev\ffmpeg-9.0.2-full_build.zip"
~~~

Use uma pasta build limpa. O resultado Ã© build/MultiCam-Switch-5.0.0-Offline.exe.

## Testes sem Premiere

Execute com Node.js 22 na raiz do projeto.

~~~powershell
node codigo/backuptest.js
node codigo/capture.js
node codigo/markertest.js
~~~

Para gerar dois MP4s de oito segundos com trÃªs ou quatro vÃ­deos, Ã¡udio silencioso e capÃ­tulos, adicione o FFmpeg com libx264 ao PATH e execute python fixtures.py. Use os arquivos Teste-3-Faixas.mp4 e Teste-4-Faixas.mp4 para conferir o painel no Premiere. Os testes automatizados acima nÃ£o validam a ediÃ§Ã£o dentro do Premiere.

Obtenha [ZXPSignCmd 4.1.3 x64 da Adobe](https://github.com/Adobe-CEP/CEP-Resources/tree/master/ZXPSignCMD/4.1.3/x64). A compilação gera um certificado autoassinado temporário e verifica a assinatura do painel CEP. A chave é descartada após o empacotamento. Isso não autentica a identidade do editor no Windows.

## Instalação de teste

Feche o Premiere e os aplicativos Adobe de vídeo. Reserve 1 GB de espaço livre e execute o instalador gerado. A instalação dos componentes compartilhados requer permissão de administrador. O instalador não habilita PlayerDebugMode. Configurações anteriores do perfil são preservadas durante a atualização.

Durante a compilação, use o pacote oficial [FFmpeg 9.0.2](https://github.com/GyanD/codexffmpeg/releases/download/9.0.2/ffmpeg-9.0.2-full_build.zip). O instalador final já contém o FFmpeg e funciona offline.

Para testar em diretório isolado após compilar, execute os comandos abaixo na raiz do projeto. O primeiro teste instala, simula atualização e cancelamento. O segundo remove apenas os componentes do laboratório.

~~~powershell
.\build\setup\lab.exe
.\build\setup\lab.exe remove
~~~

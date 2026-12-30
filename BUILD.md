# Compilação no Windows x64

Use Python 3.11+ com Pillow, Zig para Windows x64, compilador C# do .NET Framework 4.8 e Premiere Pro SDK. Veja [dependências](THIRD_PARTY.md). Os caminhos abaixo são exemplos.

Execute no PowerShell na raiz do projeto.

~~~powershell
python -m pip install Pillow
python build.py --headers "C:\Dev\PremiereSDK\Examples\Headers" --zig "C:\Dev\zig\zig.exe" --zxpsign "C:\Dev\ZXPSignCmd.exe"
~~~

Use uma pasta build limpa. O resultado é build/MultiCam-Switch-5.0.0-Windows-x64.exe.

## Testes sem Premiere

Execute com Node.js 22 na raiz do projeto.

~~~powershell
node codigo/backuptest.js
node codigo/capture.js
node codigo/markertest.js
~~~

Para gerar dois MP4s de oito segundos com três ou quatro vídeos, áudio silencioso e capítulos, adicione o FFmpeg com libx264 ao PATH e execute python fixtures.py. Use os arquivos Teste-3-Faixas.mp4 e Teste-4-Faixas.mp4 para conferir o painel no Premiere. Os testes automatizados acima não validam a edição dentro do Premiere.

Obtenha [ZXPSignCmd 4.1.3 x64 da Adobe](https://github.com/Adobe-CEP/CEP-Resources/tree/master/ZXPSignCMD/4.1.3/x64). A compilação gera um certificado autoassinado temporário e verifica a assinatura do painel CEP. A chave é descartada após o empacotamento. Isso não autentica a identidade do editor no Windows.

## Instalação de teste

Feche o Premiere e os aplicativos Adobe de vídeo. Reserve 1 GB de espaço livre e execute o instalador gerado. A instalação dos componentes compartilhados requer permissão de administrador. O instalador não habilita PlayerDebugMode. Configurações anteriores do perfil são preservadas durante a atualização.

O instalador baixa o [FFmpeg 9.0.2](https://github.com/GyanD/codexffmpeg/releases/download/9.0.2/ffmpeg-9.0.2-full_build.zip) durante a instalação. Em caso de falha de rede, coloque o ZIP original sem renomear ao lado do instalador. O teste de laboratório usa a mesma lógica.

Para testar em diretório isolado após compilar, execute os comandos abaixo na raiz do projeto. O primeiro teste instala, simula atualização e cancelamento. O segundo remove apenas os componentes do laboratório.

~~~powershell
.\build\setup\lab.exe
.\build\setup\lab.exe remove
~~~

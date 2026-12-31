# MultiCam Switch

Plugin para Adobe Premiere Pro 26+ no Windows x64. Versão 5.1.1.

**MultiCam Switch em 1 minuto**

Veja como trocar de câmera sem perder o vínculo com o áudio, configurar atalhos, criar Shorts e gerar proxies por faixa.

https://github.com/user-attachments/assets/ce29fb86-e93e-4f3b-bac2-d00108348de4

Selecione um ou mais cortes na timeline e clique na faixa de vídeo desejada, por exemplo Jogo, Live ou Vertical. O painel usa o MP4 com múltiplas faixas e cria pequenas referências .gpc. Mantenha o original disponível. Proxies opcionais ocupam espaço adicional.

[Novidades da versão 5.1.1](CHANGELOG.md)

## Instalação no Windows x64

Baixe [MultiCam-Switch-5.1.1-Windows-x64.exe](https://github.com/GPiason/MultiCam-Switch/releases/download/v5.1.1/MultiCam-Switch-5.1.1-Windows-x64.exe). Feche o Premiere, o Media Encoder e o After Effects. Execute o arquivo e escolha **Instalar** ou **Atualizar**. A instalação dos componentes compartilhados requer permissão de administrador.

Reserve 1 GB livre. Na primeira instalação, o assistente baixa o FFmpeg de Gyan (258 MB) e verifica o SHA-256. Atualizações reutilizam a mesma versão se os arquivos estiverem íntegros. A edição funciona sem internet. Não é preciso instalar Python ou o SDK para usar o executável.

## Atualizações

Quem usa a 5.0.0 precisa instalar a 5.1.1 manualmente uma vez. Na 5.1.0, use **Verificar agora** em **Configurações → Sobre**. Depois, a engrenagem mostra um ponto verde quando há uma versão estável mais recente. Em **Configurações → Sobre**, veja as novidades, escolha **Atualizar agora** ou **Ver depois**, consulte manualmente ou desative a consulta diária. A consulta usa a API pública do GitHub e não envia nomes de projetos ou mídias.

Após o download, salve o trabalho, feche os aplicativos de vídeo da Adobe e confirme a atualização no instalador. O painel verifica a assinatura dos metadados da versão e o SHA-256 do arquivo antes de abri-lo. Essa assinatura não substitui o certificado de editor do Windows.

## Compilar a partir do código-fonte

Extraia o projeto em uma pasta curta, instale Python 3.11+ com PATH, pip e Tk e obtenha o [Premiere Pro C++ SDK para Windows](https://developer.adobe.com/premiere-pro/) pela Adobe. Extraia o SDK. Abra **Instalar.cmd** e selecione a pasta do SDK. O assistente baixa as ferramentas, compila no computador e abre o instalador. Use uma pasta nova para cada versão.

A assinatura do painel CEP é autoassinada. O executável não tem assinatura de editor do Windows. Só execute fontes e ferramentas de procedência conhecida. Consulte [BUILD.md](BUILD.md) para o processo manual.

## Primeiros passos

1. Adicione o MP4 à timeline. Se o Premiere falhar ao arrastar do painel Projeto, use o ícone de pasta do MultiCam Switch para abrir a gravação via DuoCam.
2. Abra o MultiCam Switch no menu de extensões e selecione um corte da gravação na timeline.
3. Escolha uma câmera ou configure um atalho. Use F para abrir o quadro correspondente na origem com áudio.
4. Confira o sincronismo e os marcadores antes de exportar. Se o original mudar de pasta, use Smart Relink.

Trabalhe inicialmente numa cópia do projeto. Efeitos aplicados diretamente no corte e curvas Bézier podem mudar durante a troca. Para zooms, prefira camadas de ajuste. O backup de preferências não inclui mídias ou projetos.

No teste com uma RTX 5070, o arraste direto funcionou. No PC com RX 6600 XT, a abertura via DuoCam com D3D11VA funcionou. Esses testes não isolam a GPU como causa da diferença.

## Desenvolvimento

- panel contém o painel CEP e a integração com o Premiere em host.jsx.
- codigo contém o importador nativo DuoCam, o auxiliar de atalhos e os testes.
- setup contém o instalador para Windows.

[Como contribuir](CONTRIBUTING.md) · [Dependências externas](THIRD_PARTY.md)

## Licença

Copyright © 2026 GPiason

O código original do MultiCam Switch é software livre sob a [GNU General Public License, versão 3](LICENSE) (SPDX `GPL-3.0-only`). Você pode usar, modificar e redistribuir o projeto nos termos dessa licença. O software é fornecido sem garantia, nos limites da lei aplicável.

Ao distribuir uma versão modificada, mantenha a GPLv3 e identifique as alterações e suas datas. Se distribuir binários, forneça o código-fonte correspondente conforme a seção 6 da licença. Consulte também as [licenças das dependências externas](THIRD_PARTY.md).

## Decodificação DuoCam

Use **Abrir gravação via DuoCam** para ler o MP4 pelo importador .gpc. A opção **Decodificação DuoCam** só afeta a leitura de vídeo dessas referências. Não altera o decodificador de MP4 do Premiere, o áudio, as prévias ou a geração dos proxies.

O modo automático consulta o adaptador do monitor principal. Usa NVDEC em NVIDIA, Quick Sync em Intel e D3D11VA em AMD e nos demais adaptadores detectados. Se o adaptador não for identificado, usa CPU. Em computadores com mais de uma GPU, selecione o método manualmente se necessário. Reabra o projeto após a mudança. O indicador informa a última leitura registrada pelo importador no perfil, inclusive de sessões anteriores.

O leitor solicita quadros SDR de 8 bits em memória da GPU e os transfere para a CPU. Se a inicialização ou a leitura falhar, ele encerra a tentativa e solicita o mesmo quadro à CPU. O leitor permanece em CPU até ser reaberto. Uma nova referência pode tentar a GPU novamente. A aceleração não garante maior velocidade para cortes curtos ou buscas frequentes.

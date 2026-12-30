# MultiCam Switch

Plugin para Adobe Premiere Pro 26+ no Windows x64. Versão 4.5.0 beta.

Selecione um ou mais cortes na timeline e clique na faixa de vídeo desejada, por exemplo Jogo, Live ou Vertical. O painel usa o MP4 com múltiplas faixas e cria pequenas referências .gpc. Mantenha o original disponível. Proxies opcionais ocupam espaço adicional.

## Primeiros passos

1. [Compile o instalador](BUILD.md), feche o Premiere e execute o instalador gerado.
2. Abra o MultiCam Switch no menu de extensões e selecione um corte da gravação na timeline.
3. Escolha uma câmera ou configure um atalho. Use F para abrir o quadro correspondente na origem com áudio.
4. Confira o sincronismo e os marcadores antes de exportar. Se o original mudar de pasta, use Smart Relink.

Trabalhe inicialmente numa cópia do projeto. Efeitos aplicados diretamente no corte e curvas Bézier podem mudar durante a troca. Para zooms, prefira camadas de ajuste. O backup de preferências não inclui mídias ou projetos.

## Desenvolvimento

- panel contém o painel CEP e a integração com o Premiere em host.jsx.
- codigo contém o importador nativo DuoCam, o auxiliar de atalhos e os testes.
- setup contém o instalador para Windows.

[Como contribuir](CONTRIBUTING.md) · [Dependências externas](THIRD_PARTY.md)

## Licença

Copyright © 2026 GPiason

O código original do MultiCam Switch é software livre sob a [GNU General Public License, versão 3](LICENSE) (SPDX `GPL-3.0-only`). Você pode usar, modificar e redistribuir o projeto nos termos dessa licença. O software é fornecido sem garantia, nos limites da lei aplicável.

Ao distribuir uma versão modificada, mantenha a GPLv3 e identifique as alterações e suas datas. Se distribuir binários, forneça o código-fonte correspondente conforme a seção 6 da licença. Consulte também as [licenças das dependências externas](THIRD_PARTY.md).

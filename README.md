# Ferramentas PDF

App pessoal (PWA) para iPhone e PC. Tudo roda no próprio aparelho: nenhum arquivo é enviado.

| Ferramenta | Como funciona |
|---|---|
| Tirar senha | qpdf (WebAssembly), mantém o texto |
| Colocar senha | qpdf, AES-256, com opção de bloquear edição/cópia |
| Juntar PDFs | pdf-lib |
| Organizar páginas | girar, excluir, reordenar, extrair (pdf.js + pdf-lib) |
| Comprimir | leve (qpdf, sem perda) ou forte (páginas viram imagem) |
| PDF para Word | pdf.js + gerador de .docx próprio (fflate) |
| Marca d'água | texto repetido ou no centro, com data; opção de achatar para dificultar remoção |
| Fotos para PDF | detecta o papel na foto e endireita (perspectiva), ajuste manual dos cantos com lupa, filtros Escaneado e P&B |

Ajustes: tema automático/claro/escuro e ícones ou emoji.

Instalar no iPhone: Safari → Compartilhar → Adicionar à Tela de Início.
Ao atualizar: troque `VERSAO` em `sw.js` e o `?v=` de `app.js` em `index.html`.

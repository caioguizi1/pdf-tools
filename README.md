# Ferramentas PDF

App pessoal (PWA) pra tirar senha de PDF, juntar PDFs e converter PDF em Word.
Tudo roda no próprio aparelho: nenhum arquivo é enviado pra servidor.

- Tirar senha: qpdf (WebAssembly), preserva o texto
- Juntar: pdf-lib
- PDF → Word: pdf.js + gerador de .docx próprio (fflate)

Instalar no iPhone: abrir no Safari → Compartilhar → Adicionar à Tela de Início.
Ao atualizar arquivos, troque `VERSAO` em `sw.js`.

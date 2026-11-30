# Backlog das Ferramentas PDF

Ideias e ajustes registrados para as próximas versões. Ao implementar, mover para "Versões" no README.

> ✅ **Status (30/11/2026, v4.2.0):** 8 ferramentas no ar, recorte automático de fotos, versão no app e testes automáticos antes de publicar.

## 🔜 Próximos passos (aguardando decisão do Caio)
- **Calibrar o recorte com fotos reais**: testar com documentos de verdade (RG, comprovante, contrato) e ajustar a detecção onde errar. As fotos reais **não** entram no repositório.
- **Tirar texto de PDF escaneado (OCR)**: deixaria o "Texto editável" funcionar com fotos e escaneados. Pesado (~10 MB de modelo); avaliar antes.
- Fotos para PDF: tirar foto direto pela câmera dentro do app (hoje o iPhone já oferece "Tirar foto" ao escolher).

## ❌ Avaliado e descartado
- **Assinar PDF** (30/11/2026): assinatura desenhada é só imagem, sem validade jurídica; para contratos, a assinatura gratuita do gov.br vale de verdade.

## ✅ Concluído a partir do backlog / pedidos do Caio
- **Não usar sites de PDF desconhecidos** — tudo roda no aparelho (v1.0.0).
- **Virar app como o Fluxo** — GitHub Pages + instalar na Tela de Início, offline (v1.0.0).
- **Modo escuro preto, automático e claro; ícones profissionais e emoji; ícone nítido** (v2.0.0).
- **Visual em cartões coloridos, todos iguais** + Marca d'água (v3.0.0).
- **Recorte pré-definido do papel na foto, ajustável** (v4.0.0).
- **Versionamento, testes e documentação no padrão do Fluxo** (v4.1.0).
- **Pré-visualização do recorte e do arquivo pronto** (v4.2.0).

## 📅 Manutenção recorrente
- Atualizar as bibliotecas de `vendor/` quando houver correção de segurança (pdf.js principalmente), rodando os testes antes.

# Backlog do Papelada

Ideias e ajustes registrados para as próximas versões. Ao implementar, mover para "Versões" no README.

> ✅ **Status (02/12/2026, v6.0.0):** 8 ferramentas no ar, na mesma base do Fluxo (React + TypeScript + Vite), com testes automáticos antes de publicar.

## 🔜 Próximos passos (aguardando decisão do Caio)
- **Calibrar o recorte com fotos reais**: testar com documentos de verdade (RG, comprovante, contrato) e ajustar a detecção onde errar. As fotos reais **não** entram no repositório; quando uma errar, reproduzir o caso no banco sintético (`scripts/gerar-cenas.py`).
- Fotos para PDF: captura contínua (várias fotos seguidas sem sair da câmera) — o iPhone só permite isso com câmera própria no app (getUserMedia); avaliar.
- **Tirar texto de PDF escaneado (OCR)**: deixaria o "Texto editável" funcionar com fotos e escaneados. Pesado (~10 MB de modelo); avaliar antes.
- Fotos para PDF: tirar foto direto pela câmera dentro do app (hoje o iPhone já oferece "Tirar foto" ao escolher).

- Ao instalar, abrir PDFs direto pelo "Compartilhar" do iPhone: o iOS ainda não deixa um app da Tela de Início receber arquivos (Web Share Target); rever quando a Apple liberar.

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
- **Geral: Liquid Glass, animações, menu com +, Editar início, Fotos para PDF refeito e mais rápido** (v5.0.0).
- **Sem zoom, barra que segue o dedo, nome Papelada, Editar no canto, limpeza de textos e versões** (v5.1.0).
- **Prévias das opções, campos com destaque, ícone novo, + no meio, sem corte embaixo** (v5.2.0 a v5.4.2).
- **Seguir o que foi feito no Fluxo: mesma linguagem, base e visual** (v6.0.0).
- **Fotos para PDF como os scanners de referência: exemplo, câmera, detecção forte, conferir recorte, escaneado de impressora** (v6.1.0).

## 📅 Manutenção recorrente
- Atualizar as dependências (`npm outdated`) quando houver correção de segurança (pdf.js principalmente), rodando os testes antes — as mesmas versões do Fluxo quando forem as mesmas bibliotecas.

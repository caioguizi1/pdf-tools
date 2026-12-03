# Papelada

App pessoal (PWA) para tirar e colocar senha, juntar, organizar, comprimir, marcar e converter PDFs.
**Tudo roda no próprio aparelho: nenhum arquivo é enviado para servidor nenhum.**

**No ar:** https://caioguizi1.github.io/pdf-tools/ · no iPhone: Safari → Compartilhar → Adicionar à Tela de Início.

## Stack
A mesma base do **Fluxo** (app de finanças): mesmas peças de tela, mesmo jeito de testar e publicar.
- **React 19 + TypeScript + Vite** — telas em componentes, checagem de tipos no build
- **motion** — molas e transições (as mesmas do Fluxo) · **zustand** — estado da interface · **lucide** — ícones
- **vite-plugin-pwa** — instalável, funciona offline e se atualiza sozinho (avisa "Atualizado para vX")
- **pdf.js 5** (Mozilla) — ler, desenhar e extrair texto de PDF
- **pdf-lib 1.17** — montar PDFs (juntar, organizar, marca d'água, fotos)
- **qpdf 11 em WebAssembly** — tirar e colocar senha (AES-256) e comprimir sem perda
- **fflate** — compactar o `.docx`
- **Web Worker** (`scan.worker.ts`, com OffscreenCanvas) — Fotos para PDF em segundo plano, sem travar a tela
- **UVDoc** (Verhoeven et al., 2023, MIT; pesos em 8 bits, 8 MB) — aplana a folha curvada/dobrada, como o CamScanner
- **Rede de cantos DocCornerNet LEAN** (pacote `scanic-ml`, MIT) — acha a folha em fotos reais
- **ONNX Runtime Web 1.23** (WebAssembly, MIT) — roda as duas redes no worker; tudo vai junto no app e roda no aparelho (~22 MB, baixados no 1º uso do Fotos para PDF e guardados)
- **Vitest** — testes do motor (detecção do papel, proporção, Word, marca d'água, versão)
- **Playwright Test** — testes de ponta a ponta no app de verdade (Chromium e Safari/WebKit), com prints como evidência

## Estrutura
```
index.html               entrada (tema aplicado antes da 1ª pintura)
src/main.tsx             liga tema, atualização automática e os motores (carregados depois da 1ª tela)
src/App.tsx              telas por endereço (#unlock, #settings…), barra de abas com + no meio
src/store.ts             estado da interface: navegação, janelas, avisos, senha, visualizador
src/styles.css           o sistema visual do Fluxo com a identidade da Papelada (claro e escuro)
src/screens/Inicio.tsx   início (destaque + lista), Editar início, Ajustes e a janela do +
src/ferramentas/         Simples.tsx (tirar/colocar senha, comprimir, Word) · Paginas.tsx (juntar,
                         organizar, marca d'água) · Fotos.tsx (fotos, grade, recorte com lupa e prévia)
src/ui/                  peças: Tela (ferramenta, escolher, resultado), Controls, Sheet, Overlays, Ico, Toasts
src/lib/nucleo.ts        regras puras (com testes): ferramentas e tela inicial, o que o + oferece,
                         formatos, PDF → Word, posição da marca d'água
src/lib/scan.ts          Fotos para PDF (com testes): detecção do papel (região + retas, nota pela borda),
                         proporção real, homografia, realce de scanner (fundo por canal, nitidez, P&B)
src/lib/motores.ts       pdf.js, pdf-lib, qpdf, fflate sob demanda; senha, rasterizar, salvar/compartilhar
src/lib/scanner.ts       o caminho da foto até os cantos (o mesmo no worker e nos testes): acha → UVDoc aplana → acha de novo
src/lib/uvdoc.ts         UVDoc: entrada, grade, foto aplanada, proporção de verdade · malha.ts warp pela malha da página
src/lib/ml.ts            rede de cantos (entrada 224×224, duas passadas, confirmação) · ml-motor.ts carrega as redes no worker
src/modelos/             uvdoc-q8.onnx (UVDoc em 8 bits) e a licença dela
src/lib/fotos.ts         ponte do scan com canvas e o worker · src/lib/prefs.ts preferências deste aparelho
src/lib/atualizar.ts     pergunta a versão publicada (version.json) e troca na hora; plano B limpa o cache
public/icons/            ícone do app (180, 192, 512, 1024) · icons-fonte/ o desenho de origem
e2e/                     testes de ponta a ponta (Playwright) · util.ts · fixtures/ (arquivos fictícios;
                         fixtures/cenas e cenas-dificeis: 23 fotos com os cantos certos, para medir a detecção)
scripts/                 manter-anteriores.mjs (no CI: mantém os arquivos da versão anterior) · versao.mjs · versoes.mjs (tags/releases) · resumo-e2e.mjs (evidência) · gerar-fixtures.mjs · gerar-fotos.py
                         gerar-cenas.py e gerar-cenas-dificeis.py (bancos de fotos + exemplo do app) · medir-deteccao.ts e medir-ml.ts (acerto da detecção)
                         exportar-uvdoc.py (gera src/modelos/uvdoc-q8.onnx a partir dos pesos oficiais)
docs/evidencias/         resumo dos testes E2E de cada versão (GMUD)
```

## Controle de mudanças
Todo push na `main` passa pelo GitHub Actions: **checagem de tipos → testes unitários → build → testes E2E →
publicação**. Se qualquer etapa falhar, nada é publicado e a versão anterior continua no ar.

- **Cada versão é uma GMUD**: commit `GMUD vX.Y.Z — título` com *o que muda*, *evidência* (testes) e *rollback*.
- **Versão**: `npm run versao -- X.Y.Z` muda o `package.json`; o app lê de lá no build (Ajustes e o aviso de
  atualização) e o cache offline muda sozinho. A nota vai na lista abaixo, no mesmo commit;
  `src/lib/versao.test.ts` falha se a lista não começar pela versão atual.
- **Tags e releases automáticas**: o workflow *Versões* (`scripts/versoes.mjs`) cria a tag `vX.Y.Z` no commit
  que publicou cada versão e a release no GitHub com a nota da lista abaixo. É idempotente (pula o que já
  existe; `DRY=1` mostra o plano). As v1 a v4 são de antes do `package.json`: o commit é achado pelo título.
- **Antes de publicar**: testes unitários (Vitest) e regressão de ponta a ponta (Playwright), inclusive a
  varredura de todas as telas em 390 e 320 px, no claro e no escuro.

### Evidências dos testes
- **No repositório (permanente):** `docs/evidencias/vX.Y.Z.md`, um resumo por versão com cada teste, resultado,
  tempo e quantidade de prints. Gerado por `node scripts/resumo-e2e.mjs` e incluído no commit da GMUD.
- **No GitHub Actions (cada execução):** o resumo aparece no *Summary* da execução de "Testar e publicar", e o
  relatório HTML completo, com **print de cada etapa** e o *trace* de qualquer falha, fica no artefato
  `evidencias-e2e` por 90 dias.
- **Navegadores:** Chromium em todos os testes; os principais (marcados `@safari`) também no **WebKit**, o motor
  do Safari do iPhone, só no GitHub.
- **Arquivos dos testes:** sempre fictícios (`e2e/fixtures/`, gerados por `scripts/gerar-fixtures.mjs` e
  `scripts/gerar-fotos.py`), com data fixa (30/11/2026). Documentos reais nunca entram no repositório.
- **Conferência do resultado:** os testes baixam o arquivo gerado e conferem no Node com as mesmas bibliotecas
  (pdf-lib, qpdf, fflate): ordem e rotação das páginas, criptografia e permissões, texto do `.docx`,
  fontes × imagens da marca d'água, tamanho A4 e proporção da folha.

```bash
npm install
npm run dev        # app local (Vite) em http://localhost:5173/pdf-tools/
npm run typecheck  # tipos do app e dos testes
npm test           # testes unitários
npm run build      # monta dist/ (o que é publicado)
npm run e2e        # testes de ponta a ponta no dist/ (relatório em relatorio-e2e/)
```

## Privacidade
- Os arquivos são lidos com `<input type=file>` e processados na memória do aparelho; nada é enviado e nada
  fica guardado no app (só tema e estilo de ícone, no `localStorage`).
- As bibliotecas vão junto no build (sem CDN) e ficam guardadas no aparelho: o app não chama nenhum outro endereço.
  As redes neurais do Fotos para PDF também: os modelos são arquivos do próprio app e rodam no aparelho.
- Ao tirar a senha, o arquivo novo sai sem criptografia: guarde-o com o mesmo cuidado do original.

## Versões
- **v6.3.5** — **a página final sai desentortada no iPhone.** O teste no iPhone do Caio mostrou a foto desentortada certinha, mas o PDF saía torto: a página final era montada no mesmo segundo plano que guardava as redes (~300 MB); com a foto em alta, o iPhone ficava sem memória e o app caía num caminho antigo que recortava a foto original sem desentortar. Agora as páginas são montadas num segundo plano separado, sem redes; se ele falhar, tenta de novo num novo e, por último, monta na tela — sempre pelo mesmo caminho desentortado.
- **v6.3.4** — **o scanner não desiste calado e mostra cada etapa.** Na foto já desentortada a folha ocupa quase tudo, e a rede de cantos às vezes não tinha certeza; aí o app voltava para o resultado sem desentortar, sem avisar. Agora ela aceita menos certeza ali e, sem nada, parte de onde a folha deve estar para as bordas acharem o lugar exato; se ainda assim não der, avisa. Na conferência aparece **Folha desentortada.** quando deu certo. Em **Ajustes › Testar com uma foto**, o app roda o scanner na foto escolhida e mostra cada etapa (achou a folha, desentortou, achou de novo, tempo).
- **v6.3.3** — **página reta e borda limpa na foto real.** Rodando a foto do Caio no app de verdade (navegador, do começo ao PDF): na foto aplanada, quando a borda da folha não aparece bem, o lado agora fica alinhado (antes seguia a linha inclinada da rede e a página saía torta); se o texto ainda sair um pouco inclinado (até 2,5°), o contorno gira até as linhas ficarem retas; e o que sobra de pasta colorida ou folha de trás até 4% da beira vira branco, mesmo separado da beira por um fio de papel.
- **v6.3.2** — **Testar o scanner aparece de verdade.** O resultado do teste ficava espremido numa coluna invisível (o botão ocupava a linha toda) e a caixa só crescia. Agora a linha inteira é o botão e o resultado aparece embaixo do título, uma informação por linha. Se o segundo plano não responder em 90 segundos (o iPhone pode fechá-lo por falta de memória sem avisar), o app desiste, diz isso e recomeça na próxima foto.
- **v6.3.1** — **o scanner diz quando não desentortou.** Se a rede de desentortar não rodar no aparelho, o Fotos para PDF avisa e diz o motivo, em vez de entregar a página torta calado. Em **Ajustes › Testar o scanner**, o app carrega e roda as duas redes e mostra quanto tempo levou ou qual foi o erro. As redes usam menos memória (sem reserva antecipada), que é o que o iPhone mais limita.
- **v6.3.0** — **Fotos para PDF desentorta o papel, como o CamScanner.** Papel na mão, dobrado ou curvado não fica plano, e endireitar só pelos 4 cantos deixava as linhas do texto tortas (e um pedaço da pasta na borda). Agora a foto passa pela **UVDoc**, uma rede feita para isso (código aberto, MIT), que aplana a folha; depois a folha é achada de novo na foto aplanada, onde ela é um retângulo — numa pilha de papéis, o contorno torto que misturava a folha da frente com a de trás não ganha mais. A página final sai da foto em alta, com o texto reto. *Borda limpa:* o que sobra de fora da folha colado na borda (pasta azul, folha de trás, fio da mesa) vira branco. *Tamanho:* as redes (~22 MB) baixam no primeiro uso do Fotos para PDF e ficam guardadas no aparelho; cada foto leva uns 2 a 4 segundos. Sem elas (iPhone antigo), o app faz como antes.
- **v6.2.0** — **Fotos para PDF com rede neural: a folha sai reta, em A4, como de scanner.** *Onde está a folha:* uma rede treinada com fotos reais de documentos (DocCornerNet, roda no próprio aparelho, nada é enviado) acha a folha em duas passadas; o detector de bordas confere e, se discordarem, a rede olha de perto onde as bordas acharam. Depois, cada lado é encaixado na borda da foto com precisão de fração de pixel (reta robusta: ignora dedo, pauta de caderno e canto dobrado; papel curvado usa a reta perto de cada canto). Acerta perspectiva forte, mesa bagunçada, outra folha do lado, dedos segurando, pouca luz, foto tremida, reflexo, branco no branco, cartão e folha sobre caderno (23 fotos com gabarito, todas a menos de 1,2%). *Reta e em A4:* folha perto de A4 (ou Carta) sai com a proporção exata do papel e enche a página. *Em pé:* foto tirada de lado sai em pé (pelo sentido das linhas do texto; na dúvida, não gira). *Escaneado:* foto com pouca luz não vira chuvisco (o granulado é alisado sem borrar a letra). O botão **Automático** da conferência usa o mesmo motor.
- **v6.1.3** — **nunca mais tela vazia.** Se o app não aparecer em 6 segundos ou uma tela quebrar, aparece um aviso com o motivo e o botão **Limpar e abrir de novo**, que apaga o que o app guardou no aparelho (não os seus arquivos) e abre a versão atual.
- **v6.1.2** — **sem tela em branco depois de publicar.** Logo depois de uma publicação, o GitHub ainda entrega a página antiga por alguns minutos, e ela apontava para arquivos que já tinham sido trocados: tela em branco. Agora cada publicação mantém no ar os arquivos da versão anterior, e, se mesmo assim um arquivo não carregar, a página se recarrega uma vez pedindo a versão atual.
- **v6.1.1** — **atualização na hora.** No iPhone o service worker demorava (ou nem trocava) para pegar a versão nova. Agora, ao abrir e ao voltar para o app, ele pergunta à rede qual é a versão publicada (`version.json`, sem cache) e, se houver uma nova, troca na hora — se o service worker não trocar em alguns segundos, o app limpa o próprio cache e recarrega da rede. Em Ajustes, **Procurar atualização** faz o mesmo na mão.
- **v6.1.0** — **Fotos para PDF refeito, no jeito dos scanners de celular** (Adobe Scan, Microsoft Lens, Notas do iPhone). *Antes da foto:* um exemplo de verdade mostra a foto torta numa mesa virando página escaneada, e as aparências e a página já aparecem com ele. *Câmera:* botão **Tirar foto** abre a câmera direto; **Escolher do álbum** continua. *Detecção nova:* junta a região clara com as retas fortes da foto e escolhe o contorno cujos 4 lados têm a borda mais nítida e contínua, ajustando cada canto até encaixar — acerta mesa branca, toalha xadrez, piso com rejunte, sombra forte, recibo estreito e folha com foto (banco de 11 fotos difíceis com gabarito, todos os cantos a menos de 1% do lugar certo). *Conferir recorte:* cada foto nova abre para conferir ("faltam 2", **Próxima**); dá pra arrastar os cantos **e os lados**, com lupa e prévia. *Escaneado de impressora:* tira a sombra e a cor da luz (luz amarela vira papel branco), deixa o texto preto e nítido, mantém carimbos e fotos coloridos e limpa o fio escuro da borda; aparências **Original, Escaneado, Cinza e P&B**.
- **v6.0.3** — **telas chegam prontas.** Ao abrir uma tela (Ajustes, por exemplo, logo depois de abrir o app), as peças que têm movimento — a pílula das opções, as chaves e os campos — às vezes "andavam" para o lugar no primeiro instante, parecendo que a lista estava carregando. Agora toda tela aparece já no estado final; o movimento fica só para quando você toca em algo. Teste novo confere isso também no Safari.
- **v6.0.2** — **abre pronto.** Ao abrir o app, a lista de ferramentas não aparece mais item por item: tudo já vem no lugar, como num app nativo. A janela do **+** também mostra as opções de uma vez, e a fonte não troca de letra na abertura (ela vem do cache do app).
- **v6.0.1** — **o início não "recarrega" mais.** A cascata de entrada da lista de ferramentas tocava toda vez que o início voltava a aparecer, parecendo que a tela carregava de novo. Agora ela só acontece na abertura do app; trocar entre Ferramentas e Ajustes é instantâneo (como nas abas do iOS), e o deslizar fica só para entrar e sair de uma ferramenta.
- **v6.0.0** — **refeito na mesma base do Fluxo.** O app foi reescrito em React + TypeScript + Vite, com o sistema visual e as peças do Fluxo: fonte Geist, cartões, listas e títulos de seção nas mesmas medidas, ícones Lucide em círculo tingido, barra de vidro com o **+** no meio e a bolha que segue o dedo, janelas que sobem de baixo e fecham arrastando, opções segmentadas que dá pra arrastar e avisos de vidro. O cartão em destaque (Fotos para PDF) é a peça escura com brilho dos dois temas, como o card principal do Fluxo. As ferramentas ganharam barra com **‹ Início** e o título que aparece ao rolar, área de escolher arquivo com destaque, campos com foco azul e o arquivo pronto em cartão verde com **Ver**, **Baixar** e **Salvar ou enviar**. Na janela do **+**, as ferramentas viram uma lista (sem nomes quebrados). Atualiza sozinho e avisa "Atualizado para vX". Tudo o que existia continua, com as mesmas regras e os mesmos testes.
- **v5.4.2** — **fim do corte embaixo.** A correção da v5.4.1 não bastou: mesmo com o app recém-aberto, o iOS 26 às vezes encurta a área da página e não desenha nada "fixo" abaixo dela, então o brilho de fundo terminava numa linha e sobrava uma faixa preta. Agora o brilho se apaga suavemente até a cor de fundo na parte de baixo da tela; onde quer que o iOS corte, a faixa tem exatamente a mesma cor e o corte some. Teste novo confere, no claro e no escuro, que a borda de baixo é a cor de fundo pura.
- **v5.4.1** — **faixa preta embaixo, de vez.** A causa era um defeito do iOS em apps instalados na tela de início: depois que o teclado abre e fecha, o iOS deixa a área do app encolhida até o app ser fechado à força (a barra sobe e sobra uma faixa preta). Agora, ao fechar o teclado ou voltar para o app, o Papelada percebe que a tela ficou menor e força o iOS a recalcular o tamanho, sem perder a posição da rolagem. Substitui a tentativa da v5.4.0 (rolagem de 0 px), que não resolvia.
- **v5.4.0** — **barra centralizada e tela inteira.** O **+** foi para o meio da barra, entre Ferramentas e Ajustes, em círculo azul preenchido (a ação principal no centro, como nos apps de referência); a barra fica sempre centralizada. O fundo com brilho agora vai até a borda de baixo do iPhone — antes, quando o iOS encurtava a área do app (por exemplo depois de fechar o teclado), aparecia uma faixa preta cortando a tela; ao fechar o teclado o app também força o iOS a recalcular a altura. Em iPad e computador a coluna fica um pouco mais larga e com mais respiro no topo.
- **v5.3.0** — **ícone novo.** Pilha de folhas nas cores do app (ciano, âmbar e índigo) com a folha da frente e o selo **PDF** em degradê, sobre o fundo índigo com o mesmo brilho do app: diz *papelada* e *PDF* ao mesmo tempo e continua legível pequeno na tela de início. Fonte do desenho em `icons-fonte/icones.html` (proposta A).
- **v5.2.0** — **proporções, campos e prévias das opções.** *Prévias:* em **Marca d'água**, a 1ª página aparece com a marca e acompanha a tela enquanto você troca texto, posição, intensidade e cor; em **Fotos para PDF**, a página mostra na hora o tamanho (A4 ou igual ao recorte) e a margem escolhidos. *Campos:* nome do arquivo, senha e texto da marca viraram caixas com fundo, ícone de lápis, **.pdf** fixo no fim e contorno azul ao editar. *Início e barra:* **Editar** é um botão de vidro na linha do título (vira **OK**); a barra de baixo virou uma cápsula Ferramentas · Ajustes com o **+** em círculo separado. *Proporções:* linhas, cartões, botões e títulos de grupo com medidas novas e coerentes; textos não quebram mais em Editar início (estrela e olho viraram botões redondos); opções segmentadas com a seleção mais clara que o fundo.
- **v5.1.0** — **padrão de app e nome novo: Papelada.** *Comportamento de app (os mesmos padrões do Fluxo):* dois toques e pinça não dão mais zoom (`user-scalable=no`, `maximum-scale=1`, `touch-action: manipulation`), tocar num campo não dá zoom (todos os campos com 16 px ou mais), texto da interface não fica selecionável por acidente (campos continuam), a tela não "quica" ao rolar e links não são arrastáveis. *Barra de baixo:* mais perto da borda, **+** mais discreto e a **bolha de vidro que segue o dedo** — arrastando pela barra ela acompanha e, ao soltar, abre a aba (como no Fluxo / iOS 26). As **opções segmentadas** ganharam a mesma pílula que desliza e pode ser arrastada. *Início:* título **Papelada** em fonte arredondada; **Editar** foi para o canto da barra de cima (vira **OK** na edição). *Limpeza:* saem os avisos de "funciona sem internet" e "nada é enviado" do início (a privacidade fica em Ajustes), sai a lista de versões de dentro do app (o histórico fica aqui e nas releases; em Ajustes só aparece "Papelada 5.1.0"), títulos de grupo em caixa normal e textos de ajuda mais curtos; a animação de entrada só roda ao abrir o app.
- **v5.0.0** — **geral no app: visual Liquid Glass, menu e Fotos para PDF refeito.** *Visual:* cartões, barras e folhas de vidro translúcido com reflexo na borda, sobre um brilho suave de cor (preto no escuro, cinza-pérola no claro); ícones com volume; transição deslizando entre telas, cartões que afundam ao tocar, resultado que surge com mola. Todas as ferramentas no mesmo padrão: arquivo em cima, opções no meio e a ação principal fixa embaixo numa barra de vidro. *Menu:* barra de baixo com **Ferramentas · + · Ajustes**; o **+** abre um arquivo primeiro e mostra só o que dá pra fazer com ele (PDF com senha sugere Tirar senha; fotos vão direto para Fotos para PDF). *Início:* Fotos para PDF em destaque e as outras numa lista; **Editar início** (no botão Editar ou em Ajustes) muda a ordem arrastando pela alça, põe ★ em destaque e esconde ferramentas — salvo no aparelho. *Fotos para PDF:* grade de páginas já recortadas, segurar e arrastar para ordenar, ✕ para remover, aparência escolhida por miniaturas reais (Original, Escaneado, P&B). *Velocidade (3 fotos de 12 MP, medido):* criar o PDF caiu de ~1,9 s para ~0,1 s (as páginas são preparadas em segundo plano assim que entram), o tempo de tela travada caiu de ~1 s para ~0,15 s, e a abertura do app não espera mais os 3,4 MB de motores de PDF.
- **v4.2.1** — **o recorte ficou visível.** Em Fotos para PDF, o ajuste só abria tocando na foto da lista (e a única pista era uma frase pequena). Agora cada foto tem o botão **Recortar**, a miniatura é maior e tem o ícone de recorte, o estado diz *Recorte automático*, *Recorte ajustado* ou *Papel não encontrado*, e com uma foto só em que o papel não é achado o ajuste **já abre sozinho** para marcar os cantos.
- **v4.2.0** — **prévias antes de salvar.** No ajuste do recorte (Fotos para PDF), **Ajustar | Prévia** mostra a página como vai sair — endireitada e com a aparência escolhida, que dá pra trocar ali (Original, Escaneado, P&B) e vale para o PDF todo. Em todas as ferramentas que geram PDF, o resultado mostra a miniatura da 1ª página e **Ver**, que abre o arquivo pronto página por página, com Salvar ou enviar / Baixar no rodapé.
- **v4.1.0** — **versão no app, testes automáticos e correções que eles acharam.** Em **Ajustes › Versões**, a versão atual e o histórico. Publicação só depois de 35 testes do motor e 23 de ponta a ponta (com Safari no GitHub), com evidência em `docs/evidencias/`; tags e releases automáticas. Correções: em **Fotos para PDF**, a folha fotografada de lado saía com a proporção errada (um A4 inclinado virava quase quadrado) — agora a proporção real vem da perspectiva dos cantos (método de Zhang & He); documento com muito texto não era reconhecido como folha; a ordem dos cantos de uma folha girada ~45° dependia do formato da foto. Em **PDF para Word**, colunas de tabela saíam separadas por espaço em vez de tabulação.
- **v4.0.0** — **recorte automático do papel em Fotos para PDF.** Detecta a folha na foto e endireita a perspectiva (página fica reta, como num scanner); toque na foto para ajustar os 4 cantos, com lupa durante o arraste, Girar, Automático e Foto inteira. Aparência Original, **Escaneado** (compensa sombra e luz desigual, fundo branco) e P&B.
- **v3.0.0** — **tela inicial em cartões coloridos e Marca d'água.** As 8 ferramentas em grade 4×2, cada uma na sua cor. Marca d'água: texto livre com a data de hoje, repetida na diagonal ou no centro, intensidade e cor, e "Dificultar remoção" (páginas viram imagem).
- **v2.0.0** — **visual novo e 4 ferramentas.** Tema automático, claro e escuro (preto puro); ícones de linha com opção de emoji; ícone do app redesenhado. Novas: Colocar senha (AES-256, com bloqueio de edição/cópia), Organizar páginas (girar, excluir, reordenar, extrair), Comprimir (leve sem perda / forte) e Fotos para PDF. Senha pedida na hora em qualquer ferramenta.
- **v1.0.0** — **primeira versão (PWA).** Tirar senha (qpdf, mantém o texto), Juntar PDFs e PDF para Word (texto editável ou visual idêntico), instalável no iPhone e funcionando sem internet.

## Decisões de design
- **UVDoc para aplanar a folha (03/12/2026).** Na foto real do Caio (declaração na mão, sobre uma pasta e outra folha), o CamScanner saiu com o texto reto e o Papelada, torto. Comparados: seguir as bordas curvas e interpolar (malha de Coons) + alinhar pelas linhas do texto (testado: melhora pouco e erra quando a borda é de outra folha) e a UVDoc (rede treinada para aplanar documentos; texto reto na mesma foto). Escolhida a UVDoc, com pesos em 8 bits (8 MB, diferença de ~0,3% na grade). Ela olha só a região da folha (achada antes), onde funciona melhor; a proporção de verdade vem dos cantos levados de volta à foto original.
- **Rede neural no aparelho para achar a folha (03/12/2026).** O detector só de bordas errava em fotos reais (folha sobre caderno, outra folha do lado, papel quase da cor da mesa). Comparados: OpenCV.js (~10 MB, mesmo método de bordas), DocAligner (modelo bom, mas os pesos só saem do Google Drive) e DocCornerNet LEAN via `scanic-ml` (MIT, 1,9 MB + runtime de 1,5 MB, no npm). Escolhido o DocCornerNet: vai junto no app e roda no worker; o detector de bordas continua como conferência e como plano B (aparelho sem WebAssembly SIMD).
- **Scanner de verdade no Fotos para PDF (03/12/2026).** Referências: Adobe Scan, Microsoft Lens e o scanner do Notas. Exemplo antes da foto, câmera direta, conferir o recorte de cada foto nova e resultado "de impressora". A detecção é medida num banco de fotos difíceis com gabarito (`src/lib/deteccao.test.ts`): mudança no motor só entra se continuar acertando todas. Sem OpenCV (~10 MB): o motor é próprio, pequeno e testado.
- **Sem cascata de entrada (03/12/2026).** Listas que aparecem item por item passam a impressão de que o app está carregando. A tela abre pronta; animação só para o que responde a um toque (abrir tela, janela, bolha da barra).
- **Mesma base do Fluxo (02/12/2026).** Duas bases diferentes para dois apps do mesmo dono dobravam o trabalho e deixavam a Papelada com cara de outra coisa. Agora as duas usam React + TypeScript + Vite, as mesmas peças de tela e o mesmo jeito de testar e publicar; o que se aprende num vale para o outro. A identidade da Papelada fica na cor (índigo e ciano do ícone), não na estrutura.
- **Brilho de fundo some antes da borda de baixo (02/12/2026).** Não dá para impedir o iOS de encurtar a área do app; dá para fazer o corte não aparecer. Elementos de tela cheia que não sejam a cor de fundo pura devem terminar na cor de fundo.
- **+ no centro da barra (01/12/2026).** Substitui o + separado à direita (estilo iOS 26) da v5.2: a ação principal no meio é o padrão mais reconhecível e deixa a barra simétrica.
- **Ícone: pilha com selo PDF (01/12/2026).** Escolhido entre 3 propostas (pilha, folha de vidro, monograma P) por juntar o nome e a função e ser o mais legível em 60 px.
- **Toda opção visual tem prévia (01/12/2026).** Escolher entre opções sem ver o efeito não faz sentido; onde a opção muda a aparência do PDF, a tela mostra o resultado antes de salvar.
- **Processamento local (30/11/2026).** Motivo do app: não mandar faturas e documentos para sites de PDF desconhecidos. Toda biblioteca roda no aparelho e vai junto no build; não há servidor, conta nem coleta.
- **Hospedagem no GitHub Pages como app instalável (30/11/2026)**, no mesmo modelo do Fluxo, em vez de uma página do Claude (que pede login e não vira app).
- **Tirar senha com qpdf, não "imprimir de novo" (30/11/2026).** O qpdf remove a criptografia e mantém texto, links e tamanho; renderizar as páginas como imagem fica só como plano B se o WebAssembly não carregar.
- **Tela inicial em cartões coloridos, 8 iguais (30/11/2026).** Comparadas: cartões coloridos, neutros (cor só no ícone) e colorido com emoji; escolhido o colorido. Com 7 ferramentas uma ficaria sozinha; em vez de um cartão largo em destaque, entrou uma 8ª ferramenta útil (Marca d'água).
- **Marca d'água em vez de Assinar PDF (30/11/2026).** Assinatura desenhada é só imagem, sem validade jurídica (para isso há a assinatura gratuita do gov.br). A marca d'água protege documentos enviados (RG, comprovantes) contra reaproveitamento.
- **Fotos para PDF (30/11/2026).** Detecção própria (sem OpenCV, que pesaria ~8 MB): papel = região clara e pouco saturada (limiar de Otsu), maior componente perto do centro, envoltória convexa → quadrilátero. Sempre vem um recorte pronto e o ajuste é opcional. A proporção da página vem da perspectiva (Zhang & He), com focal padrão de celular quando a foto não revela a focal.
- **Geral da v5 (01/12/2026).** Prévia aprovada pelo Caio: fundo preto **com brilho suave** (em vez de preto liso), só **Fotos para PDF** em destaque, barra de baixo **com o +**, ícones **com volume**. Desfoque de fundo (backdrop-filter) só em barras, folhas e diálogos — cartões usam vidro "pintado", que não pesa na rolagem do iPhone.
- **Fotos para PDF em segundo plano (01/12/2026).** Medido com 3 fotos de 12 MP: miniatura também no worker deixa a tela travada por ~0,15 s (contra ~0,35 s fazendo a miniatura na tela), ao custo de as miniaturas aparecerem em ~0,9 s em vez de ~0,7 s; escolhido o worker (as páginas aparecem na hora com indicador de carregamento). Sem OffscreenCanvas, o mesmo trabalho roda na tela, uma página por vez.
- **Nome Papelada (01/12/2026).** Comparados: Papelada, Folha, Clipe e PDF Fácil; escolhido Papelada (brasileiro e diz o que o app resolve). O repositório continua `pdf-tools`.
- **Versões fora do app (01/12/2026).** O histórico mora no Git (README, GMUDs, tags e releases); no app só a versão atual, discreta, em Ajustes.
- **Padrões de app como no Fluxo (01/12/2026).** Sem zoom, sem seleção acidental, campos ≥ 16 px, barra de abas com bolha que segue o dedo; `e2e/padroes.spec.ts` impede que voltem.
- **Ícones × emoji.** Ícones de linha próprios em ladrilho colorido, padrão; emoji como opção em Ajustes, salva só no aparelho.

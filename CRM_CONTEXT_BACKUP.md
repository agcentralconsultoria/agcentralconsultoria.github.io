# CRM Angelo Garcia — Backup de Contexto

Registro completo do projeto: arquitetura, decisões, regras de negócio,
comportamentos definidos, roteiro e estágio atual. Feito pra não perder nada
importante quando a conversa for limpa/compactada. **Ver também `CLAUDE.md`**
para as regras rápidas do dia a dia.

Este documento é vivo — quando decisões novas forem tomadas, atualize a seção
correspondente em vez de só ir empilhando no fim.

---

## 1. Quem é o usuário e por que este CRM existe

Ângelo Garcia — treinador e nutricionista online, baseado em São Gonçalo/RJ.
Leigo em programação, no plano Claude Pro (básico), consciente de gasto de
token. Comunicação sempre em PT-BR, direta, sem jargão técnico. Sua
colaboradora **Débora** também usa o CRM (daí "Mentora - Debora" no caminho da
pasta local).

Substituiu uma planilha Excel complexa (`Agosto - Acompanhamento_Pacientes_CRM
1.xlsx`, usada como inspiração de estrutura, não como spec fiel) por este CRM
web de arquivo único. Já tentou Netlify Drop, GitHub Pages "cru" e uma versão
React+Babel antes de assentar em **HTML/CSS/JS puro, sem build, sem
framework** — essa é a decisão de arquitetura validada; não reintroduzir
frameworks/build steps sem motivo forte e sem perguntar antes.

**Regra de ritmo/token** (dada 21/08/2026, ainda vale): quando o limite de
tokens da sessão/semana estiver baixo (~15% ou menos), **não começar uma
feature grande nova** (ex: uma área inteira nova da Captação). Avisar
explicitamente e sugerir fechar a sessão num ponto limpo (já commitado e no
ar) em vez de arriscar ficar pela metade. O fluxo de trabalho já protege
contra "site quebrado" (só dá `git push` depois de testar tudo) — o risco real
é só "não terminei a próxima feature", nunca o CRM ficar fora do ar.

---

## 2. Arquitetura técnica

- **Um único `index.html`** (~550KB), vanilla JS/HTML/CSS. Toda a lógica de
  negócio e render fica dentro de UMA IIFE (`(function(){ "use strict"; ... }
  )();`) num único `<script>`. Não há módulos, não há bundler.
- **Persistência: Firebase** (Firestore + Authentication, SDK modular via
  `<script type="module">` que popula `window.__mfa`). Migrado de localStorage
  pra Firebase em 2026-08-1x (commit `2b08350`) — **qualquer nota antiga de
  memória que mencione localStorage como fonte de dados está desatualizada**,
  hoje é só um fallback/cache local, a fonte de verdade é o Firestore.
  - Documentos principais: `crmData/patients` (lista de pacientes),
    `crmData/captacao` (leads, parcerias, indicações, comunidade, etiquetas),
    `crmData/captacaoTemplates` (modelos de jornada de lead/parceria),
    `crmData/jornadaTemplates` (modelos de jornada de paciente),
    `crmData/grupoMuscularList`.
  - Autenticação: e-mail/senha + **2FA via TOTP** (Google Authenticator),
    implementado em 2026-08-1x. Troca de senha só é permitida via link
    enviado para um e-mail autorizado específico
    (`SENHA_EMAIL_PERMITIDO` no código) — travado de propósito, mesmo que
    outra conta faça login no futuro.
- **Deploy: GitHub Pages**, organização `agcentralconsultoria`, repo
  `agcentralconsultoria/agcentralconsultoria.github.io`, branch `main`.
  `git push origin main` já publica — sem passo extra. Domínio customizado
  `agcentral.com.br` configurado via `CNAME`. `.nojekyll` presente de
  propósito (sem ele o Pages tenta processar como Jekyll e atrasa/quebra).
  Build leva ~15-30s pra ficar `built` (`gh api repos/.../pages/builds`).
- **Site real e diário do usuário**: o Ângelo usa a URL publicada de verdade
  para trabalhar com pacientes reais — **todo commit precisa ser seguido de
  push pra ele ver a mudança**. Nunca deixar código só commitado localmente
  sem avisar/publicar.
- **Sem Node/npm neste ambiente Windows** — pra checar sintaxe de um arquivo
  JS grande, usar `new Function(code)` no browser (via Browser pane), não
  tentar `node -c`.
- **Backup manual embutido no CRM**: botões "Exportar"/"Importar" na aba
  Pacientes (`exportBtn`/`importBtn`) baixam/restauram um JSON com TUDO —
  `patients`, `jornadaTemplates`, `grupoMuscularList`, `captacao`,
  `captacaoTemplates` — não é só os pacientes. Importar **substitui todos os
  dados atuais** (confirmação explícita antes). Isso é o mecanismo de backup
  manual do usuário, separado do Firestore — não remover nem trocar o
  formato sem pensar em compatibilidade com backups antigos que ele já pode
  ter salvo no computador dele.

### Padrões de código internos

- `state` = objeto global de estado de UI (não persistido diretamente — os
  dados persistidos vivem em `state.patients`, `state.captacao`,
  `state.captacaoTemplates`, `state.jornadaTemplates`, sincronizados com
  Firestore via `save*()` / `load*Async()`).
- Convenção de nomes: `xHtml()` gera markup; `bindXEvents()` liga listeners
  depois do render; `refreshX()` chama as duas (re-renderiza uma parte
  específica sem re-renderizar a tela inteira).
- **Reaproveitamento por cópia-e-adaptação, não por generalização agressiva.**
  Quando uma feature nova é parecida com uma existente (ex: Parcerias
  reaproveitando o motor de Jornada de Lead; planos Essencial reaproveitando a
  estrutura do "só Treino" quinzenal), o padrão estabelecido é copiar a lógica
  com nomes/atributos `data-*` próprios, não generalizar a função original —
  isso evita risco de regressão em algo que já funciona e que o usuário usa
  todo dia. Só generalizar quando o risco for baixo (ex: um editor de modelo
  administrativo, não usado no fluxo diário).
- Escape HTML sempre via `esc()`. IDs sequenciais via `next*Id()` (maior id
  existente + 1).

### Metodologia de teste (login Firebase impede automação direta)

Não é possível logar automaticamente no site real (política de segurança —
nunca digitar senha em nome do usuário). O fluxo de teste estabelecido:

1. Extrair funções reais do `index.html` **verbatim** (nunca reescrever do
   zero) + o CSS real (`sed -n '/^<style>/,/^<\/style>/p' index.html`) pra um
   HTML de teste isolado no diretório de scratchpad da sessão.
2. Servir com um servidor PowerShell simples
   (`System.Net.HttpListener`, via `.claude/launch.json` + `preview_start`) —
   `file://` tem limitações de CORS/fetch que atrapalham.
3. Interagir de verdade pelo Browser pane (cliques reais via `computer`, não
   só `dispatchEvent` sintético — sintético não reproduz nuances reais de
   foco/clique do navegador; isso já mordeu uma investigação de bug de
   "precisa clicar duas vezes").
4. Sempre testar em mobile (375px, `resize_window` preset mobile) além do
   desktop — regra fixa do usuário (ver seção 3). **Se `resize_window`
   preset mobile não aplicar de verdade** (sintoma: `window.innerWidth`
   continua ~980px mesmo depois do preset, geralmente porque o painel de
   preview não está sendo exibido/composto naquela sessão) — não insistir
   tentando várias vezes nem se contentar com "provavelmente funciona por
   CSS". Usar a alternativa que já funcionou: criar um HTML simples com
   `<iframe src="test.html" style="width:375px;height:812px;">` — um
   iframe tem largura de CSS própria, independente do tamanho da janela
   por fora, então o conteúdo dentro renderiza em 375px de verdade não
   importa o estado do painel. Confirmar com
   `f.contentWindow.innerWidth === 375` e
   `f.contentDocument.documentElement.scrollWidth === 375` (sem overflow)
   antes de validar visualmente.
5. Pra testar o **app inteiro renderizado** de verdade (não só uma função
   isolada): pegar o `<script>` inteiro, trocar o `init()` final por um
   bootstrap que popula `state` com dados fake e stuba `mfa` (evita chamadas
   reais ao Firebase), e servir com os 4 elementos-raiz que o app espera:
   `#app`, `#modal-root`, `#toast-root`, `#chart-expand-root` — esquecer
   qualquer um desses gera erros enganosos tipo "Cannot set properties of
   null" que parecem bug de lógica mas são só o fixture de teste incompleto.
6. `rm -rf .claude` do projeto real antes de commitar (infraestrutura de
   teste, não deve ir pro repo).

---

## 3. Regras fixas de comportamento (confirmadas, não renegociar sem pedir)

1. **Mobile sempre.** Todo ajuste visual precisa funcionar em celular — testar
   em 375px sempre, além do desktop, antes de dar como pronto. Regra dada
   explicitamente e reforçada várias vezes.
2. **Escopo cirúrgico.** "Faça somente essa alteração" é praticamente padrão
   nos pedidos dele. Não refatorar, não "aproveitar pra melhorar" outra
   coisa, não mudar comportamento de partes que já funcionam. Sinalizar
   problemas fora do escopo sem implementar sem pedir.
3. **Testar antes de declarar pronto.** Nunca dizer que uma correção está
   pronta sem validar de verdade (lógica isolada + visual, mobile incluso).
4. **Perguntar antes de assumir regra de negócio ambígua.** Quando a tarefa
   envolve decisão que pode gerar retrabalho (critério de risco, o que conta
   como "novo registro", qual dado é fonte de verdade, onde vai a borda
   colorida etc.), perguntar objetivamente via `AskUserQuestion` em vez de
   supor — ele prefere isso a ter que corrigir depois.
5. **Nunca inventar regra de negócio que não foi definida.** Ex: comissão de
   Parceria nunca foi especificada em lugar nenhum — quando perguntado, a
   resposta certa é dizer isso claramente, não inventar uma regra plausível.
6. **Fechar/atalho explícito, não toggle por reclique.** Painéis
   expansíveis/drill-downs devem ter um controle de fechar visível (botão ×)
   em vez de fechar reclicando no mesmo botão que abriu — preferência
   confirmada desde os primeiros KPIs do Dashboard, repetida depois.
7. **Correções pontuais > redesign amplo.** Quando ele aponta um bug
   específico, corrigir a causa raiz sem redesenhar a funcionalidade ao redor.
8. **Confirmar posicionamento visual exato** (esquerda/direita, qual tabela
   específica) em pedidos cosméticos — já ocorreu dele pedir um emoji "ao lado
   do nome" e a primeira posição/tabela escolhida ter sido errada; não é
   adivinhável a partir de "bom senso".
9. **Perguntas devem ser concretas, com exemplo antes/depois.** Perguntas
   abstratas ("agrupar por paciente, recolhível?") já geraram "Não entendi a
   pergunta"; frases com exemplo concreto ("hoje aparece assim: X — depois
   ficaria assim: Y") funcionam melhor. Mesmo com opções de múltipla escolha,
   ele às vezes escolhe uma terceira opção que não estava listada — está OK,
   é sinal de que a pergunta ajudou a esclarecer o que ele queria, não que
   fechou errado.
10. **Nunca escrever/ler arquivo com acentuação via PowerShell sem
    `-Encoding UTF8` explícito.** O padrão de leitura do PowerShell 5.1 pra
    arquivo sem BOM é Windows-1252, não UTF-8 — já corrompeu texto em PT-BR
    (ex: "Observações" → "ObservaÃ§Ãµes") duas vezes seguidas num mesmo
    round-trip. Sempre `-Encoding UTF8` ou
    `[System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)`.
11. **Blob grande (base64 etc.) nunca via Edit com transcrição manual.**
    Transcrever uma string de 24k+ caracteres através do modelo já corrompeu
    silenciosamente uma imagem embutida. Preferir regex/`MatchEvaluator` via
    script, sem o blob passar pelo "olho" do modelo.
12. Quando o usuário colar uma **imagem direto no chat** (não um caminho de
    arquivo), o clipboard do Windows ainda a tem — usar
    `[System.Windows.Forms.Clipboard]::GetImage()` via PowerShell pra
    recuperar antes de pedir de novo. **Nem sempre funciona** — já ocorreu de
    não haver caminho de arquivo recuperável de jeito nenhum (imagem colada
    sem passar pelo clipboard do SO, ex: de dentro de outro app); nesse caso,
    avisar o usuário claramente que a imagem foi vista mas os bytes não são
    acessíveis, e pedir um caminho de arquivo real ou reenvio por outro meio
    — não seguir em frente sem os dados reais.
13. **Testar e publicar sozinho, sem perguntar "posso publicar?"** (regra
    dada 26/08/2026, depois de ele notar duas mudanças prontas mas não
    publicadas). Assim que uma mudança for testada (desktop **e** mobile
    375px) e estiver OK, fazer `commit` + `git push origin main` direto.
    Mobile funcionando é parte da definição de "pronto", não um passo à
    parte. Só segurar a publicação se um teste realmente falhar ou se sobrar
    alguma decisão que só ele pode tomar.

---

## 4. Modelo de dados — Paciente

```
patient = {
  id, nome, email, telefone (WhatsApp), nascimento,
  plano: 'Avulso' | 'Trimestral' | 'Semestral' | 'Anual'
       | 'Essencial Trimestral' | 'Essencial Semestral',
  servico: 'Treino' | 'Dieta' | 'Treino + Dieta',
  prioridade: 'Modo Bebezinho' | 'Urgente' | 'Moderada' | 'Sem urgência',
  vencimento (data),           // vigência do plano — status é sempre calculado, nunca manual
  consulta (data),              // próxima consulta — status também calculado
  materialPos (bool),           // legado: fora da interface desde 23/09/2026, dado preservado
  isNovoPaciente (bool),         // desmarcar exclui da contagem de "novo" na Comparação Mensal
  createdAt (contador),  createdDate (ISO — usado p/ "Últimos Pacientes" 30 dias reais),

  fichasTreino: [ { id, dataPassado, dataVencimento, expectativa,
                     volumePorGrupo: {grupo: series}, current-most-recent = idx 0 } ],
  fichasDieta:  [ { id, dataPassado, expectativa, tipo:'linear'|'ciclo',
                     calorias/proteinas/carboidratos/gorduras/fibras (linear),
                     variacoes: [{nome, dias:[], calorias...}] (ciclo, sempre 2),
                     livresTipo:'calorias'|'refeicao', livresKcal, livresObs } ],

  meses: {
    'YYYY-MM': {
      metaMes, metaTipo:'outro'|'peso', metaPesoMin, metaPesoMax, metaPesoInicio,
      observacoes,
      engajamento: [null|0-10, ...],   // 1 por "semana" (sexta) do mês
      checkin: [null|true|false, ...], // idem
      obsCheckin: ['', ...],
      peso: [null|kg, ...],            // 1 slot por semana, mas registro POR DATA (ver §6)
      pesoData: [null|'YYYY-MM-DD', ...] // data explícita de cada peso, quando existir
    }
  }
}
```

- **Status calculados, nunca manuais**: Renovação (`renovacaoStatus`) e Status
  da Consulta (`consultaStatus`) são sempre derivados de datas — os
  dropdowns manuais foram removidos de propósito. Renovação:
  `Ativo` (>40 dias) → `Renovação próxima` (31-40 dias, amarelo) →
  `Renovação antecipada` (últimos 30 dias) → `Vencido` (passou). Consulta:
  verde ≥16 dias, amarelo ≤15 dias, vermelho se já passou.
- **Vencido = inativo**, some das telas de trabalho normais (Pacientes,
  Visão Geral, Últimos Pacientes, Pacientes em Risco) e vira um card
  "Pacientes Inativos" no Dashboard com botão "Ativar" (que só abre o form de
  edição — atualizar a Vigência é o que reativa, não existe flag separada).
- Prioridade, ordem de urgência: **Modo Bebezinho > Urgente > Moderada > Sem
  urgência**.
- **Janela do check-in semanal, sexta a segunda** (regra dada pelo Ângelo em
  28/08/2026): cada semana de check-in "oficialmente" cai numa sexta-feira
  (`nthFridayDate`), mas se o paciente manda o check-in/peso no sábado,
  domingo ou segunda, ainda conta como aquela semana. Terça/quarta/quinta
  ficam fora de qualquer janela — não pertencem a semana nenhuma. Implementada
  em `weekIndexForDate(monthKey, dateStr)` ([index.html](index.html)) e usada pra
  casar um peso com data explícita (registrado via "+ Registrar peso"/"Editar
  peso") com a "Observação do Check-in" certa no tooltip de "Evolução do
  peso" e ao salvar a observação pela tela de editar peso. Sem data explícita
  (peso lançado direto na grade semanal), a semana já é a própria posição no
  array, então nada muda pra esse caso.

---

## 5. Semanas, quinzenal e planos Essencial (regra de cadência)

- `weeksInMonth(monthKey)` conta sextas-feiras reais do mês (4 ou 5, nunca
  hardcoded).
- **"Só Treino" (serviço = Treino) é quinzenal**: check-in/engajamento só nas
  semanas 1 e 3 (índices 0 e 2), as outras ficam desativadas e fora da média;
  limite de faltas pra risco cai pela metade (1, em vez de 2). Caixas mescladas
  na Visão Geral ("Sem 1/2", "Sem 3/4[/5]").
- **Planos Essencial Trimestral/Essencial Semestral** (adicionado
  2026-08-2x): acompanhamento **mensal**, reaproveitando a MESMA estrutura do
  quinzenal (função genérica de "índices ativos por cadência"), mas com regra
  própria:
  - **1 único check-in por mês** (1 caixa cobrindo o mês inteiro, não 2 como
    o quinzenal).
  - **Engajamento não existe pra Essencial** — nunca. Some do Perfil, some do
    editor rápido de semana, nunca conta em pendências. Precedência: se um
    paciente for Essencial E serviço=Treino ao mesmo tempo, Essencial vence
    (mensal, não quinzenal).
  - Risco (`engagementRisk`) pra Essencial: **não enviar o único check-in do
    mês já conta como risco** (limite de faltas = 0, confirmado explicitamente
    pelo usuário via pergunta objetiva — não era óbvio, foi checado antes de
    implementar).
  - **Peso continua semanal normalmente**, independente do plano — não é
    afetado pela cadência mensal/quinzenal (peso é registrado por data, não
    por "semana do check-in").
  - Não altera em nada o comportamento de Avulso/Trimestral/Semestral/Anual
    nem do quinzenal existente — testado explicitamente pra confirmar isso.

---

## 6. Peso — como é armazenado e as duas correções feitas (importante)

`p.meses[mes].peso[i]` e `pesoData[i]` são arrays paralelos, um slot por
índice de "semana" do mês — **mas o peso pode ser de qualquer dia**, não só
sexta. `nthFridayDate(mes, i)` é usado só como fallback de exibição quando não
há `pesoData[i]` explícito (ex: peso digitado pela grade semanal genérica do
formulário, que não tem campo de data próprio).

**Dois bugs reais já corrigidos aqui, importantes pra não reintroduzir:**

1. **Slot "livre" tem que ser decidido pelo array `peso`, não por `pesoData`.**
   `nextFreePesoSlot()` antes checava `pesoData.indexOf(null)` — um peso
   lançado pela grade semanal (sem data explícita, `pesoData[i]=null` mesmo
   com peso preenchido) era tratado como "livre" e o próximo clique em
   "+ Registrar peso" sobrescrevia esse peso em silêncio. Corrigido pra
   checar `peso.findIndex(v => v==null)` em vez disso. **Se qualquer feature
   nova mexer em slots de peso, usar sempre o array `peso` como fonte de
   verdade de "ocupado", nunca `pesoData`.**
2. **`mergeWeeklyIntoMonth()` existe pra não perder `pesoData` ao salvar o
   formulário Editar Paciente.** Antes, salvar o form fazia
   `p.meses[key] = weekly` (substituição direta) — como o formulário não
   conhece `pesoData`, isso apagava as datas reais de todos os pesos do mês a
   cada "Salvar". A correção faz merge: mantém a data de cada peso
   preenchido, limpa a data junto quando o peso é apagado, preserva
   registros além do número de caixas do mês, e não descarta outros campos já
   gravados no mês que o formulário não edita.

Outras regras de peso: duas casas decimais preservadas (não arredondar pra
uma). Histórico de peso pagina de 5 em 5 (`< pág/total >`), com botão de
excluir (com confirmação) ao lado do editar. "+ Registrar peso": **Enter** no
campo de data ou peso salva igual ao botão (mesmo comportamento, não
diferente).

---

## 7. Ficha de Treino / Ficha de Dieta

- Cada ficha nova vira a "Atual" (badge azul), a anterior vira "Substituída"
  (cinza) — `idx === 0` é sempre a mais recente. **Borda laranja** ao redor da
  ficha vigente (treino e dieta) pra identificar rápido qual é a atual,
  reaproveitando o mesmo padrão visual usado nos cards de KPI selecionados do
  Dashboard.
- Botões "+ Nova ficha" renomeados pra **"Adicionar novo Treino"** /
  **"Adicionar nova Dieta"** (nos dois lugares: Editar Paciente e Perfil do
  Paciente).
- **Dieta em ciclo de carboidrato**: 2 variações, cada uma com seus próprios
  dias da semana (não pode repetir dia entre as duas, aviso visual se
  repetir). Comparativo mostra as duas coladas por ficha + total de kcal da
  semana.
- **Extra semanal da dieta**: "Calorias livres" (a pessoa segue a dieta E come
  a mais — soma no total) OU "Refeição livre" (troca uma refeição por outra
  coisa). **Desde 2026-08-2x, os dois tipos somam no total da semana**
  (antes só "calorias livres" somava; mudança pedida explicitamente pelo
  usuário). Cada ficha tem também um campo de **anotação livre** (textarea,
  mesma largura do campo de kcal, redimensionável como na Jornada) que **não
  entra em nenhum cálculo** — é só anotação solta.
- **Comparação "Volume por grupamento muscular"** (treino): as barras de cada
  ficha comparada ficam **coladas** (gap:0) dentro de cada grupo muscular —
  pedido explícito ("juntar a parte separada"). A comparação de dieta
  (calorias/macros) **não foi alterada**, continua com o espaçamento normal.
- **Bug de precisar clicar duas vezes** (calorias/macros da dieta e Volume
  por grupo muscular do treino, ao Editar Paciente): causa raiz era que
  alguns campos (data de Passado/Vencimento, e macros) re-renderizavam a
  lista INTEIRA de fichas a cada blur/change só pra atualizar o cabeçalho ou
  o painel de g/kg — isso destruía e recriava o próximo campo bem no meio do
  clique do usuário. Corrigido pra atualizar só a parte que muda (cabeçalho
  da ficha via `refreshFichaHeaderInPlace`, ou o painel de g/kg/distribuição)
  sem re-renderizar a lista inteira. **Padrão a evitar em features novas**:
  nunca fazer `root.innerHTML = listaInteira()` dentro de um handler de
  `blur`/`change` de um campo que tem outro campo editável logo depois dele
  no DOM — isso é a causa raiz clássica desse tipo de bug.

---

## 8. Dashboard — regras e KPIs

> ⚠️ **Cuidado com nome ambíguo**: existem DUAS telas diferentes chamadas
> "Visão Geral" no CRM — (1) a tabela semanal de engajamento/check-in dentro
> da aba **Pacientes** (`overviewTableHtml`, o que a §9 abaixo descreve), e
> (2) a sub-aba **Captação → Visão Geral** (`cap-visao`, indicadores da
> captação + Agenda, ver §11/§12). São coisas totalmente diferentes que só
> coincidem no nome — confirmar sempre qual das duas o usuário quer dizer.

- KPIs principais (grid, clicáveis, abrem drill-down com **botão ×
  explícito** pra fechar, nunca fecha reclicando): Pacientes Ativos, Vencendo
  em 15 dias, Consulta Próxima, Aniversariantes da Semana, Pacientes
  Inativos, Renovação Próxima, Renovação Antecipada.
- **Fichas de Treino** (seção própria, `kpi-grid-sm`, 2 cards menores):
  Ficha de Treino Vencida / Ficha de Treino a Vencer — considera a ficha de
  treino mais recente de cada paciente ativo; Vencida = já passou do
  `dataVencimento`; A Vencer = vence em até 15 dias.
- **Acesso Rápido** (seção com 6 cards independentes, cada um colapsável na
  hora e com ordenação própria — "pontos de atenção que passam batido no dia
  a dia"):
  1. **Sem Atualização Recente — Treino** / **Dieta**: dias desde a
     `dataPassado` da última ficha de cada paciente que contrata aquele
     serviço, ordenável, com toggle de unidade de exibição.
  2. **Vencimentos**: lista de vencimento de plano, ordenável.
  3. **Sem Consulta Marcada**: quem está com Status da Consulta
     atrasado/sem data.
  4. **Sem Vigência**: paciente sem `vencimento` preenchido.
  5. **Resumo de Entrega de Paciente**: lista de **pendências por paciente**
     (`pendenciasPaciente`) — só aparece quem tem algo faltando, ordenado do
     que falta mais pro que falta menos. Verifica: telefone, e-mail,
     nascimento, vigência, consulta, engajamento/check-in das semanas **que
     já ocorreram** (semana futura nunca conta como pendência —
     `semanasJaOcorridas`, e usa `activeEngagementIndexes`/`activeWeekIndexes`
     pra respeitar quinzenal/Essencial), ficha de treino + volume por grupo
     (só se `temServicoTreino`), ficha de dieta + macros (só se
     `temServicoDieta`), e Jornada do Paciente iniciada.
- **Pacientes em Risco**: engajamento médio abaixo de 8 OU mais de 2
  check-ins não enviados no mês (semanas em branco não contam) — limite de
  faltas cai pela metade pro quinzenal (1) e vira 0 pro Essencial mensal (ver
  §5). Card com mês no formato `MM/AAAA`, contador em vermelho ao lado do
  título, fundo vermelho claro + borda vermelha na caixa da lista.
- **Últimos Pacientes**: quem foi cadastrado nos últimos 30 dias reais
  (`createdDate`) **mais** quem está em "Modo Bebezinho" (fica indefinidamente
  até sair dessa prioridade) — não é mais um "últimos 5" simples.
- ~~**Material Pós-Consulta Pendente**~~: removido em 23/09/2026 (ver §22).
- **Atenção de hoje** (23/09/2026) virou a área principal do Dashboard; tudo
  desta seção fica em "Outros indicadores e listas", recolhido — ver §22.
- **"Ver semanas" (mini calendário)**: dia de hoje ganha borda laranja pra
  identificar rápido, mesmo quando coincide com uma sexta (as duas bordas
  convivem, testado).
- **Comparação Mensal**: últimos 6 meses lado a lado (engajamento médio, %
  check-in, pacientes em risco, novos cadastros), mês atual destacado.
- Padrão geral do CRM pra "quem precisa de atenção": **lista/card dedicado**
  (Pacientes em Risco, Aniversariantes, Inativos, Material Pendente, cada
  card do Acesso Rápido), não coluna extra numa tabela grande já cheia — usar
  esse padrão por default quando surgir um pedido novo desse tipo.

---

## 9. Busca / Filtros (aba Pacientes)

- **Visão Geral (tabela semanal da aba Pacientes — não confundir com a
  sub-aba Captação → Visão Geral, ver aviso no §8), busca por nome**:
  flexível — ignora acento e
  maiúsculas/minúsculas, e cada palavra digitada é comparada separadamente
  (não precisa ser a frase inteira nem na ordem do cadastro). Buscar só
  sobrenome, só nome, partes do nome, ou nomes fora de ordem ("Souza João"
  acha "João Souza") tudo funciona.
- **Colunas com filtro** (Plano/Prioridade/Status na tabela principal, Status
  Consulta na Visão Geral): clicar no cabeçalho da coluna abre um popover de
  seleção única (não checkbox multi-select, não é sort — essas colunas
  perderam a capacidade de ordenar). Só "Nome" continua clicável pra
  ordenar na tabela principal.
- Visão Geral tem filtros próprios (Nome, Status Consulta, Média por banda:
  Ruim <7 / Mediano 7-8 / Bom ≥9), independentes da busca da tabela principal.
  Ordem padrão: pior engajamento primeiro (quem não tem dado ainda vai pro
  final, não é tratado como "ruim").

---

## 10. Jornada do Paciente (aba própria "Jornada")

- Motor: **modelo com ações em dias relativos (Dia 0, Dia 3...) que viram
  tarefas com data real** ao aplicar. Editável: renomear, duplicar, criar
  modelo, adicionar/editar/remover ação (nome, dia, canal/fase).
- Seleção de jornada é **independente** de Plano/Serviço do paciente — campos
  próprios "Tipo de Jornada" (Nenhuma/Trimestral/Semestral) e "Foco"
  (Treino+Dieta/Só Treino/Só Dieta), pré-preenchidos a partir de
  Plano/Serviço só como conveniência inicial, nunca re-sincronizados depois.
- 6 modelos-base (tipo × foco), totalmente editáveis, com duplicação
  (nome escolhido na hora), sem afetar pacientes que já geraram a jornada
  (cópia congelada por paciente).
- **Kanban "O Que Fazer Agora"**: 1 coluna por paciente com tarefa
  atrasada/próxima, ordenado por Prioridade do paciente primeiro, urgência da
  tarefa como desempate. Colunas colapsáveis. Cartão duplicável (aparece logo
  abaixo do original). Cor por prazo: verde/amarelo/vermelho conforme dias.
  Tarefa marcada pra depois da vigência do plano ganha vermelho forte + selo
  com a data de vencimento.
- **Arquivo/Histórico**: seguindo o padrão real do Trello mostrado pelo
  usuário via prints — marcar concluído **não remove** o cartão da vista
  (fica esverdeado/riscado no lugar); "arquivar" é uma ação separada e
  deliberada; existe uma tela de Histórico/Arquivo listando tudo, com botão
  de excluir tudo de um paciente de uma vez.
- Campo por tarefa é só **Observação livre** ("O que fazer / mensagem a
  enviar") — ele não quis mensagens pré-escritas, só um campo em branco.

---

## 11. Área de Captação — arquitetura geral

Documento fonte original: artefato Claude publicado **"Arquitetura da
Captação"** (relia-lo se precisar do texto exato — `Artifact action:"list"`
pra achar o link, já que ele muda por sessão). Princípio central: **"uma
pessoa = um registro"** — Lead é a fonte única de quem está em processo
comercial; Social Selling não cria ninguém (é filtro de Leads); Indicação
cria ou vincula um Lead; a Agenda não guarda nada, só lê tarefas que já
existem nas outras áreas (concluir na Agenda conclui na origem, é o mesmo
registro).

**Ordem de construção combinada** (do artefato, seguida à risca):
Sidebar → Leads com Kanban → Jornadas de Lead → Agenda → Indicações →
**Parcerias** → Social Selling → Comunidade → **Visão Geral por último**
(ela depende de tudo mais existir).

### Estágio atual (26/08/2026)

| Etapa | Status |
|---|---|
| Sidebar com grupo Captação (5 sub-abas) | ✅ Pronto |
| Leads (Kanban, 5 etapas, temperatura, etiquetas) | ✅ Pronto |
| Jornadas de Lead (motor reaproveitado, 6 modelos) | ✅ Pronto |
| Agenda de Captação | ✅ Pronto (lê Leads + Parcerias + Comunidade) |
| Indicações (placar, marcos, conversão automática) | ✅ Pronto |
| **Parcerias** | ✅ Pronto (26/08/2026 — ver §12) |
| ~~Social Selling~~ | ❌ Descartado (26/08/2026) — Kanban de Leads + Agenda já cobriam o mesmo caso de uso; uma aba própria seria redundante. Decisão do usuário, ver §12. |
| **Comunidade** | ✅ Pronto (26/08/2026 — ver §12) |
| **Visão Geral — indicadores** | ✅ Pronto (26/08/2026 — ver §12) — a Agenda já vivia nessa aba, agora os indicadores também |

### Leads (`state.captacao.leads`)

- `LEAD_ETAPAS`: Novo → Em conversa → Negociação → Fechado (final) / Sem
  avanço (final). Kanban com drag-and-drop entre colunas.
- Campos: nome, whatsapp, instagram, origem (`LEAD_ORIGENS` = Indicação,
  Social Selling, **Parceria**, Anúncio, Orgânico, Outro), indicadoPor,
  temperatura (Frio/Morno/Quente), etiquetas (lista editável,
  `state.captacao.etiquetas`), observações.
- Lead visível no mês: sempre, se etapa não é final; se é final, fica preso
  ao mês em que foi finalizado (`mesFinalizado`) — evita "cemitério" no
  quadro, preserva histórico.
- **Fechar um lead vira paciente automaticamente** (`criarPacienteDoLead`).
- Jornada de Lead: mesmo motor da Jornada do Paciente, **sem empurrar pra
  dia útil** (vender em fim de semana é normal, ao contrário do paciente).
  6 modelos padrão (`LEAD_TEMPLATES_DEFAULT`): Lead Quente, Lead Morno, Lead
  Frio, Lead de Indicação, Lead de Social Selling, Nutrição de quem não
  avançou. Cada ação tem canal (`LEAD_CANAIS`: whatsapp, ligação, áudio,
  vídeo, presencial, follow-up, conteúdo, retomada, social, outro).
  Editor de modelos no fim da própria aba Leads (mesmo padrão UI da Jornada
  do Paciente: renomear/duplicar/CRUD de ação).

### Indicações (`state.captacao.indicacoes`)

- `INDICADOR_TIPOS`: Paciente, Lead, **Parceria** (adicionado 26/08/2026),
  Outra pessoa.
- Cadastrar indicação **cria ou vincula** o lead indicado automaticamente
  (busca por WhatsApp/Instagram/nome antes de criar — `acharLeadPorContato`,
  evita duplicata). Se o lead vinculado já estiver "Fechado" no momento do
  cadastro, a indicação já nasce convertida.
- Lead indicado que fecha depois **converte a indicação sozinho**
  (`converterIndicacaoDoLead`), sem ação manual.
- **Marcos de bonificação** configuráveis (`state.captacao.marcos`):
  N indicações CONVERTIDAS → recompensa (cumulativo, nunca zera). Conquistas
  ficam registradas com controle de "entregue/a entregar".
  Placar por indicador (`placarIndicadoresRows` / `indicadorChave`) é
  **genérico por design** — funciona pra qualquer `indicadorTipo`, incluindo
  Parceria, sem precisar tocar nessa função quando um tipo novo é adicionado.

### Agenda de Captação (dentro da aba "Visão Geral")

- Não guarda nada — varre tarefas de jornada de Leads e Parcerias com data,
  não concluídas, não arquivadas. Agrupada por pessoa, por faixa (Atrasado /
  Hoje / Esta semana / Próximos), recolhível. Concluir na Agenda marca a
  MESMA tarefa na origem (não é cópia).
- Comentário no código já deixa preparado: "quando Indicações e Comunidade
  tiverem tarefa com data, é só acrescentar nesta função."

---

## 12. Parcerias, Social Selling e Comunidade (26/08/2026)

### Parcerias — pronto

Seção 08 do artefato "Arquitetura da Captação": **"cultivar parceiro o ano
todo, em vez de lembrar dele só quando falta paciente."**

- **Sem regra de comissão** — nunca foi definida em lugar nenhum do artefato
  original nem em conversa. Se pedirem comissão futuramente, é definição do
  zero, não presumir nada do que já existe.
- **Campos**: nome, WhatsApp, Instagram, tipo/profissão (etiqueta editável —
  `state.captacao.parceriaTipos`, seed: Médico/Academia/Clínica/
  Influenciador, criável na hora pelo próprio modal), estágio, observações.
- **Funil de estágios** (`PARCERIA_ESTAGIOS`): Prospecção → Primeiro contato
  → Ativa → Manutenção (ciclo contínuo) / Inativa (desfecho alternativo,
  final).
- **"Última interação" e "Próxima ação" são calculadas, nunca digitadas** —
  vêm da jornada da parceria (última tarefa concluída / próxima tarefa em
  aberto), mesmo princípio de "não se digita nada" já usado no placar de
  Indicações.
- **Jornada de Parceria**: mesmo motor da Jornada de Lead (cópia adaptada,
  não generalização — `state.captacaoTemplates.parceria`,
  `aplicarJornadaParceria`, `data-parc-task-*`). 4 modelos padrão
  (`PARCERIA_TEMPLATES_DEFAULT`): Nova Parceria, Em Desenvolvimento,
  Manutenção, Reativação, 6 ações cada.
- **Contadores "indicações vieram/fecharam"** por parceria: somados a partir
  de `state.captacao.indicacoes` filtrando `indicadorTipo === 'parceria' &&
  indicadorId === parceria.id` (`parceriaIndicacoesStats`) — não é campo
  manual.
- **Indicações ganhou "Parceria" como tipo de indicador** justamente pra
  esses contadores funcionarem (essa era uma lacuna real entre o artefato e o
  código — identificada e corrigida nesta mesma rodada).
- **Agenda de Captação estendida** pra também ler tarefas de jornada de
  Parceria (mesmo padrão de Leads).
- Editor de modelos de jornada de parceria no fim da própria aba Parcerias
  (mesmo padrão visual dos outros editores de modelo do CRM).
- Testado ponta a ponta com o app inteiro renderizado (ver §2, "app inteiro
  renderizado"): criar parceria, aplicar jornada, concluir tarefa, mudar
  estágio, criar tipo novo, indicação vinda de parceria, conclusão pela
  Agenda — tudo validado sem erro de console.

### Social Selling — descartado (26/08/2026)

Chegou a ser cogitado como próxima sub-aba (visão operacional de Leads
trabalhados por Instagram/WhatsApp), mas na hora de detalhar o escopo o
usuário percebeu que o Kanban de Leads + a Agenda de Captação já cobrem
esse caso de uso (a Agenda já lista as tarefas pendentes de qualquer canal,
incluindo as marcadas com canal "Social Selling"). Uma aba própria seria só
repetir isso com outro nome. **Decisão do usuário**: não construir. A
sub-aba/placeholder foi removida do código (`CAPTACAO_SUBTABS`,
`CAPTACAO_EM_BREVE`). Os campos que já existiam (`origem: 'Social Selling'`
em Lead, `canal: 'social'` em ação de jornada) foram mantidos — são só
classificação, não a tela descartada.

### Comunidade — pronto (26/08/2026)

Cronograma de conteúdos/ações do grupo de WhatsApp e do Instagram
(`state.captacao.comunidade`, array plano — sem motor de jornada, sem
"uma pessoa = um registro", é só uma agenda de itens datados cadastrados
um a um, sem recorrência automática).

- **Modelo de cada item**: canal (`whatsapp`|`instagram`) → tipo dependente
  do canal (WhatsApp: Conteúdo/Post, Desafio interno, Ação presencial —
  Instagram: Reels, Carrossel), data, descrição livre, concluído. Tipos são
  **fixos** (não editáveis pelo usuário, diferente de `parceriaTipos`) —
  confirmado explicitamente, só 5 tipos no total, sem necessidade de criar
  novos na hora.
- **Duas visualizações com toggle**: Lista (agrupada por
  Atrasado/Hoje/Esta semana/Próximos, mesmo padrão da Agenda de Captação,
  com filtro por canal e seção "Mostrar concluídos") e Calendário (grade do
  mês, bolinha colorida por item no dia, clique abre painel do dia com
  "+ Adicionar"). Pedido explícito do usuário — não escolheu um dos dois,
  quis os dois.
- **Entra na Agenda de Captação** junto com Leads e Parcerias, num bloco
  próprio por faixa de prazo (não agrupado por "pessoa", já que Comunidade
  não tem pessoa) — concluir/editar/excluir na Agenda reflete no mesmo
  registro (`bindComunidadeItemActionsIn`, função compartilhada entre a
  aba própria e a Agenda).
- Testado ponta a ponta com o app inteiro renderizado (desktop e mobile
  375px real, com screenshot) — criar item WhatsApp/Instagram, tipo mudando
  por canal, filtro, concluir pela Comunidade e pela Agenda, navegação de
  mês, seleção de dia com prefill de data, exclusão com confirmação — zero
  erro de console, zero overflow horizontal no mobile.

### Visão Geral — indicadores — pronto (26/08/2026)

Última etapa do roteiro da Captação. **Atualizado no mesmo dia**: os
indicadores ganharam seletor de mês próprio (`state.indicadoresMes`,
independente de `state.competencia` — decisão explícita do usuário pra não
misturar com o filtro de Leads/Pacientes) e um modo "Ano"
(`state.indicadoresView`, ver subseção própria abaixo). O texto original
desta seção (comparação sempre mês atual × anterior, `addMonthsToKey(mes,
-1)`) ainda descreve o modo "Mês a mês" — só o campo de referência do mês
mudou de `state.competencia` pra `state.indicadoresMes`.

- **Card Leads**: Entraram no mês (`criadoEm`) com detalhamento por origem
  (Indicação/Social Selling/Parceria/Anúncio/Orgânico/Outro) · Conversas
  iniciadas (`dataConversa`) · Converteram (`etapa==='fechado' &&
  dataFinalizado` no mês) com taxa de conversão (Converteram ÷ Entraram, em
  %) · Sem avanço (`etapa==='sem-avanco' && dataFinalizado` no mês).
  **Confirmado com o usuário**: Converteram/Sem avanço contam no mês em que
  FECHARAM, não no mês em que entraram — são cohorts diferentes de propósito
  (um lead pode entrar em julho e fechar em agosto).
- **Card Parcerias**: Novas parcerias no mês (`criadoEm`) · Ações de
  jornada de parceria concluídas no mês (somando todas as parcerias) como
  proxy de "nutrição". **Decisão explícita**: mostrar só o número bruto,
  sem rotular como "saudável/não saudável" — isso exigiria inventar um
  limiar que ninguém definiu (nunca fazer isso sem pedido explícito).
- **Sem card próprio de Indicações**: o detalhamento por origem do card de
  Leads já cobre isso (mostra "Indicação: X"). O usuário cogitou uma
  automação maior (ligar o cadastro de Lead ao placar formal de
  Indicações) mas isso ficou anotado como tarefa separada, fora do escopo
  desta etapa — ver task_4e06ccf9 (chip spawnado 26/08/2026, ainda não
  iniciado; se já tiver sido feito, esta nota está desatualizada).
- **Datas do Lead agora editáveis** (pedido explícito do usuário, pra
  poder cadastrar leads antigos/históricos com a data real, não a de hoje):
  `criadoEm` (data de entrada), `dataConversa` (novo campo — grava sozinho
  na primeira vez que a etapa sai de "Novo"), `dataFinalizado` (já existia,
  grava sozinho ao virar Fechado/Sem avanço). Os três têm auto-preenchimento
  ao vivo no formulário (listener no `#l_etapa`) mas são 100% editáveis —
  automação por padrão, correção manual sempre possível. `mesFinalizado`
  (usado pra visibilidade no Kanban por mês) passou a ser derivado de
  `dataFinalizado.slice(0,7)` no fluxo do formulário, em vez de sempre usar
  `state.competencia` — mais preciso pra backfill de leads antigos. O
  drag-and-drop do Kanban (`moverLeadParaEtapa`) não foi tocado, continua
  como estava.
- Testado com dados fake variados (dois meses, várias origens, parcerias
  com ações concluídas) — cada número validado manualmente contra o
  esperado, incluindo o efeito de editar `dataFinalizado` pra um mês
  anterior e ver os indicadores recalcularem. Mobile 375px validado via
  técnica de iframe (ver §2, metodologia de teste) depois que a emulação
  de viewport do painel de teste ficou instável numa sessão — encontrou e
  corrigiu um bug real: os blocos de estatística (Conversas
  iniciadas/Converteram/Sem avanço) empilhavam um por linha em vez de
  ficar lado a lado por falta de `min-width` nos itens do flex — corrigido
  com `flex:1 1 128px;min-width:128px`.

### Visão Geral — gráficos, seletor de mês e modo Ano (26/08/2026)

Pedido do usuário pra deixar os indicadores mais visuais (os números
sozinhos "ficaram muito baseados em números e pouco visuais"). **Nada dos
cálculos existentes foi alterado** — os gráficos só desenham em cima de
`leadsStatsDoMes`/`parceriasStatsDoMes`, sem lógica paralela.

- **Gráfico de barras mês atual × anterior** (`indComparisonChartHtml`):
  reaproveita o mesmo truque visual do `.monthly-trend-fill` do Dashboard
  — 1 cor só (`--primary`), opacidade cheia pro mês atual e reduzida
  (`.4`) pro anterior, em vez de duas cores diferentes. Um pra Leads (4
  métricas), outro pra Parcerias (2 métricas), dentro dos cards que já
  existiam.
- **Funil de Conversão de Leads** (`indFunnelHtml`): 3 barras decrescentes
  (Entraram → Conversas iniciadas → Converteram), com % de retenção entre
  etapas. **Importante**: os 3 números vêm de datas diferentes por
  desenho (criadoEm/dataConversa/dataFinalizado), então não é
  necessariamente o mesmo grupo de pessoas de ponta a ponta (um lead pode
  ter "convertido" esse mês tendo "entrado" num mês anterior) — o rótulo
  do drop usa "% da etapa anterior" (não "% que avançou") de propósito,
  pra não alegar um funil de coorte estrito que os dados não garantem.
- **Seletor de mês próprio da Visão Geral** (`state.indicadoresMes`,
  `indicadoresMesSelect`): independente de `state.competencia`. Decisão
  explícita do usuário — trocar o mês aqui não deve mexer em Leads/
  Pacientes. Sempre abre no mês atual comparando com o anterior por
  padrão (`state.indicadoresMes` inicializado com `getCurrentMonthKey()`
  na primeira renderização).
- **Toggle "Mês a mês" / "Ano"** (`state.indicadoresView`): no modo Ano
  (`captacaoIndicadoresAnoHtml`), mostra o acumulado de Janeiro até o mês
  atual (`monthsYTD()`, ano sempre calculado via `new Date().getFullYear()`
  — nunca hardcoded 2026) via `leadsStatsAcumulado`/
  `parceriasStatsAcumulado` (somam os mesmos `leadsStatsDoMes`/
  `parceriasStatsDoMes` mês a mês, sem recalcular nada do zero), mais um
  gráfico com todos os meses do ano lado a lado por métrica
  (`indYearMetricsGridHtml`/`indYearTrendChartHtml` — visual idêntico ao
  `monthlyTrendChartHtml` do Dashboard, mas **sem** o clique de
  drill-down: os botões de drill do Dashboard (`data-trend-drill-*`) só
  têm handler quando a aba Dashboard está montada, então reaproveitar o
  componente original teria deixado botões "mortos" na Visão Geral — por
  isso existe uma versão própria, não interativa, com as mesmas classes
  CSS). Modo Ano não compara com período anterior (não existe 2025 com
  dados nesse CRM ainda).
- Testado: seletor de mês trocando sem afetar a competência de Leads
  (conferido nos dois sentidos), modo Ano com soma manual conferida mês a
  mês contra o resultado, mobile 375px real (iframe) e desktop nos dois
  modos, zero erro de console, zero regressão em Leads/Agenda/Dashboard.

---

## 13. Polimentos de Sidebar, Leads e Pacientes (27-28/08/2026)

Sequência de pedidos pequenos e pontuais, cada um implementado, testado
(desktop + mobile 375px) e publicado isoladamente, sem afetar os outros.

### Botão de recolher/expandir a sidebar (commit `163bf5e`)

Reposicionado de dentro da sidebar pra uma aba fixa grudada na borda
(`.sidebar-edge-toggle`), com seta `‹`/`›` conforme o estado, funcionando
igual em desktop (`sidebarCollapsed`) e mobile (`drawer-open`).
**Bug encontrado e corrigido nesta mesma rodada**: a regra
`.sidebar.collapsed ~ .sidebar-edge-toggle{left:62px;}` não estava só
dentro do media query de desktop, então vazava pro mobile quando
`sidebarCollapsed` ficava `true` (de um toggle anterior em contexto
desktop) enquanto `drawer-open` estava `false` — corrigido com um override
dentro de `@media(max-width:600px)` que força `left:0` sempre, deixando só
`.drawer-open` valer no mobile.

### Menu Captação recolhido por padrão + confirmação no modal de Lead (commit `c22bf17`)

- O grupo "Captação" da sidebar agora **abre recolhido por padrão** — só
  expande/recolhe pelo próprio clique nele, não pela navegação entre
  sub-abas.
- Modal de **Editar/Novo Lead** ganhou a mesma proteção de "tem certeza que
  quer sair sem salvar?" que o modal de Editar Paciente já tinha —
  reaproveitando a lógica/diálogo existente, não uma nova implementação.

### Lead Fechado → cadastro de Paciente pré-preenchido (commit `8d1baad`)

**Redesenho de um comportamento que já existia** (`criarPacienteDoLead`
criava o paciente sozinho, em segundo plano, silenciosamente, assim que o
Lead virava "Fechado"). O usuário não queria isso — quis revisar/completar
os dados antes de o paciente existir de verdade. Novo fluxo
(`abrirCadastroPacienteDoLead(lead)`):

- Ao mover um Lead pra "Fechado" (Kanban drag-and-drop `moverLeadParaEtapa`
  ou salvar o modal do Lead na etapa Fechado), abre o formulário real de
  **Novo Paciente**, pré-preenchido com nome/WhatsApp/Instagram do Lead.
- O paciente só é criado de verdade quando o usuário clica **Salvar** no
  formulário — não existe mais criação silenciosa.
- Se o usuário fechar/cancelar o formulário sem salvar, o Lead continua
  "Fechado" mas sem paciente vinculado — um banner no modal do Lead
  (`leadCompletarPacienteBtn`, terceiro estado do banner "vínculo") oferece
  **retomar** o cadastro depois, a qualquer momento.
- Ao salvar, o handler de salvar Paciente lê `state.leadParaConverter` e
  vincula os dois registros (`patient.leadId` / `lead.pacienteId`), com um
  toast de sucesso próprio.
- **Bug pré-existente encontrado e corrigido durante o teste desta feature**
  (não causado por ela): o botão "Abrir o cadastro" do Lead chamava
  `openProfile(pid)`, função que não existe — corrigido pra
  `openProfileModal(pid)`. Reportado como correção bônus por estar
  diretamente na cadeia testada.

### Ícones reais de WhatsApp/Instagram (commit `e58ebd6`)

Emojis 💬/📷 trocados por ícones SVG reais da marca (`whatsappIcon()` /
`instagramIcon()`) em **todo lugar clicável como link**: cards de Lead,
modal de Lead, modal de Parceria, Agenda de Captação, telefone no Perfil
do Paciente. **Não trocado** em rótulos puros de categoria/tipo (onde o
emoji só identifica um canal, sem ser link) — distinção pedida
explicitamente pelo usuário.
**Falso alarme já resolvido**: o usuário reportou que os ícones "não
estavam no ar" — era confusão dele mesmo (cache/aba antiga); confirmado
via `gh api`/`curl` direto no site publicado que os ícones já estavam lá.

### Aba Pacientes: estados padrão invertidos (commit `e4de626`)

Dentro da aba Pacientes: a seção **Visão Geral** (tabela semanal de
Engajamento/Check-in) agora abre **expandida** por padrão, e a seção
**Pacientes** (tabela principal de cadastro) agora abre **recolhida** por
padrão — inverteu o que era antes. Só o estado inicial de abertura mudou,
nenhuma lógica de filtro/busca/conteúdo das duas seções foi tocada.

---

## 14. Financeiro (commit `3b5eab0`, 28/08/2026)

Aba nova, item de topo próprio na sidebar (logo abaixo de Captação, não
dentro dela). Planejada com o usuário numa fase explícita de "não
implemente ainda" antes de codar, com decisões de negócio confirmadas via
`AskUserQuestion` antes de escrever qualquer linha.

### Modelo de dados (`crmData/financeiro`, mesmo padrão de `captacao`)

```
financeiro = {
  lancamentos: [ {
    id, tipo: 'entrada' | 'saida',
    categoria,           // lista editável, própria (não reaproveita parceriaTipos)
    descricao,
    data,
    formaPagamento,      // lista editável
    valorBruto, valorLiquido,   // digitados os DOIS manualmente, por lançamento
    pacienteId            // opcional, vínculo informativo, não obrigatório
  } ]
}
```

### Decisões de negócio confirmadas com o usuário

- **Bruto e líquido são digitados manualmente por lançamento**, não
  calculados automaticamente por uma taxa fixa (%) — decisão explícita:
  taxas de maquininha/plataforma variam por lançamento real, uma % fixa
  erraria.
- **Categorias e formas de pagamento são listas editáveis** (mesmo padrão
  de `parceriaTipos`: select + "criar nova" na hora), não fixas.
- Comparação mês a mês (gráficos, mesmo padrão visual dos gráficos da
  Visão Geral da Captação — ver §12) e seletor de mês **independente** dos
  outros seletores do CRM (`state.financeiroMes`), com toggle **Mês/Ano**
  igual ao da Visão Geral.
- Tabela de lançamentos filtrável/buscável (tipo, categoria, forma de
  pagamento, busca por texto) e recolhível
  (`state.financeiroTableCollapsed`).
- Componentes de gráfico genéricos já existentes (`indComparisonChartHtml`,
  `indYearTrendChartHtml`, `indYearMetricsGridHtml`, `deltaLabelHtml`)
  foram **estendidos com um parâmetro `formatFn` opcional** pra suportar
  formatação de moeda sem quebrar os usos antigos (não-monetários) —
  retrocompatível, não duplicou os componentes. `deltaLabelHtml` também
  ganhou uma opção `invertido` pra métricas onde "subir" é ruim (ex:
  saídas).
- Nova função utilitária `formatMoney(v)` (perto de `esc`/`clamp`).
- Testado ponta a ponta com o app inteiro renderizado, dados fake variados
  (entradas/saídas em dois meses, categorias diferentes), desktop e mobile
  375px real — publicado.

---

## 15. Modo Escuro / Tema (commit `7ffeafb`, 28/08/2026)

Alternância clara/escura completa, pedida com especificação detalhada de
posição e persistência pelo usuário (com duas imagens de referência de um
switch sol/lua em pílula).

### Requisitos confirmados pelo usuário (não renegociar sem pedir)

- **Não fica escondido em Configurações** — botão **sempre visível**.
- **Posição fixa**: canto superior direito da **tela** (`position:fixed`),
  não rola com a página, não é por aba, não esbarra em nenhum outro botão
  de nível de página. No celular, fica **dentro da barra preta do topo**
  (a mesma que mostra "Angelo Garcia CRM").
  Mesmo local sempre, clicando em qualquer tela do CRM.
- **Ícone**: pílula sol/lua, conforme as duas imagens de referência
  enviadas (claro = sol em destaque; escuro = lua em destaque).
- **Persistência**: `localStorage`, guarda só a **última escolha**
  (sobrevive a reload e a reabrir o CRM). Explicitamente **não é o mesmo
  mecanismo** usado pra lembrar o estado de recolher/expandir a sidebar
  (aquilo não persiste entre sessões, o tema sim).
- **Preservar a identidade visual** — cores de marca/destaque (ex:
  laranja de "ficha vigente", azul de "Atual", vermelho de risco/vencido)
  continuam as mesmas nos dois modos. É uma versão escura literal do
  mesmo design, **não um redesenho**.

### Arquitetura de cores (verificada antes de implementar, por pedido explícito)

- Bloco `:root{...}` no `<style>` já centralizava as cores em variáveis
  CSS — base reaproveitada, sem duplicar sistema de cores.
- Modo escuro implementado como bloco de override
  `html[data-theme="dark"]{...}` logo depois do `:root`, redefinindo as
  mesmas variáveis (não uma folha de estilo paralela).
- **Estado do tema não vive em `state`** (não é dado de negócio) — vive só
  no atributo `data-theme` do `<html>` + `localStorage`
  (`THEME_STORAGE_KEY`). Funções novas: `getTheme()`, `applyTheme(theme)`,
  `toggleTheme()`, `themeToggleHtml()` (perto de `instagramIcon()`).

### Bugs encontrados e corrigidos durante a auditoria de cores (antes de virarem bug visível)

- **`--white` tinha dois sentidos misturados**: ~44 usos como
  `background:var(--white)` significando "superfície/cartão" (esses viram
  `var(--surface)` no escuro) contra 3 usos como cor de contraste literal
  (ex: `.jornada-cal-cell.selected .jornada-cal-dot`, um ponto branco
  dentro de uma célula já colorida com a cor primária — esse **continua**
  `var(--white)` mesmo no escuro). Um `sed` em massa trocando tudo
  corrompeu momentaneamente esse caso; corrigido manualmente antes de
  seguir.
- **Substituições em massa de cor hardcoded (`#F4F5F7`, `#FAFAFA` etc.)
  quase reescreveram as próprias definições de variável** em `:root`
  (ex: `--bg:#F4F5F7` virando `--bg:var(--bg)`, auto-referência inválida),
  já que a definição contém o mesmo hex usado nos lugares que a
  referenciam. Corrigido restaurando os valores literais nas linhas de
  definição; substituições seguintes passaram a usar padrões com prefixo
  (ex: `border-color:#FCA5A5` em vez do hex solto) especificamente pra não
  tocar `:root` de novo.
- **`.meta-box` tinha contraste só pra modo claro**: `border`/`color`
  hardcoded (`#FDBA74`/`#9A3412`) mais dois `style` inline em botões
  gerados via JS. Corrigido com variáveis novas `--meta-border`/
  `--meta-text` e removendo os inline styles pra a classe CSS valer.

### Superfícies cobertas (testadas em ambos os modos, desktop + mobile 375px)

Fundos, sidebar, cards, texto, campos de formulário, modais, tabelas,
gráficos, menus/popovers de filtro, botões — em todas as abas (Pacientes,
Dashboard, Jornada, Captação completa, Financeiro).

---

## 16. Ícone da logo pra "adicionar à tela de início" (PWA) — CONCLUÍDO 28/08/2026

- **Pedido**: usar a logomarca já usada no CRM (`LOGO_DATA_URI`, PNG
  169×169 base64 embutido, usado em `.login-logo` e `.logo-box`) como
  ícone quando o CRM for adicionado à tela de início do celular
  (iOS/Android).
- **Bloqueio anterior** (colar direto no chat não gera arquivo acessível)
  foi contornado: um arquivo `logo.png` (mesma imagem, 169×169) de uma
  tentativa anterior tinha ficado salvo no diretório de scratchpad de uma
  sessão passada e foi localizado e reaproveitado. O usuário confirmou
  que essa é a melhor resolução que ele tem disponível — ciente de que o
  ícone final não é nítido em telas grandes por ser upscale de uma imagem
  pequena.
- **O que foi implementado**:
  - `icons/icon-192.png`, `icons/icon-512.png`, `icons/apple-touch-icon.png`
    (180×180), `icons/favicon-32.png`, `icons/favicon-16.png` — todos
    gerados via upscale bicúbico (PowerShell `System.Drawing`) a partir da
    logo 169×169 existente.
  - `manifest.json` na raiz do projeto (name "AGCentral CRM", theme_color
    `#EA580C` igual ao `--primary` do CRM, display `standalone`).
  - `<head>` do `index.html` recebeu `<link rel="manifest">`, ícones de
    favicon/apple-touch-icon e metas `theme-color` /
    `apple-mobile-web-app-*`.
  - **Nada dentro do CRM em si foi alterado** (login, `.logo-box`,
    `LOGO_DATA_URI` continuam como estavam) — só arquivos novos e o
    `<head>`.
- Testado localmente (servidor estático via `.claude/launch.json`
  temporário, removido depois): manifest e todos os ícones respondem 200
  `image/png`/`application/json`, sem erros de console, testado em
  desktop e mobile 375px.
- **Se o Ângelo mandar futuramente uma versão em alta resolução de
  verdade**, é só regenerar os arquivos em `icons/` a partir dela
  (mesmo processo de upscale, ou direto se já vier grande) — não precisa
  reabrir manifest/head, só substituir os PNGs.
- **Ajuste 28/08/2026**: o fundo transparente ao redor do círculo gerava
  fundo branco no ícone (padrão de várias telas/OS pra PNG transparente).
  Ícones regenerados com fundo **preto** sólido (composto na hora do
  upscale). `manifest.json` `background_color` também mudado de `#ffffff`
  pra `#000000` (cor da splash screen ao abrir o PWA).

---

## 17. Dúvidas / decisões em aberto pra revisitar

- **Comissão de Parceria**: não definida. Perguntar antes de qualquer coisa
  relacionada a valor monetário de parceria.
- **NPS tracking**: cogitado bem no início (inspirado na planilha original),
  nunca pedido de verdade — não construir sem pedido explícito.
- Doc antigo de deploy (memória `reference-crm-deployment`) menciona
  localStorage como base de dados — **está desatualizado**, hoje é Firebase
  (ver §2). Se reler memórias antigas, desconfiar de qualquer menção a
  localStorage como fonte de dados viva.

---

## 18. Histórico condensado (linha do tempo por marcos, não exaustivo)

Pra detalhe fino de qualquer marco específico, `git log --oneline` no repo
tem a lista completa e datada de commits — cada mensagem já é descritiva o
suficiente pra entender o que mudou. Marcos grandes, em ordem:

1. CRM inicial (cadastro, fichas de treino/dieta) — localStorage.
2. Dashboard com KPIs calculados, Pacientes em Risco, Aniversariantes,
   Inativos, filtros por coluna.
3. Jornada do Paciente — 3 reconstruções sucessivas até chegar no formato
   atual (Kanban por paciente, arquivo estilo Trello, modelos editáveis,
   seleção de jornada independente de Plano/Serviço).
4. WhatsApp/e-mail/nascimento no cadastro, aniversariantes.
5. Autenticação de dois fatores (TOTP).
6. **Migração completa pra Firebase** (Firestore + Auth) — saiu de
   localStorage.
7. Ficha de dieta: g/kg, distribuição de macros, ciclo de carboidrato,
   calorias/refeição livre.
8. Adaptação mobile completa (celular vira layout de cartões).
9. Plano quinzenal pra "só Treino"; depois planos Essencial (mensal, sem
   engajamento).
10. Correções de peso (slot livre, merge ao salvar, Enter pra salvar,
    paginação, excluir com confirmação).
11. Sidebar recolhível + grupo Captação criado (placeholders).
12. **Captação**: Leads → Jornada de Lead → Agenda → Indicações →
    **Parcerias** → Comunidade → Visão Geral com indicadores/gráficos (nesta
    ordem, cada etapa "entrando no ar funcionando" antes da próxima).
    Social Selling cogitado e descartado no meio do caminho (§12).
13. Vários polimentos visuais e de UX ao longo de todo o processo (bordas de
    destaque, cores de badge, remoção de textos redundantes, busca
    flexível, correções de clique duplo).
14. Botão de recolher/expandir a sidebar reposicionado como aba fixa na
    borda (‹/›); menu Captação passou a abrir recolhido por padrão; modal de
    Lead ganhou confirmação ao tentar sair sem salvar (mesma lógica já usada
    em Editar Paciente) — ver §13.
15. **Lead Fechado abre automaticamente o cadastro de Novo Paciente
    pré-preenchido** (não cria mais o paciente sozinho em segundo plano) —
    ver §13.
16. Emojis de WhatsApp/Instagram trocados por ícones SVG reais da marca em
    todo lugar clicável (cards de Lead, modal de Lead, modal de Parceria,
    Agenda de Captação, telefone do Perfil do Paciente) — ver §13.
17. Aba Pacientes: estado padrão de abertura invertido — Visão Geral
    (Engajamento/Check-in) abre expandida, tabela de Pacientes abre
    recolhida — ver §13.
18. **Nova aba Financeiro**: entradas/saídas, bruto/líquido por lançamento,
    categorias editáveis, forma de pagamento, comparação mês a mês,
    seletor de mês independente, toggle Mês/Ano — ver §14.
19. **Modo escuro completo**: alternância sol/lua fixa no canto superior
    direito, aplicado em todo o CRM preservando as cores de marca — ver §15.

---

## 19. Listagem de "Pacientes" removida — Dashboard "Pacientes Ativos" virou a lista principal (28/08/2026)

A aba **Pacientes** tinha uma listagem própria (Nome/Plano/Prioridade/Status +
botões Ver/Editar/Excluir) redundante com o card "Pacientes Ativos" do
Dashboard. Removida a pedido do Ângelo — dentro de "Pacientes" agora só
existem **Visão Geral** e **Material Pós-Consulta Pendente** (mais o toolbar
com Competência, + Novo Paciente, Exportar, Importar — tudo preservado,
nada dessas ações dependia da listagem removida).

- O card **"Pacientes Ativos"** do Dashboard, ao ser clicado, agora abre a
  tabela principal de pacientes ativos com busca por nome, ordenação por
  Nome e Vencimento, e filtro por Plano/Prioridade/Status/Status Consulta —
  reaproveitando 100% o motor antigo (`filteredPatients()`, `comparePatients`,
  `filterThHtml`/`applyFilterSelection`, os mesmos `state.sortBy` /
  `state.sortDir` / `state.planoFilter` / `state.prioridadeFilter` /
  `state.statusFilter` que a listagem antiga já usava — ficaram "livres" pra
  reaproveitar assim que a listagem foi removida). Novo campo
  `state.consultaFilter` pro filtro de Status Consulta (Em dia/Próximo/
  Atrasado/Sem data), que essa tabela não tinha antes.
- **Sem botões de Ver/Editar/Excluir** nessa tabela (pedido explícito) — o
  nome do paciente é clicável e abre o perfil, onde editar/excluir já
  existem.
- **Regra de ordenação por Vencimento**: crescente = quem vence primeiro
  aparece primeiro (data mais próxima no topo); clique de novo inverte.
- **Regra do filtro de Status Consulta** (definida pelo Ângelo nessa
  conversa): ao selecionar um status de consulta específico (ex: "Próximo"),
  a lista SEMPRE ordena por urgência — menos dias até a consulta primeiro
  (ex: consulta em 3 dias antes de consulta em 5 dias), independente da
  coluna de ordenação (Nome/Vencimento) que estava ativa antes. Só passa a
  valer enquanto o filtro de Status Consulta não for "Todos".
- Funções/estado removidos por ficarem órfãos: `patientRowTemplate`,
  `renderPatientRows`, `refreshPatientsTable`, `bindRowActions`,
  `MAIN_TABLE_FILTER_KEYS`. `dashboardFilterPatients`/`dashboardFilterRows`
  continuam existindo e intactos pros outros cards (Vencendo, Consulta
  Próxima, Renovação Próxima/Antecipada, Inativos, Aniversariantes,
  Fichas de Treino) — só "Pacientes Ativos" ganhou a tabela nova.

---

## 20. Paginação genérica de 10 por página (28/08/2026)

Reaproveitada a mesma lógica/visual do paginador do histórico de peso
(`.peso-history-pager`, 5 por página — **esse continua intocado**) numa
versão genérica com tamanho configurável, em `paginateList(list, pageKey,
pageSize)` + `listPagerHtml(pageKey, page, totalPages)` +
`listPagerGoPrev`/`listPagerGoNext` ([index.html](index.html)). Cada lista
paginada guarda sua página atual em `state.listPage[pageKey]`, sempre
reclampada pro intervalo válido a cada render — a mesma auto-correção que
já existia só pro peso, então filtro/busca/troca de mês nunca deixam a
página "presa" vazia.

Aplicado com **10 por página** em:
- **Dashboard > Pacientes em Risco** (`pageKey: 'risco'`) — o número no
  título da seção continua sendo o total real, não o da página.
- **Dashboard > Acesso Rápido**, cada bloco com paginação independente:
  Sem Atualização Recente Treino (`qaTreino`), Vencimentos (`qaVenc`), Sem
  Atualização Recente Dieta (`qaDieta`), Sem Consulta Marcada
  (`qaConsulta`), Sem Vigência (`qaVigencia`), Resumo de Entrega de
  Paciente (`qaResumoEntrega`).
- **Pacientes > Visão Geral** (`pageKey: 'overview'`) — pager num
  `<div id="overviewPagerWrap">` próprio, atualizado junto com o tbody
  (`#overviewTableBody`) em `refreshOverviewTable()` sempre que busca,
  filtro (Status Consulta/Média), ordenação por Nome ou troca de
  competência mudam os resultados.
- As funções de linhas do Acesso Rápido (`semAtualizacaoRows`,
  `vencimentosQuickRows`, `semConsultaMarcadaRows`, `semVigenciaRows`,
  `resumoEntregaRows`) passaram a retornar `{ rowsHtml, pagerHtml }` em vez
  de só a string das linhas — único jeito de expor a paginação sem duplicar
  a lógica de busca/ordenação que cada uma já tinha.

---

## 21. Comunidade e Instagram viraram duas abas separadas (29/08/2026)

Até aqui, "Comunidade" era uma aba só cobrindo WhatsApp **e** Instagram
juntos (um array `state.captacao.comunidade`, diferenciado por um campo
`canal`). A pedido do Ângelo, viraram **duas abas separadas** dentro de
Captação — Instagram logo abaixo de Comunidade no menu — porque ficava
tudo misturado na mesma tela.

- **Duas listas de dados de verdade**, não só duas telas filtrando a
  mesma lista: `state.captacao.comunidade` (só WhatsApp, formato/nome
  inalterado — nada migrou de lugar pra ela) e `state.captacao.instagram`
  (nova, só itens de Instagram). Decisão explícita do Ângelo — a
  alternativa mais simples (mesma lista, telas filtradas) foi oferecida e
  recusada.
- **Migração automática e idempotente** em `normalizeCaptacao()`: qualquer
  item com `canal:'instagram'` que ainda esteja dentro de `comunidade`
  (dado antigo, de antes dessa mudança, ou de um backup exportado
  antes e importado depois) migra pra `instagram` toda vez que os dados
  carregam — não é uma migração "de uma vez só". Isso cobre tanto o
  primeiro carregamento pós-mudança quanto a importação futura de um JSON
  exportado num CRM antigo.
- **Motor único, reaproveitado pelas duas** (evita duplicar ~300 linhas):
  `CRONOGRAMA_CFG` guarda a config de cada uma (array, canal, título,
  tipos), e as funções genéricas (`cronogramaTemplate`,
  `cronogramaListaHtml`, `cronogramaCalendarioHtml`, `cronogramaModalHtml`,
  `bindCronogramaEvents` etc.) recebem essa config como parâmetro.
  `comunidadeTemplate()`/`instagramTemplate()` e afins são só wrappers
  finos chamando a versão genérica com a config certa.
- **Sem seletor de Canal no formulário nem filtro na tela** — antes cada
  item escolhia o canal manualmente; agora isso é implícito por qual aba
  você está usando, então esse campo desapareceu do modal (só sobrou
  Tipo/Data/Descrição) e o filtro "Todos/WhatsApp/Instagram" da lista
  também saiu (não faz mais sentido com listas já separadas).
- **Agenda de Captação**: antes tinha um bloco só "X itens de Comunidade"
  misturando os dois canais; agora são **dois blocos separados**
  ("X itens de Comunidade" e "X itens de Instagram") por faixa de prazo,
  cada um com suas próprias ações de concluir/editar/excluir — decisão
  explícita do Ângelo (a alternativa de tirar Instagram da Agenda foi
  oferecida e recusada).
- `bindCronogramaItemActionsIn(root, onChange)` (ex-
  `bindComunidadeItemActionsIn`) agora reconhece sozinha a qual das duas
  listas cada botão pertence (a chave vem embutida no atributo, ex:
  `data-cron-done="instagram:12"`), então uma chamada só já cobre os dois
  blocos simultâneos da Agenda.
- Testado com dado migrado de um formato antigo simulado (lista mista),
  desktop e mobile 375px: separação da migração, lista/calendário/modal
  das duas abas, concluir/editar/excluir isolado (não vaza pra lista
  errada), Agenda com os dois blocos — zero erro de console.

---

## 22. Dashboard "Atenção de hoje" + saída do Material Pós-Consulta (23/09/2026)

Fila única no topo do Dashboard: cada paciente ativo aparece **uma vez**, com
todos os motivos na mesma linha, ação sugerida curta e "Ver perfil". Os
indicadores antigos (KPIs, Fichas, Risco, Comparação, Acesso Rápido,
Competência) continuam iguais, dentro de "Outros indicadores e listas",
recolhido por padrão. Código: bloco `atencao*` logo antes de
`dashboardTemplate()`.

**Categorias** (a do paciente é a mais alta entre os motivos dele):
- **Atenção**: check-in não enviado; engajamento baixo; treino vencido;
  "Agendar retorno" (consulta passou); sem consulta marcada; check-in mensal
  do Essencial atrasado (ciclo de 30 dias — ver §23).
- **Preparar**: consulta em até 7 dias; treino vence em até 15 dias;
  "Preparar renovação" = consulta em até 7 dias, dentro da janela de
  renovação (≤40 dias) e antes do vencimento. Marca "hoje" quando é hoje.
- **Observar**: engajamento em recuperação (anterior < 7, última ≥ 7) ou
  queda de 9-10 para 7-8.
- Ordem: Atenção por nº de motivos e dias de atraso; Preparar pela data
  mais próxima; marcados vão pro fim da categoria, atenuados.

**Regras de negócio confirmadas pelo Ângelo nesta conversa:**
- **Nota 0 de engajamento é nota real**: semana sem interação relevante no
  WhatsApp. Campo vazio (`null`) nunca vira 0 (nenhuma entrada do CRM grava
  0 sozinha — verificado).
- Engajamento em Atenção quando a **última nota < 7** (corte vermelho).
  Usa última nota + anterior; média do mês só como contexto.
- **Check-in semanal**: prazo sexta ou sábado; a partir de domingo, sem
  check-in = não enviado → Atenção. (A janela sexta→segunda de
  `weekIndexForDate` continua valendo pra *atribuir* envio atrasado à semana.)
- **Quinzenal (só Treino)** não tem dia fixo: conta a partir do último
  check-in recebido (ou do início do plano). Atenção após **16 dias** (14 +
  folga). **Essencial** mudou pro ciclo de 30 dias do Treino IO — ver §23.
- A data do check-in é a **do envio, nunca a do registro no CRM**. O CRM só
  guarda a semana, então: usa `meses[mes].checkinData[i]` se alguma
  integração gravar; senão aproxima pela sexta da semana (quinzenal).
  **Decisão do Ângelo (23/09/2026)**: quinzenal e Essencial ficam com
  preenchimento manual — ele vai criar uma skill pra preencher. O servidor
  (`syncCheckins`) NÃO foi alterado pra gravar `checkinData`; o CRM só lê
  esse campo se algum dia ele existir.
- **Consulta**: status "Atrasado" renomeado pra **"Agendar retorno"** (com
  os dias entre parênteses), no badge e nos filtros — regra inalterada.
  Limitação conhecida (já existia no "Atrasado"): a sincronização do Google
  Agenda só recalcula a data quando um evento muda, então no dia seguinte a
  uma consulta pode aparecer "Agendar retorno" mesmo com retorno já marcado.

**Quadradinho do dia** (sem texto visível): só registra "já olhei hoje".
Salvo por usuário em `crmData/atencaoHoje_<uid>` (+ cópia em localStorage),
com a data do dia; em outro dia tudo volta desmarcado (inclusive se o CRM
ficou fechado; com o CRM aberto, um timer de 1 min re-renderiza na virada).
Guarda as chaves dos motivos de Atenção no momento da marca: se surgir motivo
de Atenção novo no mesmo dia, desmarca sozinho. Nunca altera paciente.

**Material Pós-Consulta**: removido do Dashboard/aba Pacientes/Perfil/
formulário a pedido (processo não é mais usado). O campo `materialPos`
continua gravado nos pacientes antigos (salvar o formulário não apaga).

Testado com 16 pacientes fictícios e relógio simulado (app inteiro, Firebase
falso): vários motivos numa linha, marcar/desmarcar, persistência no reload
e em "outro aparelho", novo motivo desmarcando, resolver um motivo mantendo
os outros, virada da meia-noite aberta e fechada, consulta remarcada,
Essencial ignorando engajamento, recuperação 4→0→9 em Observar, mobile
375px, modo escuro, zero erro de console.

---

## 23. Fotos, medidas e check-in mensal do Essencial por ciclo de 30 dias (23/09/2026)

**Premium** (Avulso/Trimestral/Semestral/Anual): check-ins semanais/quinzenais
continuam iguais. Novos campos no paciente `ultimasFotos` e `ultimasMedidas`
(datas), mostrados no Perfil em "Fotos e Medidas" (data + "há N dias"). Fotos
prioritárias, medidas opcionais. **Sem alerta no Dashboard** pra fotos do
Premium — cadência de fotos do Premium não foi definida (não inventar).

**Essencial** (hoje só o Gabriel Salles): o check-in mensal = fotos +
"Formulário de atualização (Coach Completo)" no ciclo de 30 dias do Treino IO;
"Medidas em jejum" opcionais. Campos: `ultimasFotos`, `ultimoFormulario`,
`ultimasMedidas`, `essencialProximoCheckin` (data programada no Treino IO,
"Atualizações programadas"). Lógica em `essencialCicloStatus(p)`:
- Prazo = `essencialProximoCheckin`; sem ele, 30 dias após o último check-in
  completo (fotos e formulário até 30 dias um do outro). Nunca 1º/último dia
  do mês.
- Janela do ciclo = (prazo − 30, hoje]. Fotos + formulário na janela →
  **Recebido** (+ "· sem medidas" se não houver medidas na janela). Ciclo atual
  ainda antes do prazo e o anterior completo → também "Recebido" (do anterior).
- Faltando algo e passou prazo + 3 dias → **Atrasado** ("falta fotos" /
  "falta formulário" / "faltam fotos e formulário") → Dashboard "Atenção de
  hoje" com "Pedir feedback no WhatsApp". Falta de medidas nunca vira atraso.
- Dentro da tolerância → "Aguardando · prazo". Sem nenhuma data → "Sem datas
  registradas" (sem alerta — nada é afirmado sem evidência). Só fotos ou só
  formulário e sem prazo programado → "Incompleto".
- O check-in manual antigo do mês (`checkin[0]`, caixa "Check-in do mês") e o
  "Pacientes em Risco" do Essencial ficaram **intocados**.
- Removidos o placeholder `fotosCheckin` e a aproximação "último dia do mês"
  do §22.

**Onde a automação futura grava**: formulário Editar Paciente, bloco "Fotos e
medidas (Treino IO)" (os 2 campos do Essencial só aparecem se o plano for
Essencial; alterna ao trocar o plano). Integração com o Treino IO **não** foi
feita nesta etapa.

Testado (25 pacientes fictícios): Premium com fotos e sem medidas; Essencial
com fotos+formulário sem medidas (com e sem data programada); adiantado;
fotos sem formulário; sem fotos; atualização antiga fora do ciclo; dentro da
tolerância; sem dados; Essencial antigo só com a marcação mensal (não gera
alerta); gravar data pelo formulário tira o paciente da fila; cancelar não
salva; mobile 375px; zero erro de console.

---

## 24. Carência de 3 dias depois do vencimento do plano (25/09/2026)

Antes: `vencimento < hoje` = **Vencido** (inativo) logo no dia seguinte. Agora o
paciente continua **ativo** por `DIAS_CARENCIA = 3` dias após o vencimento.
Vencimento dia 20 → "Em carência" nos dias 21, 22 e 23; **Vencido** (inativo)
a partir do dia 24. Decisão do Ângelo: **fixo em 3 dias** (não editável em
Configurações; pra mudar, trocar a constante nos dois lugares abaixo).

- **Site** (`index.html`): `DIAS_CARENCIA` + `renovacaoStatus` devolve o novo
  status **'Em carência'** (badge vermelho). Conta como ativo em todo o CRM
  (só 'Vencido' sai das telas). Filtro de Status da lista de ativos ganhou
  "Em carência"; `RENOVACAO_RANK` ordena logo depois de Vencido.
- **Servidor** (`functions/index.js`): `isVencido` usa a mesma carência
  (`vencimento < hoje − 3 dias`). **Mudar o número nos dois arquivos**, senão
  o paciente em carência aparece ativo mas deixa de sincronizar a consulta do
  Google Agenda (e o gatilho de reativação usa a mesma função).
- **Atenção de hoje**: paciente em carência entra em Atenção com "Plano
  vencido · em carência — fica ativo mais N dias / último dia ativo" e ação
  "Renovar plano" (adicionado pra quem está em carência não sumir da vista).
- Reativar continua igual: atualizar a Vigência do Plano.

Testado (servidor extraído do arquivo real + site inteiro com relógio
simulado): vence hoje, venceu ontem, há 3 dias (ativo), há 4 dias (inativo),
virada de mês, virada do dia 23→24, reativação por renovação, filtro,
contadores Ativos/Inativos, mobile 375px, zero erro de console.

---

## 25. Saída do volume por grupo muscular e dos macros da dieta (25/09/2026)

O Ângelo se arrependeu: não fazia sentido e atrapalhava. **Saiu da tela**:
- **Treino:** tabela "Volume por grupo muscular (séries)" dentro da ficha, o
  gerenciador de "Grupos musculares" e o gráfico "Volume por grupamento
  muscular — comparação". A pendência "Volume por grupo" também saiu do
  resumo de entrega.
- **Dieta:** "Formato da dieta" (linear / ciclo de carboidrato), calorias e
  macronutrientes, refeição livre, "Total da semana em kcal" e o gráfico de
  comparação de macros (com g/kg). A pendência "Macros da dieta" saiu junto.

**Continua igual:** data em que o treino/dieta foi passado, vencimento do
treino, histórico de fichas e o campo de observação (`expectativa`) de cada
ficha.

**Os dados NÃO foram apagados.** `volumePorGrupo`, macros, `variacoes` e
`grupoMuscularList` continuam guardados no Firestore (só não aparecem). As
funções de desenho/gráfico continuam no código, sem uso (código morto de
propósito, pra facilitar a volta).

**Pra voltar um dia:** o estado anterior está no commit `7598c83`
(`git show 7598c83:index.html`). Os pontos alterados foram
`fichaItemsHtml` (o `extraFieldsHtml` de treino e de dieta),
`fichaTreinoListHtml`, `fichaDietaListHtml` e a lista de pendências
(`resumoEntrega`). Reativar = recolocar essas chamadas
(`dietaMacroFieldsHtml`, `volumeCompareChartHtml`, `dietaCompareChartHtml`,
`grupoMuscularManagerHtml`).

---

## 26. Busca por nome em "Atenção de hoje" (29/09/2026)

Mesmo mecanismo de busca por nome já usado em Pacientes/Visão Geral
(`nomeMatchesBusca` — sem acento, sem diferenciar maiúscula, aceita palavras
fora de ordem), agora também em "Atenção de hoje" (campo
`atencaoBuscaInput`, estado `state.atencaoBusca`, não compartilhado com a
busca da tabela de Pacientes Ativos do Dashboard). Filtra os itens antes de
dividir em Atenção/Preparar/Observar, então as contagens das abas já vêm
filtradas. Só o corpo (abas + linhas) é re-renderizado a cada letra digitada
— função nova `atencaoHojeBodyHtml()` isolada de `atencaoHojeInnerHtml()` —
pra não perder o foco do campo a cada tecla, igual já era feito na tabela de
Pacientes Ativos (`refreshDashboardAtivosTable`).

---

## 27. Fotos e medidas a cada 30 dias em "Atenção de hoje" (30/09/2026)

Regra do Ângelo: fotos e medidas em jejum são programadas a cada 30 dias
(às vezes passa um pouco: 31, 35…). Não é "cobrança de atraso", é pra ele
**ver** há quantos dias o paciente não manda. Vale pra **todos os planos**
(Premium e Essencial), cada uma com sua própria data (`ultimasFotos`,
`ultimasMedidas`).

- Dia 27, 28 ou 29 desde o último envio → **Preparar**: "Fotos completam 30
  dias em 3 dias / amanhã".
- Dia 30 em diante → **Atenção**: "Fotos há 32 dias", embaixo "últimas
  enviadas em 24/08". Mesmo formato pras medidas.
- Ação sugerida: "Pedir fotos", "Pedir medidas" ou "Pedir fotos e medidas".
- Sem data cadastrada (ou data no futuro) → não aparece.
- Constantes `FOTOS_MEDIDAS_DIAS = 30` e `FOTOS_MEDIDAS_AVISO_ANTES = 3`,
  função `atencaoMotivosFotosMedidas`.
- Essa regra muda a de §23 só em "Atenção de hoje": lá, medidas faltando
  nunca atrasavam o check-in do Essencial, e isso continua igual no status do
  ciclo. O aviso novo é à parte e conta só os dias desde a última medida.

---

## 28. "Atenção de hoje" virou Kanban (08/10/2026)

Mesma fila e mesmas regras de motivos (§22/§27), só a apresentação mudou: 4
colunas, cada paciente em UMA só (`atencaoColuna`):
- **Prioridade alta**: motivo de Atenção + prioridade Modo Bebezinho/Urgente
  (`computePrioridade`).
- **Hoje**: demais de Atenção + Preparar que é pra hoje.
- **Esta semana**: demais de Preparar.
- **Acompanhar**: Observar.

Filtros do topo: Todos / Pendentes / Concluídos (`state.atencaoView`). Card
"Meta da semana" = marcados ÷ total (anel de %), zera na segunda-feira como o
check já fazia. "Próximo a chamar" = primeiro pendente na ordem das colunas.
O quadradinho agora tem texto "Feito na semana". Sem arrastar cartões (colunas
automáticas). Mobile: colunas com rolagem lateral. Resto do Dashboard intacto.

---

## 29. Aba Automação — etapa 1 (09/10/2026)

Projeto: botões que fazem o Claude atualizar o CRM com 1 clique (check-ins,
fotos e medidas, treinos e dietas, engajamento e "executar todas").
**Só o Ângelo usa o CRM** (a aba usa `eqAdmin()`; não citar outros usuários).

**Decisões do Ângelo (09/10/2026):**
- Custo zero além da assinatura Pro: **sem API paga**. Treino.io não tem API,
  então o Claude lê o site como se fosse o Ângelo (Chrome já logado).
- Arquitetura combinada: botão do CRM grava um "pedido" no Firebase → um
  "vigia" no MacBook (ligado, Claude aberto) roda o Claude Code com a
  assinatura → grava o resultado no CRM. Treino.io e WhatsApp Web só leitura.
- Primeira execução em modo prévia (ele aprova); depois de testado, grava
  direto, sem perguntar.
- WhatsApp Web no Chrome para as conversas (ele tem transcrição de áudio).
- Fotos/medidas vêm do Treino.io. ~30 pacientes ativos.
- Modelos: Sonnet (check-ins, engajamento), Haiku/Sonnet (fotos, treinos),
  contas e datas em código comum, sem IA.
- **Escala de engajamento 0–10** (única regra válida; nunca inventar outra):
  0 = silêncio total na semana; 1–2 = só respondeu após cobrança/muito atraso,
  seco, sem continuidade; 3–4 = um ponto fraco (resposta lenta, 2+ dias, OU
  rápida porém seca/sem troca real); 5–6 = respondeu em 1–2 dias com troca
  mínima real; 7–8 = respondeu no mesmo dia/dia seguinte E manteve troca real
  (áudio com conteúdo razoável conta; "ok" curtíssimo não); 9–10 = como 7–8 E
  puxou conversa sozinho em algum momento, antes do coach. Nota exata dentro
  da faixa pela evidência. Áudio que não dá pra avaliar com segurança:
  registrar **exceção**, nunca presumir.

**Feito na etapa 1:** só a tela (`automacaoTemplate`, item de menu abaixo de
Equipe, `eqPodeAba('automacao')`). Botões desativados ("Em breve"), números
"—", histórico vazio — nunca dado de mentira. Nada executa ainda.

**Próximas etapas:** (2) pedidos/execuções/histórico no Firebase + regras de
segurança; (3) vigia no Mac, teste simples ponta a ponta; (4) check-ins na
conta de teste em modo prévia; (5) fotos/medidas e treinos/dietas;
(6) engajamento; (7) "executar todas" com relatório; (8) gravar direto.

### Etapa 2 — fila no Firebase (09/10/2026)
- Coleções: `automacaoPedidos` (CRM cria; só o servidor muda), `automacaoResumo`
  (última execução por tipo), `automacaoVigia/status` (batimento do Mac);
  config do modo em `crmData/automacaoConfig` (`previa`|`direto`, padrão prévia).
  Regras em `firestore.rules` (só admin lê; pedido só com campos/valores válidos).
- Função `automacaoVigia` (`functions/automacao.js`, região southamerica-east1):
  POST com cabeçalho `x-automacao-key` (segredo `AUTOMACAO_KEY`; cópia local do
  vigia em `~/.agcentral/vigia.key`, chmod 600,
  nunca no repo). Ações: `ping`, `proximo` (pega o pedido mais antigo, uma
  execução por vez, pedido parado >45 min vira erro), `atualizar`, `finalizar`.
  Sem índice composto de propósito (ordena em memória).
- Ferramentas no Mac (sem sudo): Node 22 e Firebase CLI em `~/.local/node/bin`
  (usar `export PATH="$HOME/.local/node/bin:$PATH"`). Login `firebase login`
  feito como angelogarciaconsultoria@gmail.com. Deploy:
  `firebase deploy --only firestore:rules,functions:automacaoVigia --project agcentralcrm`.
- Tela: poll a cada 5 s com a aba aberta; "Mac conectado" = contato <2 min.
- Próxima: etapa 3 (vigia no Mac, teste simples ponta a ponta).

### Etapa 3 — vigia no Mac, teste de fila (09/10/2026)
- `vigia/vigia.js` (Node 22, sem dependências): olha a fila a cada 5 s, pega um
  pedido, reporta andamento e finaliza. Lê a chave de `~/.agcentral/vigia.key`.
  Rodar: `export PATH="$HOME/.local/node/bin:$PATH" && node vigia/vigia.js`.
- Nesta etapa só SIMULA (não lê Treino.io/WhatsApp, não altera o CRM); o
  resultado diz "Teste do sistema". Modelo/esforço só entram a partir da etapa 4.
- Tela: anel de progresso (% + estimativa de tempo, só após 5%) nos cards e em
  "Executar todas", atualizado a cada 5 s.

### Etapa 4 — check-ins reais (09/10/2026)
- Decisões do Ângelo: **peso fica de fora** (será removido do CRM depois; já tem o
  gráfico no Treino.io). Observações do check-in = respostas das perguntas
  marcadas com **💬** no questionário "Check-in semanal" do Treino.io (menos "Não
  respondido"). Ele quer simplificar o CRM mais pra frente (tirar o que não usa).
- Leitura do Treino.io SEM IA (zero token): `vigia/treino.js` (Playwright,
  navegador próprio, perfil logado em `~/.agcentral/treino-profile`; login feito
  1x por `vigia/login-treino.js`). Lista (`#/app/lista-alunos`, ativos),
  perfil (`#/app/detalhes-aluno/<id>`), aba Questionários, janela "Ver".
- `vigia/vigia.js`: executa `checkins` de verdade (olha os últimos 10 dias; só
  marca enviou=true quando há resposta — nunca grava "não enviou" sozinho) e manda
  ao CRM por `syncCheckins` com o cabeçalho `x-automacao-key` (3º jeito de
  autenticar). **Prévia = `dryRun:true` (calcula e mostra, não grava)**; "Gravar
  direto" grava com `batchId` (reenvio não duplica). Fotos/medidas, treinos/dietas
  e engajamento ainda NÃO construídos: devolvem erro/aviso honesto.
- A tela mostra "Ver detalhes" (o que entraria/foi pulado) no histórico.
- Playwright: `cd vigia && npm install` (node_modules fora do git).

### Regra do "não enviou" (09/10/2026, decisão do Ângelo)
- Check-in semanal vale **sexta e sábado**. A partir do **domingo**, quem não enviou na
  semana encerrada fica marcado **vermelho** (`checkin[semana] = false`) quando ele
  clica em Executar (previa ou direto; a previa só mostra).
- Implementado no servidor (`syncCheckins`, campo `ausencias.emails` = alunos lidos com
  sucesso no Treino.io): marca só a **última semana encerrada**, só se o campo ainda
  está vazio (nunca sobrescreve true/false), ignora Essencial (ciclo de 30 dias),
  vencido (com carência), quem começou depois daquela sexta e semanas desativadas do
  quinzenal. Resposta tardia depois vira true na próxima execução.
- O histórico registra TODA execução (previa ou direta). O (i) de cada card diz a
  verdade: check-ins/fotos/treinos = sem IA (zero token); engajamento = Claude Sonnet
  5.5, esforço médio (planejado).

### Regra do "não enviou" v2 + vigia automático (09/10/2026)
- **Substitui** a regra "sexta+sábado fixa": o prazo é **por paciente**, lido no Treino.io
  (aluno > Atualizações > Histórico: Data agendada + Status Respondida/Pendente/Cancelada).
  Prazo = data agendada **+1 dia de folga**; passou e não respondeu => `checkin[semana]=false`
  (vermelho). "Cancelada" é tratada como "não respondeu" (suposição: o Treino.io cancela o que
  ficou sem resposta) — **cada linha da prévia mostra o motivo** pro Ângelo conferir.
  Semana = sexta da semana (seg-dom) da data agendada. Só marca se o campo estiver vazio.
  Filtros no servidor (`soSeVazio`): ignora Essencial, vencido, quem começou depois.
  Premium treino+dieta / só dieta = semanal; só treino = quinzenal (mesmo método, via agenda
  do Treino.io); Essencial (1 aluno) = mensal, fora desta regra por enquanto.
- **Vigia automático**: `vigia/instalar.sh` copia o vigia pra `~/.agcentral/vigia` e registra o
  LaunchAgent `~/Library/LaunchAgents/br.com.agcentral.vigia.plist` (liga no login e reinicia
  se cair; `KeepAlive`). Log: `~/.agcentral/vigia.log`. **Depois de mudar o código do vigia,
  rodar `bash vigia/instalar.sh` de novo.** Mac desligado/dormindo = pausa (pedidos esperam).
  Parar: `launchctl bootout gui/$(id -u)/br.com.agcentral.vigia`.
- Ainda NÃO construídas: fotos/medidas, treinos/dietas, engajamento.

### Fila e cancelamento (09/10/2026)
- Dá pra clicar em várias automações: entram na **fila** (uma execução por vez, a mais antiga
  primeiro). Não duplica o mesmo tipo; "todas" não entra junto com nada. Botão **Cancelar** em
  cada card + "Cancelar tudo" no topo. Pedido na fila vira `cancelado` na hora; o que roda recebe
  `cancelarSolicitado` e o vigia para sozinho (`atualizarPedido` -> resposta `cancelar:true`) —
  nada foi gravado no CRM antes do fim. Cancelamento não apaga o "última execução" real.
- Regras Firestore: admin só pode atualizar pedido com `status/finalizadoEm/cancelarSolicitado`.

### Fotos e medidas (09/10/2026) — sem IA
- Fotos: "Última atualização de fotos" do perfil do aluno no Treino.io. Medidas: seção
  "Medidas corporais" da aba Progresso (maior data do Histórico). Grava só `ultimasFotos` /
  `ultimasMedidas` e **só se a data for mais nova** que a do CRM (função `automacaoVigia`,
  ação `gravarDatas`; `dryRun` = prévia). Pendência = fotos/medidas há 30 dias ou mais (mesma
  regra do Atenção de hoje) ou nunca enviadas.
- Check-ins em Gravar direto rodou 1x (12:44): 16 check-ins, 29 observações, 15 "não enviou".
- Treinos/dietas: aguarda decisão do Ângelo sobre o que fazer quando a ficha do Treino.io é
  mais nova que a do CRM (o Treino.io não mostra vencimento da ficha na visão geral; mostra
  "Criada em / Atualizada em"). Engajamento: ainda não construído.

### Treinos e dietas (09/10/2026) — sem IA
- Lê no Treino.io (Visão geral > Fichas) o "Atualizada em" da ficha ativa de treino e de dieta.
  Decisão do Ângelo: se for **mais nova** que a ficha mais recente do CRM (`dataPassado`), **cria
  no CRM uma ficha só com a data** (treino: `{id,dataPassado,dataVencimento:'',expectativa:'',
  volumePorGrupo:{}}`; dieta: `{id,dataPassado,expectativa:'',calorias..gorduras:''}`), só pra quem
  tem o serviço (Treino/Dieta). Nunca altera ficha existente; não inventa vencimento (a prévia/
  detalhes avisam "defina o vencimento" — vira pendência). Ação `gravarFichas` em `automacaoVigia`.
- Cuidado conhecido: cada edição do coach no Treino.io muda "Atualizada em" e pode gerar uma
  ficha nova em branco no CRM. Se virar ruído, trocar pra "só avisar".
- "Executar todas" agora roda: check-ins, fotos/medidas, treinos/dietas. Falta: engajamento.

### Atualização automática dos pacientes (09/10/2026)
- Ao terminar uma execução em **Gravar direto**, o CRM recarrega os pacientes do Firebase na hora
  (`automacaoRefrescarPacientes`) e mostra um aviso — antes só atualizava ao recarregar a página.
  Importante: evita que uma edição com tela velha **sobrescreva** o que a automação gravou.
  O acompanhamento (a cada 5 s) continua mesmo fora da aba Automação enquanto há algo na fila.
  Prévia não recarrega nada. Custo: zero.

### Engajamento (09/10/2026) — WhatsApp Web + Claude
- Decisões do Ângelo: a nota cobre **segunda a domingo** da semana da sexta; **áudio conta como
  mensagem recebida** e, se a nota depender do conteúdo e a duração não bastar, vira **exceção**
  (sem nota). Escala 0–10 = a do §29 (texto dele, sem alterar), colada no prompt.
- Fluxo: servidor (`engajamento`, ação `pendentes`) diz quem/qual semana ENCERRADA está sem nota
  (não devolve semana já preenchida; Essencial fora; quinzenal só semanas 1 e 3) → vigia lê o
  WhatsApp Web (`vigia/whatsapp.js`, Chrome próprio, perfil `~/.agcentral/whatsapp-profile`,
  login por QR 1x via `login-whatsapp.js`; SOMENTE LEITURA, nunca envia) → sem mensagem do
  paciente = nota 0 SEM IA; senão chama `claude -p --model sonnet --effort medium --tools ""`
  (`vigia/claude.js`, pela assinatura) → ação `gravar` (só campo vazio; `dryRun` na prévia).
- Fatos x interpretação aparecem no "Ver detalhes" ("Fato: … | IA: …"); exceções e pulados
  viram pendência. Telefone vem de `p.telefone` do CRM (55 + DDD).
- Testado com conversas INVENTADAS (nota 9 / 2 / exceção). A leitura real do WhatsApp só roda
  quando o Ângelo clica (o ambiente de desenvolvimento não lê conversas de pacientes).

### WhatsApp: devolver "não lida" (09/10/2026, pedido do Ângelo)
- Ao abrir uma conversa o WhatsApp marca tudo como lido. Se a conversa tinha mensagem não lida
  (aviso "N mensagens não lidas" no painel), o vigia sai dela e usa "Marcar como não lida" na lista
  (`marcarComoNaoLida` em `vigia/whatsapp.js`) pra manter a bolinha de notificação do Ângelo.
  Falha nisso aparece como "Falha: Não consegui deixar 'não lida'". **Limite:** isso NÃO desfaz o
  "visto" azul que o paciente pode ver (a confirmação de leitura já foi enviada ao abrir). Só some
  se a confirmação de leitura estiver desligada no WhatsApp do Ângelo (Configurações > Privacidade).

### "NÃO CADASTRADO" (09/10/2026)
- Quem está no Treino.io mas o e-mail não existe no CRM aparece como **"NÃO CADASTRADO: Nome (email)
  — cadastre no CRM"**, em vermelho, no card (Atenção) e no "Ver detalhes" (check-ins, fotos/medidas,
  treinos/dietas). Engajamento só avalia quem já está no CRM (não lista não cadastrados).

### Atenção de hoje — visual calmo (09/10/2026)
- Cartões do Kanban refeitos como no modelo do Ângelo: número cinza, nome, serviço, **uma linha de
  texto cinza** com os motivos curtos ("Check-in pendente · Fotos 78d · Treino vencido") e rodapé
  "Feito na semana / Ver perfil ↗". Sem selos coloridos; cor só na bolinha da coluna e borda
  laranja no "próximo a chamar". Detalhes e ação sugerida ficam no balão (passar o mouse).
  Rótulos curtos em `atencaoLabelCurto`. Regras de coluna/ordem/metas inalteradas.

### Atenção de hoje — cartões v2 (10/10/2026, modelo enviado pelo Ângelo)
- Decisões: fundo das colunas **neutro**; **pílula** com o motivo mais importante, cor pela
  **gravidade** (atenção = vermelho, preparar = amarelo, observar = verde/cinza); quadro cinza de
  detalhes com ícones ("Treino: vencido" + detalhe pequeno); **só a palavra "vencido" em vermelho**;
  sem botão "⋮"; "Ver perfil ↗" em botão de largura total. Ordem só de exibição: gravidade, depois
  check-in > engajamento > treino > carência > consulta > renovação > fotos > medidas.
  Funções: `atencaoPilulaHtml`, `atencaoLinhaDetalheHtml`, `atencaoCardHtml`. Regras inalteradas.

### "Parcialmente concluído" detalhado + refazer só o que faltou (10/10/2026)
- Pedido do Ângelo: parcial precisa dizer **onde/o quê** faltou e dar pra **continuar de onde parou**.
- O vigia agora devolve `resultado.faltou = [{tipo, id, nome, motivo}]` (aluno/paciente, automação,
  motivo em português: "tempo esgotado ao abrir a página", "sem conexão com a internet"...). Etapa que
  quebra por inteiro vira `{id:'*', nome:'(automação inteira)'}` e **não derruba as outras** (antes
  derrubava). Cada leitura de aluno tenta **2 vezes** antes de desistir; timeout do Treino.io 45 s.
- Status "parcial" só quando `faltou` não está vazio (antes "Executar todas" saía sempre parcial —
  bug corrigido). Falha de "devolver não lida" é só aviso, não deixa parcial.
- Tela: "Parcialmente concluído · faltou N" + caixa **⚠ O que faltou (N)** (nome em vermelho, automação,
  motivo) no card e no histórico, e botão **Tentar de novo só o que faltou** → cria pedido
  `tipo:'retomar'` + `deOrigem` (regras Firestore aceitam). O vigia lê o pedido de origem (`action:
  origem`) e refaz só aqueles alunos/etapas; ao fim o original ganha `retomadoPor` (some o botão) e,
  se concluiu, o card da automação volta a "concluído".

### Painel de resultados da Automação (12/10/2026)
- Pedido do Ângelo (com modelo visual): trocar o "Histórico de execuções" (dezenas de linhas de texto)
  por um painel. **Só apresentação — nenhuma regra/lógica das automações mudou.** Cards e botões de
  cima (executar, fila, cancelar, prévia/direto) ficaram como estavam.
- `automacaoRegistros(p)` lê `resultado.detalhes` (as mesmas linhas de sempre) e monta registros
  {categoria, paciente, ação, período, status, observações, linha original}. Status único por linha:
  ok / pend / falha; paciente fora do CRM vira categoria própria (sem repetir, chave = e-mail) e NÃO
  conta como falha. Linha de ficha de treino criada sem vencimento vira 2 registros (ok + pendência).
- **Todo indicador é a contagem dessas linhas** (`automacaoContagem`), por isso KPIs, filtros, cabeçalho
  da execução, categorias e os números dos 4 cards sempre batem. "Analisados" vem do vigia.
- Tela: 5 KPIs da última execução (com atalho "Ver detalhes"), filtros Todos/Sucessos/Pendências/
  Falhas/Não cadastrados, busca (nome, e-mail, detalhe; sem acento), ordenação (recentes, antigas,
  status, nome), histórico em sanfona (última aberta nas 5 categorias; anteriores recolhidas),
  categoria expansível com tabela, paciente expansível com todos os dados + "Registro original".
  Prévia aparece como "Entraria (prévia)". Nota de engajamento com a cor do CRM (9–10 verde, 7–8
  amarelo, 0–6 vermelho) sem virar pendência (não mudei critério).
- Sem hora por paciente: o vigia não registra (só data/hora e duração da execução). Não inventei.
- Relatório do vigia (não é lógica): passa a mandar `partes` (resumo e duração por categoria), lista
  pelo nome quem já era contado como "sem check-in nos últimos 10 dias" e guarda até 500 linhas
  (antes 100). Servidor: `MAX_DETALHES = 500` + `partes`. Execução antiga funciona igual no painel.
- Tela só redesenha quando algo muda e, sem nada na fila, consulta o banco a cada 30 s (antes 5 s).

### 29.x Fotos e medidas = só a data das fotos (12/10/2026)
Decisão do Ângelo: medidas deixam de ser acompanhadas (muitos pacientes não enviam). O CRM tem um campo só
("Data das últimas fotos e medidas" = `ultimasFotos`, lido de "Última atualização de fotos" do Treino.io).
`ultimasMedidas` é apagado dos pacientes ao carregar (`migratePatient`) e sai do perfil, formulário, Atenção de hoje,
ciclo Essencial e do vigia (que também não abre mais a aba Progresso). Servidor segue aceitando o campo, mas ninguém envia.

### 29.y Engajamento: leitura corrigida e regra fixa de "não lida" (19/10/2026)
- Leitura do WhatsApp reescrita: o WhatsApp Web só desenha mensagens perto da tela; o vigia agora desce a conversa aos poucos e guarda cada mensagem (antes dava nota 0 errada, ex.: Matheus Morais).
- "Executar agora" do engajamento reavalia TODOS os pacientes nas últimas 4 semanas fechadas e grava por cima (pedido do Ângelo).
- Conversa sem nenhuma mensagem no período vira pendência ("confira o telefone"), não nota 0.
- **REGRA FIXA:** ao sair de uma conversa, se a última mensagem é do paciente (sem resposta) ou ela já estava não lida, o vigia marca como "não lida" (2 tentativas; falha aparece no card).

## §30 — CRM simplificado pra uso diário da Lorena (23/11/2026)

Contexto: o Ângelo parou de usar o CRM no dia a dia há meses (passou a usar só o Treino.io
pra treino/dieta/peso). A partir de 23/11/2026, contratou a Lorena (estagiária) pra operar o
CRM todo dia — login próprio via Equipe/Colaborador — e ele passa a só supervisionar. Pediu
uma simplificação grande, com a ideia de poder restaurar o que foi ocultado sem precisar me
pedir de novo.

### 30.1 Primeira versão (revertida no mesmo dia): toggle em Configurações
A primeira implementação criou `crmData/dashboardConfig` (flag `ocultarX` por bloco,
`loadDashboardConfigAsync`/`salvarDashboardConfig`) com uma aba **Configurações > 🖥️ Painel**
pra ele mesmo mostrar/ocultar sem me pedir. No mesmo dia ele pediu pra **tirar esse botão** e
deixar fixo — achou desnecessário. Tudo isso foi removido (função, doc, aba, regra do
Firestore). **Não recriar essa configurabilidade** a não ser que ele peça de novo.

### 30.2 O que foi removido de verdade do código (pedido do Ângelo, 23/11/2026)
- **"Atenção de hoje"** inteiro (o quadro com as colunas por urgência) — sumiu do Dashboard.
- **"Fichas de Treino"** inteiro (os 2 cartões, Vencida e A Vencer) — ele falou que isso
  também é redundante com o Treino.io.
- No bloco "Outros indicadores e listas": só o cartão **"Consulta Próxima"** saiu (os outros
  7 — Pacientes Ativos, Vencendo em 15 dias, Renovação Antecipada, Renovação Próxima,
  Aniversariantes da Semana, Modo Bebezinho Urgente, Pacientes Inativos — continuam, e também
  "Pacientes em Risco", que ele confirmou que quer manter).
- Em **Acesso Rápido**: só "Sem Atualização Recente — Treino" ficou. Os outros 5 cartões
  (Vencimentos, Sem Atualização Recente — Dieta, Sem Consulta Marcada, Sem Vigência, Resumo
  de Entrega de Paciente) saíram — `dashboardQuickAccessHtml()` voltou a ser uma função simples,
  sem cfg nenhum.
- **Comparação Mensal:** a coluna/painel "Novos Pacientes" saiu de vez. E os meses mostrados
  deixaram de ser "os últimos 6 meses rolando": agora começam em
  `COMPARACAO_MENSAL_CORTE = '2026-11'` (constante perto de `lastNMonths`) e crescem mês a mês
  sozinhos (`mesesDesdeCorte()`), porque antes de novembro/2026 não tem dado de verdade — a
  Lorena só passou a preencher engajamento/check-in a partir desse mês. Ela faz isso semana a
  semana, direto no cadastro de cada paciente (sem usar o campo de observação de check-in em
  texto, que ela já preenche no Treino.io — o campo continua existindo no CRM, só não é parte
  do fluxo dela).
- **Automação:** nada foi mexido. Ele cogitou estreitar "Treinos e dietas" pra só treino, mas
  decidiu deixar tudo como está por enquanto.
- Funções que ficaram sem uso mas não foram apagadas (reaproveitamento futuro, risco zero):
  `fichaTreinoFilterPatients`, `vencimentosQuickRows`, `semConsultaMarcadaRows`,
  `semVigenciaRows`, `resumoEntregaRows`, `monthlyNovosCount`, `lastNMonths`.

### 30.3 Pendente: importar Jornada
Ele quer montar a Jornada de um paciente mais rápido: gera o conteúdo no ChatGPT, baixa um
arquivo e arrasta pra dentro do CRM (import manual, feito por ele — não é a automação lendo
texto livre com IA). Falta decidir com ele, antes de implementar: o import cria um **Modelo de
Jornada** (reaproveitável, aplicado como os modelos hoje) ou preenche direto a jornada de **um
paciente específico**? Daí defino o formato de arquivo e escrevo um prompt pronto pra ele usar
no ChatGPT.

## §31 — Peso/Meta simplificados e perfil enxuto (23/11/2026)
- Tirado de vez (pedido do Angelo): peso semanal no formulario (`f_peso_X`), o modo "Meta de
  Peso" (min/max, janela ate a consulta) e o historico de peso com o selo batida/atrasado na
  Visao Geral. `mergeWeeklyIntoMonth` parou de reconstruir `peso`/`pesoData` — so preserva o
  que ja tinha (nunca mais edita, mas nao apaga historico antigo).
- "Meta da Proxima Consulta" virou texto livre, sem toggle. Ganhou cor automatica pela MESMA
  regra do Status da Consulta (`consultaStatus`/`metaStatusClass`): verde ≥16 dias, amarelo
  ≤15 dias, vermelho se a consulta ja passou (meta desatualizada). So colore se tiver texto.
- Edicao rapida sem abrir Editar Paciente: clicar na celula Meta (ou Observacoes) na Visao
  Geral, ou na caixa Meta dentro do perfil, abre um modal pequeno (`metaEdit`/`obsEdit`,
  `openMetaEditModal`/`openObsEditModal`) — mesmo padrao do `weekEdit` ja existente.
- Removido `bindMetaTypeToggle()`: ele usava `querySelectorAll('.meta-type-btn')` sem escopo
  e, com os botoes de peso fora, ia colidir com outros toggles do mesmo formulario (ex: Dieta
  linear/ciclo) e quebrar. Se precisar de um toggle do tipo meta-type-btn de novo, escopar por
  container, nunca por classe solta no documento inteiro.
- Perfil do paciente: secoes "Fotos e Medidas" e "Ficha de Dieta" tiradas (ja tem no
  Treino.io). As automacoes que gravam `ultimasFotos` e as fichas de dieta continuam rodando
  normalmente — so a exibicao no perfil que saiu.

## §32 — Leads não somem mais (08/12/2026)
- Revogada a regra "Fechado/Sem avanço só aparece no mês em que foi finalizado": todo lead aparece sempre.
  Seletor de Competência saiu da tela de Leads (não filtrava mais nada). Visão Geral continua contando por data.
- Botão "Apagar data" em "Entrou em conversa" e "Data de fechamento/finalização" (no celular o campo não tem limpar).
  Data apagada fica apagada ao salvar (antes era preenchida de novo com hoje).

### Leads: Fechado sai do quadro no mês seguinte; rolagem preservada (08/12/2026)

Substitui a regra do §32 só para **Fechado**: sai do quadro a partir do mês seguinte ao de
`dataFinalizado` (continua salvo e contando na Visão Geral). Sem data, ou outras etapas: sempre
visível. O quadro guarda a rolagem lateral (`state.leadKanbanScroll`) ao ser redesenhado.
Botões de WhatsApp: no Mac usam `whatsapp://` (abre o aplicativo); demais usam `wa.me`.

### Leads: uma data de entrada só (08/12/2026)
Campo "Entrou em conversa" removido. "Data de fechamento" só aparece com etapa Fechado.
Sem avanço guarda a data sozinho (sem campo). "Conversas iniciadas" = leads que entraram no
mês (data de entrada) e já saíram de "Novo".

### Indicações ligadas ao Lead (08/12/2026)
Salvar um Lead com "Indicado por" cria/atualiza a indicação (`sincronizarIndicacaoDoLead`). Conta em
"Indicou" na hora; prêmio só quando fecha. Marcos novos (`marcosVersao: 2`): 1 colher-balança,
2 mixer, 3 whey 450g/creatina/garrafa, 4 kit Team Garcia/whey 1kg; sempre com opção de +30 dias.
Acima da 4ª não há regra definida. Leads antigos entram ao serem salvos de novo.

### Puxar para atualizar no celular (08/12/2026)
`ligarPuxarParaAtualizar()`: só em tela de toque; no topo, sem janela aberta; recarrega e volta na
mesma aba (`sessionStorage`).

### Leads: etapa Follow-up (09/12/2026)
Nova coluna `followup` entre Negociação e Fechado (não é final, não tem data). Leads existentes não mudam.

### Follow-up repetido no Lead (09/12/2026)
Bloco "Follow-up repetido" no modal do lead: a cada N dias, começa em, até (opcional). Guarda `lead.followup`
({intervalo, ate, ativo, terminou}) e uma tarefa `followup:true` na jornada do lead (cria `jornada` sem modelo se
precisar). Só o próximo fica aberto; ao concluir (no lead ou na Agenda) nasce o seguinte contando do dia em que foi
feito; passou da data final, para. Desfazer o "feito" apaga o seguinte. Trocar de modelo mantém os follow-ups.

### Sino de notificações (09/12/2026)
Sino fixo ao lado do botão de tema (só admin; funcionário só se `equipe/{uid}.avisos` = true, botão "Sino" em
Equipe > Funcionários, padrão desligado). Conta ações de leads/parcerias (hoje + atrasadas) e aniversários.
Aviso no celular: `sw.js` + `functions/push.js` (`pushDiario`, 00:01 São Paulo, web-push/VAPID, inscrições em
`pushInscricoes`, só admin). Em 09/12 criado o secret `VAPID_PRIVATE`; chave pública em `VAPID_PUBLIC` (index.html e push.js);
`pushDiario` e rules publicados. Falta o Ângelo tocar em "Ativar avisos neste aparelho" no iPhone.

### Leads: arrastar no celular estilo Trello (09/12/2026)
`bindLeadArrastarToque` (só toque): segura 0,3s → card levanta (fantasma inclinado) e deixa uma vaga tracejada;
borda do quadro faz rolar para o lado (página para cima/baixo); solta e o card entra na posição exata
(`moverLeadParaEtapa(id, etapa, ordem)`). Toque rápido abre o lead; deslizar sem segurar rola o quadro. O
puxar-para-atualizar ignora o gesto enquanto há card sendo arrastado. Computador segue no arraste nativo.
Segundo dedo (10/12/2026): com o card levantado, outro dedo arrasta o quadro para o lado (e a página para
cima/baixo), 1:1; zoom de pinça bloqueado durante o arraste. Tirar o segundo dedo não solta o card.

Modelos de Jornada de LEAD removidos do código (10/12/2026, pedido do Ângelo: o follow-up substitui).
Parcerias continuam com os modelos delas. Ações já criadas em leads continuam em "Ações deste lead"
(botão "Apagar ações"). Os modelos salvos em crmData/captacaoTemplates ficaram no banco, sem uso. Não recriar.

Aviso diário (sino no celular): passou de 00h para 8h (America/Sao_Paulo), pedido do Ângelo em 13/12/2026.

Campos de busca (classe .search-input): X à direita apaga o texto (CSS :placeholder-shown + um listener global). Campo de busca novo: usar a classe e um placeholder, e ouvir o evento input.

Carregamento lento no app do celular (13/12/2026, até ~1 min em "Carregando"): troquei o Firestore completo pelo firebase-firestore-lite (mesmas funções; cada leitura vira um pedido HTTPS simples, sem a conexão contínua que trava no iPhone). Teste sem login: resposta do banco em ~0,2s. Se der problema, voltar a linha do import para firebase-firestore.js.

Leads no computador (13/12/2026): funil usa a largura toda e as 6 colunas se ajustam (min 160px), sem cortar; respiro no topo pro sino não cobrir o "+ Novo Lead". Só acima de 900px.
Ajuste no mesmo dia: o Ângelo achou espremido; colunas voltaram a 250px fixos (todas iguais), funil continua usando a largura toda e desliza de lado.

Leads: rolagem estilo Trello (13/12/2026). Cada coluna rola sozinha (.lead-cards com max-height --lead-cards-h, calculada em ajustarAlturaLeads() pela altura da tela; recalcula no resize). Página não rola, então título das etapas, busca, filtros e "+ Novo Lead" ficam parados. Rolagem de cada coluna guardada em state.leadColScroll. Arraste: no toque, a rolagem automática e o 2º dedo rolam a coluna sob o dedo (rolarVertical); no computador, dragover perto do topo/fundo rola a coluna.

Novo Lead (21/12/2026): o follow-up já aparece na janela de lead novo, com a caixinha "Criar follow-up ao salvar" (marca sozinha ao mexer nos campos). Criação centralizada em criarFollowupDoLead().

Busca sem acento (21/12/2026): todas as buscas por nome (Leads, Parcerias, Jornada, Dashboard, Visão Geral, Financeiro, Equipe) usam nomeMatchesBusca(): ignora acento e maiúscula e aceita palavras em qualquer ordem.

### Leads: clique no cartão abre sempre (21/12/2026)
Só o texto do nome era clicável, e qualquer tremida do mouse virava arraste nativo (o navegador
engole o clique). Agora o cartão inteiro abre o lead (menos os botões WhatsApp/Instagram) e
`bindLeadCliqueTremido` trata arraste que não saiu do lugar (<12px) como clique. No celular,
toque demorado sem mover também abre. Arrastar entre colunas e reordenar seguem iguais.

### Leads: coluna só rola pra cima/baixo (22/12/2026)
A lista da coluna também rolava de lado (card com conteúdo mais largo) e o
`overscroll-behavior:contain` prendia o gesto horizontal. Agora: `overflow-x:hidden`,
`overscroll-behavior:auto contain`, texto do card quebra linha e etiqueta longa ganha reticências.

### Leads: "Atualizar" follow-up já reprograma a próxima ação (24/12/2026)
`reprogramarProximoFollowup`: próxima = último follow-up feito (ou hoje) + N dias, nunca no passado;
recria se o pendente foi excluído; sem mudar N, mantém a data do pendente; passou do "Até", encerra.

### Campos de data: digitar o ano não interrompe mais (24/12/2026)
Campo date digitado no teclado: `change`/`input` ficam segurados (captura no `window`) até sair do campo
ou Enter; calendário vale na hora. Vale pra todos os campos de data.

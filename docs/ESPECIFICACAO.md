# Especificação do app Finanças (versão 1.15.0)

> **Para quem vai ler (pessoa ou LLM).** Este documento descreve o app inteiro com detalhe suficiente para recriá-lo: as tecnologias, o formato dos dados, as regras de cálculo, as telas, os botões e o visual. Ele foi escrito para ser usado junto com um backup do app (`financas-backup-AAAA-MM-DD.json`, baixado em Mais › Dados). O backup traz os dados; este documento explica o que cada campo significa e o que fazer com ele.
>
> Valem duas formas de recriar o app:
> 1. **Do mesmo jeito**: PWA em React + TypeScript, hospedado no GitHub Pages, com login e banco no Firebase (seção 2.1).
> 2. **100% offline**: um único arquivo HTML (ou app de desktop), sem login nem servidor, que lê o backup, guarda os dados no próprio aparelho e exporta o backup de volta no mesmo formato (seção 2.2).
>
> As regras de negócio (seções 4 a 9) são as mesmas nas duas formas. A seção 14 traz exemplos numéricos calculados com o código original, para conferir se a nova versão chega aos mesmos números.

**Sugestão de pedido para um LLM:**

```
Anexei dois arquivos: ESPECIFICACAO-APP-FINANCAS.md (a especificação do meu app de finanças) e
financas-backup-AAAA-MM-DD.json (meus dados). Recrie o app seguindo a especificação, [do mesmo jeito /
como um único arquivo HTML que funciona offline]. Siga as regras de cálculo à risca, use os nomes de
campos do backup sem renomear nada e confira os exemplos da seção 14 antes de me entregar. Mostre as
telas antes de considerar pronto. Não invente funcionalidade que não está no documento.
```

---

## Sumário

1. Visão geral
2. Tecnologias e arquitetura (2.1 atual; 2.2 versão offline)
3. Dados: formato do backup e de cada coleção
4. Convenções: dinheiro, percentuais, datas, formatação
5. Regras dos gastos (mês, cartão, caixinha, ano, contas)
6. Regras dos investimentos (painel, aporte, compras, histórico)
7. Imposto de renda
8. Avisos do Início (Pede atenção)
9. Recursos transversais: desfazer/refazer, ocultar valores, cor do app, modo consulta, sincronização
10. Telas, botões e textos
11. Visual: cores, tipografia, componentes, layout, ícone
12. Dados guardados só no aparelho (localStorage)
13. Exportações (backup JSON e Excel)
14. Exemplos de verificação (números de referência)
15. Limites conhecidos e o que fica fora

---

## 1. Visão geral

App pessoal de finanças da casa, criado para substituir duas planilhas do Excel: uma de gastos (a aba "Mensal") e uma de investimentos (abas Painel, Posições, Metas, Histórico e Compras). Usado no celular e no computador por uma pessoa (o dono) e, em modo só leitura, por uma segunda conta (conta de consulta).

O app faz cinco coisas:

- **Gastos**: lançar despesas por categoria, comparar com metas mensais, fechar o mês (renda, destinações, contas pagas) e conciliar a fatura do cartão de crédito.
- **Viagens**: uma "caixinha" de viagem que recebe dinheiro todo mês e é abatida pelas viagens.
- **Investimentos**: posições por "caixa" (objetivos como Reserva, Carro, Apê, mais o lado "Convexo" e "A alocar"), metas, sugestão de onde colocar o aporte do mês, compras e vendas de ativos, cotações e uma foto mensal do patrimônio (histórico).
- **Imposto de renda**: apuração mensal das vendas em bolsa (estimativa de DARF), bens e direitos em 31/12 e proventos.
- **Apoio**: listas de anotações (móveis, imóveis, salário, ar-condicionado, mudança, notas), guia do usuário, backup e exportação para Excel.

Idioma de toda a interface: português do Brasil. Moeda: real (R$).

Vocabulário fixo (aparece na interface e nos dados):

| Termo | Significado |
|---|---|
| CVM | Salário principal do mês (o rótulo é o nome da fonte pagadora) |
| Extra | Renda extra do mês |
| Social | Valor destinado a gastos sociais no mês |
| Cartão Elis | Valor destinado a um segundo cartão de crédito no mês (o rótulo é o nome do titular) |
| Poupado | Valor poupado no mês (vai para a reserva) |
| Poup. viagem | Valor guardado no mês para a caixinha de viagem |
| Flutuável líquido | Renda (CVM + Extra) menos o gasto do mês |
| Caixa | Agrupamento das posições de investimento: cada objetivo, "Convexo" e "A alocar" |
| Convexo | Fatia de ativos de risco (ex.: ETFs WRLD11 e GOLD11) |
| A alocar | Dinheiro investido que ainda não foi distribuído entre as caixas |
| Fechamento | Foto mensal dos saldos de cada caixa (coleção `historico`) |

---

## 2. Tecnologias e arquitetura

### 2.1 Como o app é feito hoje

- **Front-end**: React 19 + TypeScript, empacotado com Vite. Uma única página (SPA), sem roteador: a aba ativa fica no estado do React.
- **PWA**: `vite-plugin-pwa` (Workbox) gera o service worker e o manifesto; o app é instalável no Android, iPhone e computador e abre sem internet. Manifesto: nome "Finanças", `display: standalone`, `lang: pt-BR`, `background_color` e `theme_color` `#0a0a0a`, ícones 192, 512 e 512 "maskable". O service worker é registrado com atualização imediata; versão nova entra ao fechar e abrir o app.
- **Hospedagem**: GitHub Pages, em `https://willianventura10.github.io/financas-app/` (base `/financas-app/`). Publicação por GitHub Actions a cada push na branch `main`: instala, roda os testes (vitest), gera o build e publica.
- **Login**: Firebase Authentication, e-mail e senha. Criação de contas desativada no painel; as contas são criadas pelo dono no console do Firebase.
- **Banco**: Cloud Firestore com cache local persistente (`persistentLocalCache` + `persistentMultipleTabManager`) e `ignoreUndefinedProperties: true`. Sem internet, leituras vêm do cache e gravações ficam numa fila que é enviada quando a conexão volta.
- **Caminho dos dados**: `users/{uid}/{colecao}/{id}`. Coleções: `lancamentos`, `meses`, `config`, `viagens`, `posicoes`, `operacoes`, `historico`, `listas`.
- **Conta de consulta**: documento `leitores/{uidDoLeitor}` com o campo `dono` = uid do dono. As regras do Firestore liberam leitura dos dados do dono para esse leitor, nunca escrita:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{documento=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
      allow read: if request.auth != null
        && exists(/databases/$(database)/documents/leitores/$(request.auth.uid))
        && get(/databases/$(database)/documents/leitores/$(request.auth.uid)).data.dono == uid;
    }
    match /leitores/{leitor} {
      allow read: if request.auth != null && request.auth.uid == leitor;
    }
  }
}
```

- **Fonte**: IBM Plex Sans (pacote `@fontsource/ibm-plex-sans`, pesos 400, 500 e 600), embutida no app.
- **Excel**: biblioteca `write-excel-file`, carregada só na hora de exportar.
- **Cotações**: API da brapi (`https://brapi.dev/api/quote/{ATIVO}`, cabeçalho `Authorization: Bearer {token}`; preço em `results[0].regularMarketPrice`). O token fica salvo nos dados do usuário (`config.brapiToken`), nunca no código.
- **Modo local**: com a variável de build `VITE_MODO_LOCAL=1`, o app roda sem Firebase e guarda tudo no `localStorage` (chave `financas-dados`), mostrando a faixa "Modo local: os dados ficam só neste aparelho." Usado para testes.
- **Camada de dados**: uma interface `Repositorio` com duas implementações (Firestore e local), para as telas não dependerem do banco:

```ts
interface Repositorio {
  ouvirLancamentos(ano: string, aoMudar: (itens: Lancamento[], estado: { pendente: boolean; doCache: boolean }) => void): () => void
  ouvirColecao<T>(nome: string, aoMudar: (docs: T[]) => void): () => void   // cada doc vem com "id" = id do documento
  gravar(caminho: string, dados: object): Promise<void>                    // cria ou substitui "colecao/id"
  excluir(caminho: string): Promise<void>
  importar(docs: { caminho: string; dados: object }[]): Promise<void>      // em lotes de 400 no Firestore
  lerTudo(): Promise<{ caminho: string; dados: object }[]>                 // para backup e Excel
}
```

O app só carrega os lançamentos do ano do mês selecionado (`mes >= "AAAA-01"` e `mes <= "AAAA-12"`); as outras coleções são pequenas e carregadas inteiras.

### 2.2 Como recriar 100% offline

Sem servidor, sem login, sem dependência de internet (exceto a busca opcional de cotações).

- **Formato**: um único arquivo `index.html` com HTML, CSS e JavaScript embutidos (pode usar React via build, ou JavaScript puro). Funciona abrindo o arquivo no navegador; opcionalmente vira PWA com um service worker simples, ou app de desktop (Tauri/Electron).
- **Armazenamento**: IndexedDB (preferível, sem limite prático) ou `localStorage` (limite de ~5 MB, suficiente para alguns anos). Guardar exatamente o mesmo modelo do backup: um mapa `caminho -> dados`, como no modo local original (`{"lancamentos/abc": {...}, "meses/2026-11": {...}}`).
- **Entrada e saída**: tela Mais › Dados com "Importar" (aceita o backup deste app) e "Baixar backup" (gera o mesmo JSON, seção 13.1). Isso mantém a ida e volta entre a versão offline e a versão Firebase.
- **O que sai**: login, conta de consulta, indicador de sincronização ("Salvo", "Salvando…") e "Sair e limpar os dados deste aparelho". O resto fica igual.
- **Cuidados**: sem nuvem, o backup é a única cópia de segurança. Manter o lembrete de backup a cada 30 dias (seção 8). Os dados de um navegador não aparecem em outro; para usar em dois aparelhos, importar o backup em cada um.
- **Cotações**: a chamada à brapi precisa de internet e pode ser bloqueada por CORS ao abrir o HTML como arquivo local; nesse caso, o usuário digita o preço à mão (o app já aceita preço digitado).

---

## 3. Dados

### 3.1 O arquivo de backup

```json
{
  "versao": 1,
  "origem": "backup de 2026-11-28",
  "docs": [
    { "caminho": "lancamentos/0b7c...", "dados": { ... } },
    { "caminho": "meses/2026-11",       "dados": { ... } },
    { "caminho": "config/geral",        "dados": { ... } }
  ]
}
```

- `caminho` é sempre `"colecao/id"`. O `id` do documento é a parte depois da barra.
- A importação **substitui** documentos de mesmo caminho e **mantém** os demais (não apaga nada). Importar o mesmo backup duas vezes não duplica.
- Validação na importação: `docs` precisa ser uma lista e cada item precisa ter `caminho` (texto) e `dados` (objeto). Senão: "Este arquivo não é uma carga do app."
- **Regra de ouro para quem recriar**: preserve qualquer campo desconhecido ao ler e regravar um documento (sempre grave `{...documentoAtual, ...alteracao}`). O backup tem campos antigos que o app não usa mais (por exemplo `meses.caixinhaViagem`, `config.descricoes`, `config.rendaMensal`, `config.notasCartao`, `investimentos.notas`, `investimentos.caixas`); eles devem continuar no backup exportado.
- Valores ausentes (`undefined`) não são gravados; `null` é gravado e tem significado ("ainda não informado").

### 3.2 Coleções e campos

Todo valor em dinheiro é **centavo inteiro** (R$ 45,90 = `4590`). Percentuais são **frações** (12% = `0.12`). Datas são texto `"AAAA-MM-DD"`; meses são `"AAAA-MM"`.

#### `lancamentos/{id}` — um gasto

| Campo | Tipo | Significado |
|---|---|---|
| `id` | texto | Igual ao id do documento. Novos usam UUID; os vindos da planilha, `planilha-AAAA-MM-categoria-NNN`; o lançamento automático de cartão, `cartao-AAAA-MM` (mês da fatura) |
| `mes` | `"AAAA-MM"` | Mês de competência. Sempre igual ao mês de `data` quando há data |
| `data` | `"AAAA-MM-DD"` ou `null` | `null` nos lançamentos vindos da planilha, que não tinham dia |
| `valor` | centavos > 0 | |
| `categoria` | id de categoria | Ver 5.1 |
| `comiNaRua` | `true` ou ausente | "Comi na rua": é Alimentação (`categoria: "alim"`) com esta marca |
| `abater` | `true`/`false` ou ausente | "Abater da fatura". Ausente nos lançamentos antigos (vale a regra antiga, 5.4). Sempre ausente na categoria `cartao` |
| `foraDoCartao` | `true` ou ausente | Forma antiga, só em Alimentação: "pago fora do cartão" (não abate) |
| `obs` | texto ou ausente | Observação |
| `origem` | `"planilha"` ou ausente | Veio da carga inicial |
| `criadoEm`, `editadoEm` | número (ms desde 1970) | |

#### `meses/{AAAA-MM}` — o fechamento de um mês de gastos

| Campo | Tipo | Significado |
|---|---|---|
| `mes` | `"AAAA-MM"` | Igual ao id |
| `cvm` | centavos ou `null` | Salário; `null` = renda ainda não informada |
| `extra`, `social`, `cartaoElis`, `poupado`, `poupViagem` | centavos | Renda extra e destinações (0 se não informado) |
| `contas` | `{ [nomeDaConta]: boolean }` | Contas do mês marcadas como pagas |
| `cartao` | objeto ou ausente | Conciliação do cartão (abaixo) |
| `notas` | `[{ onde, texto }]` ou ausente | Anotações que vieram da planilha (só leitura) |
| `caixinhaViagem` | centavos | **Legado, ignorar** (o saldo agora é calculado, 5.5). Preservar |

`cartao`:

| Campo | Tipo | Significado |
|---|---|---|
| `fatura` | centavos ou `null` | Valor da fatura do cartão do mês |
| `semanas` | 5 números (centavos, podem ser negativos) | **Ajuste** manual de cada semana da tabela "Alimentação no cartão" |
| `saudeAcademia` | centavos | Campo manual "Saúde, academia e celular" (só até nov/2026) |
| `ajusteUber` | centavos (±) | Ajuste "Nos demais lançamentos abatidos" |
| `ajusteAbater` | centavos (±) | Ajuste "No total a abater" |
| `ajusteFatura` | centavos (±) | Ajuste "Na fatura" |

Mês sem documento é tratado como vazio: `{ cvm: null, extra: 0, social: 0, cartaoElis: 0, poupado: 0, poupViagem: 0, contas: {} }`. Cartão ausente: `{ fatura: null, semanas: [0,0,0,0,0], saudeAcademia: 0, ajusteUber: 0, ajusteAbater: 0, ajusteFatura: 0 }`.

#### `config/geral` — metas e parâmetros (um único documento)

| Campo | Tipo | Significado |
|---|---|---|
| `metas` | `{ [categoria]: centavos }` | Meta mensal por categoria. Viagens não tem meta |
| `rendaPrevistaMensal` | centavos | |
| `contas` | `[{ nome, meses? }]` | Lista de contas do mês. `meses` (ex.: `[1]`) limita a conta a esses meses (1 = janeiro) |
| `metasPoupanca` | `{ reservaMensal, viagemMensal, anualMinimo, viagemAnual, social, cartaoElis, poupado, poupViagem }` | Só referência, editáveis em Metas |
| `investimentos` | objeto | Parâmetros dos investimentos (abaixo) |
| `cotacoes` | `{ [ATIVO]: { preco: centavos, em: ISO datetime } }` | Última cotação de cada ativo |
| `brapiToken` | texto | Token da brapi |
| `tiposIR` | `{ [ATIVO]: "acao" \| "etf" \| "bdr" \| "fii" }` | Tipo para o IR, quando o usuário corrigiu o deduzido |
| `darfsPagos` | `["AAAA-MM", ...]` | Meses cujo DARF foi marcado como pago |

`config.investimentos`:

| Campo | Tipo | Significado |
|---|---|---|
| `objetivos` | `[{ id, nome, meta, data, foraDoConvexo? }]` ou ausente | Objetivos na ordem do aporte (máx. 6). `nome` é também o nome da caixa nas posições. Ausente = valem os três legados (abaixo) |
| `ativosConvexo` | `[{ nome, alvo, classe? }]` ou ausente | Ativos que dividem o convexo; `alvo` em fração, somando 1. Ausente = WRLD11 (`alvoWrld`) e GOLD11 (`1 − alvoWrld`), achados pela classe "ETF global"/"ETF ouro" |
| `metaReserva`, `metaCarro`, `metaApe`, `dataCarro`, `dataApe` | | Legado: usados só quando `objetivos` está ausente |
| `metaReservaFinal`, `aporteMensal`, `tetoConvexo`, `limiteFgc` | centavos | Meta final da reserva; aporte mensal previsto; teto mensal para o convexo; limite do FGC por instituição |
| `alvoConvexo`, `minConvexo`, `maxConvexo`, `tolerancia`, `alvoWrld` | frações | Alvo e faixa do convexo; tolerância da proporção entre ativos |
| `alertaVencimentoDias` | inteiro | Dias de antecedência do alerta de vencimento |
| `classes`, `instituicoes`, `liquidez` | listas de texto | Opções nos campos da posição |
| `caixas`, `notas` | | Legado; preservar |

Objetivos legados (quando `objetivos` não existe): `[{id:"reserva", nome:"Reserva", meta: metaReserva, data:null}, {id:"carro", nome:"Carro", meta: metaCarro, data: dataCarro, foraDoConvexo:true}, {id:"ape", nome:"Apê", meta: metaApe, data: dataApe}]`.

#### `viagens/{id}`

| Campo | Tipo | Significado |
|---|---|---|
| `id`, `nome` | texto | Destino |
| `mes` | `"AAAA-MM"` | Mês da viagem |
| `gasto` | centavos | Gasto total |
| `itens` | `[{ nome, valor }]` | Detalhe (legado da planilha; a tela atual mostra se existir) |
| `obs` | texto multilinha | Anotações, mostradas com as quebras de linha |
| `abatido` | centavos ou ausente | Quanto sai da caixinha (pode ser parte do gasto) |
| `abater` | `true` ou ausente | **Legado**: abatia o gasto inteiro |

#### `posicoes/{id}` — um investimento

`id`, `ordem` (número; ordem da lista), `nome` (para ações/ETFs, o código, ex. `WRLD11`), `instituicao`, `classe`, `caixa` (nome de um objetivo, `"Convexo"` ou `"A alocar"`), `valor` (centavos, saldo atual), `rentabilidade` (texto livre, ex. "120% CDI"), `vencimento` (`"AAAA-MM-DD"` ou `null`), `liquidez` (texto), `fgc` (boolean, coberto pelo FGC), `obs` (texto).

#### `operacoes/{id}` — compra, venda ou provento

`id`, `data`, `ativo` (código em maiúsculas), `tipo` (`"compra"`, `"venda"`, `"dividendo"`, `"jcp"`), `quantidade` (cotas; 0 nos proventos), `total` (centavos; valor total com custos; nos proventos, o valor recebido, e no JCP já sem o imposto retido), `obs`.

#### `historico/{AAAA-MM}` — fechamento mensal dos investimentos

| Campo | Tipo | Significado |
|---|---|---|
| `mes` | `"AAAA-MM"` | Igual ao id |
| `caixas` | `{ [nomeDoObjetivo]: centavos }` | Saldo de cada objetivo, na ordem em que foram gravados |
| `foraDoConvexo` | centavos | Soma dos objetivos que não contam para o convexo |
| `reserva`, `carro`, `ape` | centavos | **Formato antigo** (sem `caixas`): três objetivos fixos; o "fora do convexo" era `carro` |
| `convexo`, `aAlocar` | centavos | Saldos dessas duas caixas |
| `aporte`, `saidas` | centavos | Aporte e saídas do mês, informados no fechamento |
| `patrimonio` | centavos, `null` ou ausente | Ausente = fechamento com foto das caixas. Presente = fechamento digitado (caixas vazias e saldos 0): o total do mês, ou `null` quando só o aporte e as saídas são conhecidos |
| `obs` | texto ou ausente | |

#### `listas/{id}` — listas de apoio

O formato varia por lista. Ids conhecidos:

| id | Conteúdo |
|---|---|
| `moveis` | `itens: [{ nome, valor }]` — "Móveis e compras da casa" |
| `imoveis` | `itens: [{ endereco, modalidade, tipo, valor, area, caracteristicas, link }]` — "Imóveis pesquisados" |
| `salario` | `itens: [{ ano, salario, minimo }]` — "Salário em salários mínimos" |
| `arcond` | `{ consumoKwhMes, custoKwh, previsaoSemAr, previsaoComAr8h, horasPorMes: [12 números], custoHoraPorMes: [12 números] }` — "Ar-condicionado" |
| `mudanca` | `{ titulo, dataAlvo, itens: [{ tarefa, prazo }] }` — "Mudança" |
| `notas` | `itens: [{ titulo, texto, link }]` — "Notas" |

---

## 4. Convenções

### 4.1 Dinheiro

- Guardar e somar sempre em centavos inteiros. Converter para reais só para mostrar.
- **Leitura do que o usuário digita** (`lerCentavos`): remove `R`, `$` e espaços; troca `−` por `-`.
  - Se o campo aceita negativo e o texto começa com `-`, o resultado é negativo. Campos que aceitam negativo: ajustes da tabela de semanas e os três "Ajustes manuais" do cartão. Nos demais, `-340,00` é inválido.
  - O texto precisa casar com `^\d[\d.,]*$`; senão é inválido (`null`).
  - Com vírgula: pontos são milhar e a vírgula é decimal (`1.234,56` → 123456).
  - Sem vírgula e terminando em `.ddd`: ponto é milhar (`1.234` → 123400).
  - Sem vírgula nos outros casos: ponto é decimal (`45.9` → 4590).
  - Arredondar `valor × 100` para o inteiro mais próximo.
- **Exibição**: `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })` → `R$ 1.234,56`. Em tabelas, sem símbolo e com 2 casas: `1.234,56`. Preço médio: até 4 casas (`R$ 125,3333`). Em campos de digitação, sempre `1.234,56` (nunca oculto).
- **Campo de valor** (componente `CampoValor`): mostra o valor salvo; ao focar, permite editar; **grava ao sair do campo** e só se o valor mudou. Campo vazio grava `null` (ou 0 onde o campo não admite null). Texto inválido não grava e mostra "Valor não reconhecido; o anterior foi mantido."
- **Campo numérico** (`CampoNumero`, para percentuais, dias, horas): mesma ideia; percentuais aparecem e são digitados em % (0,12 aparece como 12) com o rótulo seguido de " (%)".

### 4.2 Percentuais

Frações no dado; exibição com 1 casa e vírgula: `0.0793` → `7,9%`.

### 4.3 Datas

- Hoje = data local do aparelho, `"AAAA-MM-DD"`.
- Mês por extenso: `"novembro de 2026"` (minúsculo; capitalizar quando começa frase, como no título do topo e na lista de IR).
- Mês curto: `"dez/2026"`. Dia e mês: `"05/11"`. Data completa: `"30/04/2027"`.
- Somar meses vira o ano corretamente (`2026-12` + 1 = `2027-01`).

---

## 5. Regras dos gastos

### 5.1 Categorias (ordem fixa, a da planilha)

| id | Nome | Tem meta |
|---|---|---|
| `aluguel` | Aluguel | sim |
| `alim` | Alimentação | sim |
| `gas` | Gás | sim |
| `energia` | Energia | sim |
| `internet` | Internet | sim |
| `celular` | Celular | sim |
| `saude` | Saúde | sim |
| `educ` | Educação e academia | sim |
| `cartao` | Cartão | sim |
| `outros` | Outros | sim |
| `viagens` | Viagens | **não** |
| `transporte` | Transporte | sim |

Na tela de lançar, "Comi na rua" aparece como escolha própria logo depois de Alimentação; ao salvar vira `categoria: "alim"` + `comiNaRua: true`. "Comi na rua" soma no total de Alimentação e também é mostrado à parte ("Comi na rua: R$ …").

### 5.2 Resumo do mês

- **Gasto no mês** = soma de todos os lançamentos do mês (todas as categorias, inclusive Viagens e Cartão).
- **Meta do mês** = soma de todas as metas em `config.metas`.
- **Diferença para a meta** = meta do mês − gasto no mês.
- **Renda** = `cvm + extra`; se `cvm` for `null`, a renda é "sem valor".
- **Flutuável líquido** = renda − gasto no mês; "sem valor" enquanto `cvm` for `null` (com a dica "Informe a renda do mês em Gastos, na aba Mês.").
- Mudar uma meta vale para todos os meses, inclusive os passados (metas não são guardadas por mês).

### 5.3 Contas do mês

Contas válidas no mês = `config.contas` sem `meses` ou cujo `meses` inclui o número do mês. **Pendentes** = válidas e sem `true` em `meses[mes].contas[nome]`.

### 5.4 Cartão de crédito: o que abate da fatura

Ideia: a fatura do cartão inclui gastos que já foram lançados nas suas categorias (Alimentação, Transporte etc.). Para não contar duas vezes, esses gastos são "abatidos" da fatura, e só a sobra vira um gasto na categoria Cartão no mês seguinte.

**Um lançamento abate da fatura?** (`abateDaFatura`)
1. Categoria `cartao`: nunca.
2. Se o campo `abater` existe: vale ele.
3. Sem `abater` (lançamentos antigos): Alimentação abate se tiver `data` e não tiver `foraDoCartao`; Viagens e Transporte abatem; as demais não.

**Valor padrão da caixinha "Abater da fatura" num gasto novo**: marcada para Alimentação (inclui Comi na rua), Viagens e Transporte; desmarcada nas outras; escondida em Cartão. O usuário pode mudar em qualquer lançamento.

**Semanas do calendário** (`semanasDoMes`): 5 semanas de domingo a sábado. Semana 1 vai do dia 1 até o primeiro sábado; as seguintes têm 7 dias; a semana 5 vai até o último dia do mês e absorve o que passar dela. Se a semana 5 começa depois do fim do mês, ela fica "sem dias".

```
primeiroSabado = 7 − diaDaSemana(dia 1)        // domingo = 0
semana 1: de 1 até min(primeiroSabado, diasNoMes)
semana i (2..4): de primeiroSabado + 7·(i−2) + 1 até min(primeiroSabado + 7·(i−1), diasNoMes)
semana 5: de primeiroSabado + 22 até diasNoMes
```

**Cálculo** (`resumoDoCartao`), com `c` = `mes.cartao`:
- `abatidos` = lançamentos do mês que abatem, ordenados por data decrescente (sem data no fim) e, empatando, pelo mais recente criado.
- `lancado[i]` = soma da Alimentação **com data no mês** e que abate, na semana `i` (pela regra acima).
- `uber` ("Demais lançamentos abatidos") = soma dos abatidos que **não** são Alimentação com data no mês + `c.ajusteUber`.
- `abater` ("Abater deste mês") = `uber + c.saudeAcademia + Σ lancado + Σ c.semanas + c.ajusteAbater`.
- `atualizado` ("Cartão atualizado") = `c.fatura + c.ajusteFatura − abater`; "sem valor" se `fatura` for `null`.
- Total de cada semana na tabela = `lancado[i] + c.semanas[i]`.
- Campo "Saúde, academia e celular": aparece só para meses até `2026-11` **ou** se o valor gravado for diferente de 0. De dezembro de 2026 em diante, o usuário marca "Abater da fatura" no próprio lançamento.

**Botão "Lançar em Cartão de {mês seguinte}"** (aparece quando há `atualizado`): grava o lançamento `{ id: "cartao-{mes}", mes: {mesSeguinte}, data: "{mesSeguinte}-01", valor: atualizado, categoria: "cartao", obs: "Fatura de {mes por extenso}" }`. O id fixo faz o botão substituir em vez de duplicar.

### 5.5 Caixinha de viagem

- **Saldo** = Σ `poupViagem` de **todos** os meses (todos os anos) − Σ abatido de **todas** as viagens.
- Abatido de uma viagem = `abatido` se existir; senão, `gasto` se `abater` for `true`; senão 0.
- Gastos lançados na categoria Viagens **não** mexem na caixinha (são despesa do mês e entram no total). Excluir uma viagem devolve o abatido ao saldo. O saldo não zera na virada do ano.

### 5.6 Visão do ano

Com `ano` = ano do mês selecionado e `mesAtual` = mês de hoje:
- **Meses fechados** = meses do ano anteriores a `mesAtual` (0 em janeiro do ano corrente; 12 num ano já encerrado).
- Para cada categoria: gasto de cada um dos 12 meses; **acumulado**; **média** = soma dos meses fechados ÷ número de meses fechados (arredondada; "sem valor" se 0 meses); **meta**; **previsto** = meta × 12.
- **Totais** ("Acumulado, sem Viagens"): somam as 11 categorias com meta, **sem Viagens**. Média idem.
- **Viagens no ano**: acumulado da categoria Viagens, mostrado à parte.
- **Renda acumulada** = Σ (`cvm` ou 0) + `extra` dos meses do ano. **Flutuável líquido acumulado** = renda acumulada − acumulado sem Viagens.
- Texto "Previsto para o ano": gasto = meta total × 12; renda = `rendaPrevistaMensal` × 12; flutuável = renda prevista − gasto previsto.
- **Poupado em {ano}**: "Reserva" = Σ `poupado` do ano; "Saldo da caixinha de viagem" (5.5); tabela mês a mês com Reserva (`poupado`) e Poup. viagem.
- **Mês a mês** (só em tela larga, ≥ 900 px): linhas das 11 categorias + Viagens, colunas jan…dez + Acumulado; célula vazia quando 0; célula em vermelho quando o valor do mês passou da meta da categoria. Linha **Total inclui Viagens** (diferente do "Acumulado, sem Viagens"). Abaixo, **Destinações**: Social, Cartão Elis, Poupado, Poup. viagem por mês, com acumulado e a linha "Total destinado".
- Dois gráficos de barras horizontais por categoria (seção 10.4): "Meta mensal e média mensal" e "Previsto no ano e acumulado".

---

## 6. Regras dos investimentos

### 6.1 Caixas

Caixas possíveis de uma posição = nomes dos objetivos (na ordem) + `"Convexo"` + `"A alocar"`. Comparação de nomes de ativos ignora maiúsculas e espaços nas pontas.

### 6.2 Painel (`painel`)

- `daCaixa(nome)` = soma do `valor` das posições com aquela `caixa`.
- **Total** = soma de todas as posições.
- **Base do convexo** = total − saldo dos objetivos com `foraDoConvexo`.
- **Meta do convexo** = `round(alvoConvexo × base)`. **% do convexo** = convexo ÷ base (sem valor se base = 0).
- **Status do convexo**: `% < minConvexo` → "Abaixo da faixa"; `% > maxConvexo` → "Acima: colher"; senão "OK".
- **Cada objetivo**: atual, meta, falta = max(0, meta − atual). Status: "OK" se atual ≥ meta, senão "Abaixo da meta". Exceção: o objetivo de id `carro` com atual ≥ 105% da meta mostra "OK (o excedente pode ir para a reserva ao vencer)".
- **A alocar**: sem meta; status "Distribuir (veja a sugestão)" se > 0, senão "OK".
- **Status total**: "OK" se a soma das caixas = total; senão "ATENÇÃO: há posição sem caixa".
- **Ativos do convexo**: valor de cada ativo = soma das posições cujo nome é igual ao do ativo (ou, na lista legada, cuja `classe` é a da lista). `naProporcao` = soma desses valores. Para cada ativo: % = valor ÷ naProporcao; diferença = % − alvo. Status: sem posição → "Ainda sem posição"; |diferença| ≤ tolerância → "OK"; diferença < 0 → "Abaixo: priorizar no aporte"; senão "Acima: pausar aportes".
- **Fora da proporção** = max(0, convexo − naProporcao) (ex.: uma ação brasileira na caixa Convexo); mostrado como "Aposta: X% do convexo".
- **Vencimentos próximos**: posições com vencimento entre hoje e hoje + `alertaVencimentoDias` (inclusive): quantidade e soma.
- **Alerta por posição**: sem vencimento ou valor 0 → nada; vencimento passado → "VENCIDO"; dentro do prazo de alerta → "Vence em breve".
- **Exposição por instituição** (FGC): instituições = lista de `config` + as das posições. Com FGC = soma das posições com `fgc: true`; total; folga = `limiteFgc − comFgc`. Status: comFgc = 0 → "Sem FGC"; > limite → "Acima do FGC"; > 80% do limite → "Abaixo, mas perto do limite"; senão "OK". A tela lista só instituições com total > 0.

### 6.3 Sugestão para o aporte do mês (`sugestaoDeAporte`)

Entradas: aporte novo (pode ser vazio = 0) e preço de cada ativo do convexo (o digitado vale mais que a cotação salva).

1. **Total a distribuir** = aporte novo + saldo de "A alocar".
2. **Lado convexo** = 0 se total ≤ 0 ou se o convexo está "Acima: colher"; senão `min(total, tetoConvexo, max(falta do convexo, round(alvoConvexo × total)))`.
3. **Divisão do convexo entre os ativos**, na ordem da lista: para cada ativo (menos o último), `falta = max(0, round((naProporcao + ladoConvexo) × alvo) − atual)` e recebe `min(resto, falta)`; o último recebe o resto. Cotas = `floor(valor ÷ preço)`; sem preço, "informe o preço".
4. **Objetivos**, na ordem da lista: cada um (menos o último) recebe `min(resto, falta)`; o último recebe todo o resto.
5. **Sobra** só existe se não houver objetivo: "Sem destino: crie um objetivo em Mais › Metas".
6. Nota fixa: "Compre em cotas inteiras. A sobra do arredondamento fica para o mês seguinte."

### 6.4 Compras: resumo por ativo (`resumoPorAtivo`)

Considera só compras e vendas (proventos não mexem em cotas nem preço médio). Para cada ativo (ordem alfabética):
- **Cotas** = compradas − vendidas.
- **Custo das compras** = soma do total das compras.
- **Preço médio** = custo das compras ÷ cotas compradas (todas as compras da história; com fração de centavo).
- **Venda liberada em** = data da última compra + 30 dias, só se cotas > 0 (regra interna de investimentos do usuário: vender só 30 dias depois da última compra do mesmo ativo, salvo queda de 10% ou mais, ou despesa urgente). Status: "Liberado" se hoje ≥ essa data, senão "Aguardar"; sem cotas, "Sem posição".
- **Lucro ou prejuízo** (com cotação e cotas > 0): custo = round(cotas × preço médio); valor = round(cotas × cotação); diferença = valor − custo; % = cotação ÷ preço médio − 1. Texto: "Lucro de R$ X (+Y%) sobre o preço médio", "Prejuízo de R$ X (−Y%) …" ou "No zero a zero".
- Ativos com cotas = 0 ficam recolhidos em "N ativos vendidos por inteiro".
- **Atualizar cotações**: para cada ativo com cotas > 0, busca na brapi e grava `config.cotacoes[ATIVO] = { preco: round(preço × 100), em: agora ISO }`. Sem token: "Cadastre o token da brapi em Mais, na parte Metas e parâmetros." Falhas: "Sem cotação para X, Y. O preço digitado continua valendo."
- **Aplicar aos saldos**: para cada ativo com cotas > 0 e cotação, acha a posição de mesmo nome (maiúsculas) e grava `valor = round(cotas × cotação)`. Todas as gravações formam **um só passo** de desfazer. Mensagem: "N saldos atualizados em Posições." ou "Nenhuma posição tem cotação para aplicar."
- **Nova operação**: data, ativo (salvo em maiúsculas), operação (Compra, Venda, Dividendo, JCP), quantidade (escondida em proventos) e valor ("Valor total, com custos"; "Valor recebido"; no JCP "Valor recebido, já sem o imposto"). Validação: "Preencha data, ativo, quantidade e valor total." / "Preencha data, ativo e valor recebido."
- Lista "Operações de {ano}": só as do ano selecionado, mais recentes primeiro; aviso "Há operações de 2025. Troque o ano no topo para ver." Cada linha: "Compra de 100 BBAS3" / "Dividendo de BBAS3", valor, data e preço por cota, botão Excluir.

### 6.5 Histórico (fechamentos)

- **Fechar o mês** grava `historico/{mes}` com a foto atual (`fotoDoMes`): `caixas` = saldo de cada objetivo pelo nome, `foraDoConvexo` = total − base do convexo, `convexo`, `aAlocar`, e o `aporte` e `saidas` digitados. O campo "Patrimônio do mês" escolhe a origem: "Usar os saldos atuais de Posições" (a foto; padrão do mês atual e do anterior), "Manter os saldos já gravados neste mês" (só quando já há foto; muda apenas aporte e saídas; padrão dos meses mais antigos com foto) ou "Digitar o total daquele mês" (grava `patrimonio`, que pode ficar vazio; padrão dos demais meses antigos). Se o mês já está fechado, o botão vira "Refazer o fechamento" (substitui).
- **Total de um fechamento** = Σ objetivos + convexo + aAlocar (no formato antigo, os objetivos são `reserva`, `carro`, `ape`). Com `patrimonio` presente, o total é ele; `null` = sem total.
- **Rendimento estimado** de um mês com total = total − último total conhecido − aportes + saídas, somando os aportes e saídas de todos os meses desde aquele total. Sem valor no primeiro total e nos meses sem total. Se o último total não é do mês imediatamente anterior, a tela acrescenta "desde {mês}".
- **% do convexo** = convexo ÷ (total − foraDoConvexo); no formato antigo, total − carro. Sem valor nos fechamentos digitados.
- **Resumo do ano** (`resumoDoAnoHistorico`): início = total do último fechamento **antes** de janeiro do ano; se não houver, o do primeiro fechamento do ano. Fim = último fechamento do ano. Só contam fechamentos com total. Aportes e saídas = somas de todos os meses do ano. Também mostra "Avanço do patrimônio no ano" (fim − início), "Renda total do ano, CVM e extra" (Σ `cvm` + `extra` de `meses`) e "Aportes sobre a renda do ano" (aportes ÷ renda, em %); as duas linhas de renda somem quando a renda do ano é 0. Rótulos:
  - início vindo do ano anterior → "Patrimônio no início do ano";
  - início no próprio ano → "Patrimônio no primeiro fechamento, {mês}" (só se houver mais de 1 mês fechado) e a nota "Sem fechamento de dezembro de {ano−1}, o ano começa a contar do primeiro mês fechado.";
  - fim → "Patrimônio no último fechamento, {mês}".
- Lista dos fechamentos do ano (mais recente primeiro): mês, total, barra de composição por caixa, "Aporte X, saídas Y, rendimento estimado Z, convexo em W% da base do patrimônio." Fechamento digitado não tem barra; sem total, mostra "só aporte" no lugar do valor.
- Mudar os objetivos não altera fechamentos já gravados.

---

## 7. Imposto de renda (aba IR)

Estimativa para conferência, declaração simplificada, operações comuns em bolsa. **Não trata** day trade, o IR retido na fonte de 0,005% nem feriados.

### 7.1 Tipo do ativo

Se o usuário escolheu (`config.tiposIR`), vale a escolha. Senão, pelo código: 4 letras + dígito 3 a 8 → Ação; termina em `11` → ETF; 4 letras + 2 dígitos → BDR; outro → Ação. Rótulos: Ação, ETF, BDR, FII.

### 7.2 Custo e carteira

Percorre compras e vendas em ordem de data (no mesmo dia, compra antes da venda), por ativo:
- Compra: quantidade += q; custo += total.
- Venda: vendida = min(q, quantidade); custo da venda = round(custo × vendida ÷ quantidade); resultado = total da venda − custo da venda; marca "sem compra" se vendeu mais do que tinha ("Falta registrar a compra: o custo está incompleto"). Depois: quantidade −= vendida; custo −= custo da venda; se a quantidade zerou, o custo volta a 0 (o preço médio recomeça).
- **Bens e direitos** em uma data = quantidade e custo de cada ativo com quantidade > 0 nessa data.

### 7.3 Apuração mensal

Para cada mês com venda, em ordem, carregando dois "prejuízos a compensar" (comum: ação + ETF + BDR; e FII) e um "imposto pendente":
- Vendas de ações no mês = soma do total vendido em ações.
- Isento se vendas de ações ≤ R$ 20.000,00 (`2000000`) **e** resultado das ações > 0; nesse caso o lucro das ações vai para "lucro isento" e sai da base. Prejuízo de ações nunca é isento: entra na base.
- Resultado comum = (ações, se não isento) + ETF + BDR. Resultado FII à parte.
- Base comum = resultado comum − prejuízo comum acumulado; novo prejuízo comum = max(0, −base). Mesmo para FII.
- Imposto = round(max(0, base comum) × 15% + max(0, base FII) × 20%) + pendente.
- Se imposto ≥ R$ 10,00 (`1000`) → há DARF a pagar e pendente volta a 0; senão o imposto vira pendente e soma no próximo mês com venda.
- Vencimento do DARF = último dia útil (segunda a sexta) do mês seguinte, sem considerar feriados. Código 6015.
- Situação mostrada: "DARF pago" (marcado); "DARF vencido em dd/mm/aaaa" (passou); "DARF até dd/mm/aaaa"; "Abaixo de R$ 10,00: soma no mês seguinte"; "Prejuízo a compensar"; "Isento"; "Sem imposto".
- Botão por mês com DARF: "Marcar DARF como pago" / "Desmarcar pagamento" (grava `config.darfsPagos`).
- **DARF em aberto** (aviso no Início): primeiro mês com DARF a pagar, não marcado como pago, com hoje ≤ vencimento e o mês de hoje posterior ao mês da venda.

### 7.4 Outras seções da aba

- **Bens e direitos em 31/12/{ano}**: para cada ativo presente em 31/12 do ano anterior ou do ano: custo nas duas datas, seletor de tipo, e "Discriminação: N cotas de X, custo médio de R$ Y por cota." (ou "Vendido até 31/12/{ano}."). Nota: pelo custo de aquisição, nunca pelo valor de mercado.
- **Renda fixa e contas**: posições com valor > 0 cujo nome não é um ativo negociado; mostra o saldo atual "só para conferir" (usar o informe de 31/12 de cada banco).
- **Proventos de {ano}**: por ativo, "Dividendos, rendimentos isentos" e "JCP, tributação exclusiva (valor líquido)".
- **Documentos para juntar**: informe do empregador; informe de cada instituição com posição > 0; informe da corretora e notas de corretagem; DARFs pagos; informes e bens dos dependentes. Nota: na simplificada, saúde e educação não reduzem o imposto; não substitui informes nem contador.

---

## 8. Avisos do Início ("Pede atenção")

O bloco aparece quando há qualquer item:
1. Cada categoria com gasto acima da meta: "{Categoria} passou da meta."
2. Contas pendentes: "Contas sem OK: A, B, C."
3. Só no mês corrente e fora do modo consulta:
   - DARF em aberto (primeiro da lista): "DARF de {mês}: cerca de R$ X, até dd/mm/aaaa. Veja Investimentos › IR."
   - Backup: sem registro neste aparelho → "Sem registro de backup neste aparelho. Baixe um em Mais › Dados."; último backup há mais de 30 dias → "O último backup deste aparelho foi há N dias. Baixe outro em Mais › Dados."
   - Fechamento: se existe algum fechamento anterior ao mês passado e o mês passado não foi fechado → "Falta fechar {mês passado} em Investimentos › Histórico."

O registro de backup é por aparelho (`localStorage`), gravado ao baixar o backup.

---

## 9. Recursos transversais

### 9.1 Desfazer e refazer

- Pilha em memória, por aparelho e por conta, com até **10** ações. Some ao fechar o app, ao trocar de conta e ao importar dados.
- Toda gravação ou exclusão feita pelo usuário passa por uma função única `alterar(caminho, dados | null, antes?)`, que registra `{ caminho, antes, depois }` (`antes` = documento atual ou `null` se não existia; `depois` = `null` se excluído).
- Gravações disparadas no mesmo clique (mesmo ciclo de eventos) formam **uma** ação. Se o mesmo documento é gravado duas vezes na mesma ação, vale o primeiro "antes" e o último "depois".
- Desfazer regrava todos os "antes" da última ação; refazer regrava os "depois". Fazer uma alteração nova limpa o que podia ser refeito.
- Aviso após desfazer/refazer: "Desfeito: gasto excluído", "Refeito: viagem alterada", "Desfeito: 3 alterações". Nomes por coleção: lancamentos → gasto; meses → mês; config → metas (feminino plural: incluídas/alteradas/excluídas); viagens → viagem; posicoes → posição; operacoes → compra ou venda; historico → fechamento do mês; listas → lista.
- Depois de salvar, alterar ou excluir um gasto, de excluir uma viagem, posição ou operação, aparece um aviso de 6 s com botão "Desfazer".

### 9.2 Ocultar valores (olho)

Botão de olho no topo. Ligado, todo valor em reais mostrado vira `R$ ••••` (tabelas: `••••`; preço médio: `R$ ••••`). Campos de valor ficam mascarados (estilo de senha) e mostram o número só enquanto se digita. Percentuais, quantidades de cotas, gráficos e textos livres continuam visíveis. A escolha fica no aparelho (`financas-ocultar` = `"1"`).

### 9.3 Cor do app

Mais › Conta › "Cor do app": Neutro (padrão), Azul, Esmeralda, Roxo, Dourado. Troca só a cor de destaque (seção 11.1). Guardada por aparelho (`financas-tema`), aplicada antes de desenhar a tela; valor desconhecido volta ao Neutro.

### 9.4 Modo consulta (conta só leitura)

Quando a conta logada tem `leitores/{uid}` com `dono`, o app abre os dados do dono e:
- mostra a etiqueta "Consulta" no topo;
- esconde o botão Lançar, desfazer e refazer, todos os formulários e os botões de ação (exceto os marcados para sempre aparecer, como "Instalar o app" e "Sair…"), e bloqueia o toque nos campos (menos o campo de busca do Guia);
- não mostra os lembretes de backup, fechamento e DARF;
- continua permitindo Exportar para Excel e Baixar backup; esconde Importar;
- qualquer tentativa de gravar mostra "Modo consulta: nada é alterado." (a trava real está nas regras do banco).
- O resultado da consulta a `leitores/{uid}` fica em cache no aparelho (`financas-acesso-{uid}`); sem resposta em 4 s (ou sem internet no primeiro uso), segue como dono da própria conta até a resposta chegar.

Na versão offline, este modo não existe.

### 9.5 Indicador de sincronização (só versão Firebase)

Etiqueta no topo: "Salvo" (verde), "Salvando…" (neutro, há gravação pendente), "Sem conexão" / "Sem conexão, envio pendente" (âmbar), "Modo local" (âmbar, sem Firebase). Erro ao gravar: aviso "Não foi possível gravar. Tente de novo."

---

## 10. Telas, botões e textos

### 10.1 Estrutura geral

```
┌──────────── topo ────────────┐
│  ‹  Novembro de 2026  ›      │   seletor de mês ou de ano (depende da tela)
│  👁  ↶  ↷   [Salvo]          │   olho, desfazer, refazer, etiqueta de sincronização
├──────────────────────────────┤
│  conteúdo da aba             │
│                              │
├──────────────────────────────┤
│ Início  Gastos  (+)  Invest.  Mais │  barra inferior (celular)
└──────────────────────────────┘
```

- **Navegação**: 4 abas + botão central redondo "Lançar" (ícone +) entre Gastos e Investimentos. No celular, barra fixa no rodapé com ícone acima do nome; no computador (≥ 900 px), barra lateral fixa à esquerda (14 rem) com o nome "Finanças" no alto e os botões em linha (ícone à esquerda do nome). Aba ativa em cor de destaque.
- Ícones (SVG 24×24, traço, sem preenchimento): Início = casa (`M4 11 12 4l8 7v9h-5v-6H9v6H4z`); Gastos = três linhas (`M5 6h14M5 12h14M5 18h9`); Investimentos = barras (`M4 19h16M7 16v-5M12 16V6M17 16v-8`); Mais = três pontos; Lançar = `M12 5v14M5 12h14`; olho = `M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z` + círculo r=3 (riscado com `M4 4l16 16` quando oculto); desfazer = `M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3`; refazer = `m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3`.
- **Mês selecionado** começa no mês de hoje e é um só para o app; o ano de todas as telas é o ano desse mês. O topo mostra só o que a tela aberta usa: setas de **mês** em Início, Gastos (Lançamentos e Mês) e Investimentos › Histórico; setas de **ano** (andam 12 meses e mostram só "2026") em Gastos › Ano, Investimentos › Compras e IR e Mais › Viagens; **sem setas**, só com o nome da área, em Investimentos › Painel e Posições e nas demais seções de Mais.
- **Abas internas** (Gastos, Investimentos, Mais) são uma barra de "pílulas" segmentada; a selecionada tem fundo mais claro, texto em destaque e um sublinhado de 2 px na cor de destaque.
- Mensagens de estado vazio: "Nenhum gasto em {mês}" + "Use o botão Lançar para registrar o primeiro."; sem config: "Faltam as metas e as contas" / "Importe a carga inicial em Mais para preencher esta tela."; sem investimentos: "Faltam as metas dos investimentos".

### 10.2 Lançar gasto (folha que sobe do rodapé; no computador, janela centralizada)

- Título "Lançar gasto" (ou "Alterar gasto") e botão de texto "Cancelar". Tocar fora fecha.
- **Valor**: campo grande "R$ 0,00", foco automático, teclado decimal.
- **Categoria**: pílulas de escolha única (as 12 categorias + "Comi na rua" após Alimentação). Num gasto novo, vem selecionada a última categoria usada neste aparelho (`financas-ultima-categoria`; padrão Alimentação).
- **Data** (padrão hoje) e **Observação** (opcional), lado a lado.
- Caixinha **"Abater da fatura"** (5.4), escondida em Cartão.
- Botões: "Excluir" (só ao alterar, estilo perigo) e "Salvar gasto"/"Salvar alteração" (principal).
- Erros: "Digite o valor do gasto, como 45,90." / "Escolha a data do gasto." O gasto entra no mês da data, mesmo que outro mês esteja no topo; nesse caso o aviso diz "Gasto salvo em {mês}". Um lançamento antigo sem data pode ser alterado sem data e continua no mês original.

### 10.3 Início

1. "Gasto no mês" + valor grande em destaque + "N lançamentos".
2. Cartão de resumo: Meta do mês; Diferença para a meta; **Flutuável líquido** (em negrito).
3. "Pede atenção" (seção 8), em bloco âmbar com faixa lateral.
4. Lista por categoria (só as que têm gasto > 0 ou meta): nome e valor; barra de progresso contra a meta (verde; vermelha quando passou) e texto "Meta de R$ X, restam R$ Y" ou "Acima da meta em R$ Z" (vermelho); categorias sem meta: "Sem meta mensal."; Alimentação com "Comi na rua: R$ X" quando houver.

### 10.4 Gastos

Abas: **Lançamentos | Mês | Ano**.

- **Lançamentos**: lista em cartão, mais recentes primeiro (sem data no fim, agrupados por categoria). Cada linha: dia "05/11" (ou "sem dia"), categoria (ou "Comi na rua") com observação menor abaixo, valor à direita. Tocar abre a edição. Cartão final "Total".
- **Mês**:
  - "Renda e destinações": campos CVM, Extra, Social, Cartão Elis, Poupado, Poup. viagem (grade de 2 colunas); "Gasto no mês"; **"Flutuável líquido"**.
  - "Contas do mês": caixas de marcar com o nome de cada conta válida.
  - "Cartão": campos Fatura e (até nov/2026) "Saúde, academia e celular"; tabela "Alimentação no cartão | Lançado | Ajuste | Total", uma linha por semana ("Semana 1 / dias 1 a 7" ou "sem dias"), Ajuste editável (aceita negativo); nota "Lançado é a Alimentação daquela semana marcada para abater da fatura."; seção recolhível "Ver o que foi abatido (N lançamentos)" com a lista (tocar abre o gasto), "Total dos lançamentos abatidos" e a dica "Toque num lançamento para abrir e desmarcar "Abater da fatura"."; seção recolhível "Ajustes manuais" (Nos demais lançamentos abatidos; No total a abater; Na fatura); resultados "Demais lançamentos abatidos", "Abater deste mês", **"Cartão atualizado"**; botão "Lançar em Cartão de {mês seguinte}".
  - "Notas da planilha", se o mês tiver `notas`.
- **Ano**: bloco "{ano} até agora" (Acumulado, sem Viagens; Média dos N meses fechados / Média do mês fechado; Meta mensal; Viagens no ano; Renda acumulada, CVM e extra; Flutuável líquido acumulado; texto "Previsto para o ano…"); gráfico "Meta mensal e média mensal"; gráfico "Previsto no ano e acumulado"; bloco "Poupado em {ano}"; bloco "Mês a mês" (só computador).
  - Gráficos comparativos: uma linha por categoria (11, sem Viagens), duas barras horizontais finas por linha (referência em âmbar `#c98500`, realizado em verde `#199e70`), com o número sem símbolo ao lado de cada barra e legenda no alto. Escala comum = maior valor do gráfico.

### 10.5 Investimentos

Abas: **Painel | Posições | Compras | Histórico | IR**.

- **Painel**: "Patrimônio total" (valor grande) + "Base do convexo, sem Carro: R$ X"; "Pede atenção" (vencimentos e posição sem caixa); "Composição do patrimônio" (barra única segmentada por caixa + legenda com valor e %); "Caixas e metas" (cada caixa: valor, barra de progresso, "X% da meta de R$ Y, faltam R$ Z", etiqueta de status); "Lado convexo" ("Convexo na base do patrimônio", "{ATIVO} dentro do convexo", com "Atual X%, alvo Y%" e status; "Fora da proporção" se houver); "Exposição por instituição" (valor, "Com FGC R$ X, folga de R$ Y" ou "Sem cobertura do FGC", status; nota "Tesouro, ETFs e ações não têm FGC. O Tesouro é garantido pelo governo."); "Sugestão para o aporte do mês" (campos Aporte novo — ajuda "Deixe vazio se o dinheiro já está em A alocar." — e "Preço de {ATIVO}"; resultados: Total a distribuir, Lado convexo, "{ATIVO}, N cotas", cada objetivo).
- **Posições**: "Total aplicado"; lista (ordem por `ordem`): nome em negrito, % do total, "instituição, caixa[, vence em dd/mm/aaaa (N dias)]", campo "Valor atual" editável na própria lista, alerta de vencimento, botões Editar e Excluir; botão "Nova posição". Editor (folha "Nova posição"/"Alterar posição"): Investimento (nome), Instituição, Classe, Caixa e Liquidez (listas de opções; a nova posição começa com a primeira de cada), Valor atual, Rentabilidade, Vencimento, "Coberto pelo FGC", Observação; erro "Preencha o nome e o valor atual."; Excluir no editor. Excluir uma posição não apaga operações nem fechamentos.
- **Compras**: 6.4. Nota no topo: "Regra da CVM: vender só 30 dias depois da última compra do mesmo ativo, salvo queda de 10% ou mais, ou despesa urgente. Guarde as notas de corretagem."
- **Histórico**: "Fechar {mês}" com a escolha "Patrimônio do mês" (6.5), campos "Patrimônio no fim do mês" (só ao digitar), "Aporte do mês" e "Saídas do mês" (ajuda "Dinheiro gasto dos investimentos."), botão "Fechar o mês"/"Refazer o fechamento"; "Evolução por caixa em {ano}" (6.5).
- **IR**: seção 7.

### 10.6 Mais

Abas: **Viagens | Metas | Listas | Dados | Conta | Guia**.

- **Viagens**: "Viagens de {ano}"; "Saldo da caixinha de viagem" (negrito); lista das viagens **do ano selecionado** (mais recentes primeiro): linha com o destino, "Data: dez/2026" alinhada numa coluna (no computador o destino ocupa no mínimo 20 rem) e o gasto à direita; itens legados; anotações com quebras de linha; "Abatido da caixinha: R$ X"; botões Editar e Excluir. Formulário: Nova viagem (destino), Mês, Gasto total, Abater da caixinha, Anotações (área de texto de 5 linhas, exemplo "Hotel: 574,55 (2 diárias)\nÔnibus: 174,00"); botão "Adicionar viagem" / "Salvar alterações" + "Cancelar".
- **Metas**: "Metas de gastos por mês" (um campo por categoria, sem Viagens; "Meta total do mês"; "Viagens não tem meta mensal."; "Renda prevista por mês"); "Metas de poupança" (Reserva por mês, Viagem por mês, Mínimo no ano, Viagem no ano, Social, Cartão Elis, Poupado, Poup. viagem); "Contas do mês" (lista com Remover, "só em janeiro" para contas com `meses`; campo "Nova conta" + "Adicionar conta"; não aceita nome repetido); "Parâmetros dos investimentos" (Meta final da reserva, Aporte mensal previsto, Teto mensal para o convexo, Limite do FGC por instituição; percentuais: Alvo do lado convexo, Faixa mínima, Faixa máxima, Tolerância da proporção; "Alerta de vencimento, em dias"); **Objetivos** (lista numerada na ordem do aporte; por objetivo: Meta, Data prevista, "Não conta para o convexo", Subir, Descer, Excluir; "N posições"; formulário Novo objetivo + Meta; máximo 6; não exclui objetivo com posições: "{Nome} tem N posições. Mova para outra caixa, em Investimentos › Posições, antes de excluir."; nome não pode repetir outra caixa, inclusive Convexo e A alocar); **Ativos do lado convexo** (nome e Alvo em %, aviso "Os alvos somam X%. Ajuste para fechar em 100%." quando a soma ≠ 100%, novo ativo entra com o que falta para 100%); **Opções das posições** (listas Instituições, Classes e Liquidez, cada uma com Remover e um campo "Nova instituição"/"Nova classe"/"Nova opção de liquidez" + "Adicionar"; nota "Remover uma opção não muda as posições que já a usam."); "Cotações" (campo "Token da brapi", grava ao sair).
- **Listas**: cada lista (3.2) num cartão com seus itens, "Remover" por item e formulário para acrescentar. Salário mostra "{ano}: X salários mínimos" e a variação para o ano anterior. Ar-condicionado é uma tabela de 12 meses com Horas e Custo por hora editáveis e Valor = horas × custo.
- **Dados**: "Importar dados" (escolher arquivo, resumo "O arquivo tem N registros: X lançamentos, Y meses, Z posições e W compras e vendas, além de metas, viagens e listas.", botão "Importar N registros", estados "Importando…", "N registros importados.", "A importação falhou. Confira a conexão e tente de novo."); "Exportar" (texto "O Excel traz lançamentos, meses, posições, compras e vendas e histórico. O backup guarda tudo e pode ser importado de volta.") com "Exportar para Excel" e "Baixar backup"; estados "Preparando o arquivo…", "Arquivo gerado com N registros.", "Não foi possível gerar o arquivo. Confira a conexão e tente de novo.". Baixar backup grava a data no registro de backup do aparelho.
- **Conta**: e-mail (ou "Modo local, sem login."); aviso de modo consulta; "Cor do app" (pílulas com bolinha colorida; nota "A cor vale só neste aparelho."); "Instalar no aparelho" (já instalado: "O app já está instalado e você está nele agora."; com instalação oferecida pelo navegador: botão "Instalar o app"; senão, passos para iPhone/iPad no Safari, Android no Chrome e computador no Chrome/Edge); "Sair e limpar os dados deste aparelho" (apaga só a cópia local); "Versão X.Y.Z".
- **Guia**: busca sem acento ("Procurar no guia", exemplo "Por exemplo: cartão"); capítulos Começo, Gastos, Viagens, Investimentos, "Metas, listas e dados"; tópicos recolhíveis (abertos quando há busca); "Nada encontrado. Tente outra palavra." O conteúdo do guia resume as regras deste documento em linguagem de usuário.

---

## 11. Visual

### 11.1 Tema e cores (só tema escuro)

| Token | Valor | Uso |
|---|---|---|
| `--fundo` | `#0a0a0a` | Fundo da página |
| `--papel` | `#161615` | Cartões, barras de navegação |
| `--papel-2` | `#1f1f1d` | Campos, pílulas, hover |
| `--tinta` | `#f2f1ec` | Texto principal |
| `--tinta-2` | `#c3c2b7` | Texto de apoio |
| `--tinta-3` | `#9a998f` | Texto terciário |
| `--linha` | `#2a2a28` | Divisórias, trilho das barras |
| `--eixo` | `#3d3d39` | Bordas de campos, linhas de total |
| `--borda` | `rgb(255 255 255 / 0.08)` | Borda fina dos cartões |
| `--destaque` | conforme a cor escolhida | Valor grande, botão principal, aba ativa, links |
| `--destaque-claro` | conforme a cor escolhida | Fundo da aba ativa |
| `--sobre-cor` | `#0a0a0a` | Texto sobre destaque, verde ou vermelho |
| `--ok` / `--ok-claro` | `#52c552` / `rgb(12 163 12 / 0.18)` | Status OK, "Salvo" |
| `--ambar` / `--ambar-claro` | `#f5a34a` / `rgb(245 163 74 / 0.14)` | Avisos |
| `--vermelho` | `#f77474` | Passou da meta, crítico |
| `--raio` | `8px` | Raio dos cartões |

Cores de destaque disponíveis:

| Tema | `--destaque` | `--destaque-claro` |
|---|---|---|
| Neutro (padrão) | `#f2f1ec` | `rgb(242 241 236 / 0.12)` |
| Azul | `#5b9cf5` | `rgb(91 156 245 / 0.15)` |
| Esmeralda | `#1fc99b` | `rgb(31 201 155 / 0.15)` |
| Roxo | `#b08cf5` | `rgb(176 140 245 / 0.15)` |
| Dourado | `#f2c230` | `rgb(242 194 48 / 0.13)` |

Regra: verde e vermelho só significam "bom" e "ruim"; nunca são cor de destaque decorativa. Etiquetas de status: OK/Liberado/Isento/DARF pago → verde; Abaixo/Aguardar/breve/Distribuir/DARF até/Prejuízo a compensar → âmbar; Acima/VENCIDO/ATENÇÃO → fundo vermelho com texto escuro; o resto → neutro. A cor é sempre reforço: o status vem escrito.

**Paleta das caixas** (composição do patrimônio, na ordem: objetivos 1 a 6, depois Convexo e A alocar — por isso o limite de 6 objetivos): `#3987e5`, `#d95926`, `#199e70`, `#c98500`, `#d55181`, `#008300`, `#9085e9`, `#e66767`. Cores fixas por posição, conferidas para daltonismo e contraste no fundo `#161615`.

### 11.2 Tipografia

IBM Plex Sans 400/500/600, 16 px base, números sempre tabulares (`font-variant-numeric: tabular-nums`). Título do mês: 17 px, 600. Valor grande: `clamp(2.5rem, 11vw, 3.5rem)`, 600, cor de destaque. Rótulos de cartão: 15 px, 500, `--tinta-2`. Texto de apoio: 14 px, `--tinta-2`. Sem caixa alta nos rótulos.

### 11.3 Componentes

- **Cartão** (`.bloco`): fundo `--papel`, borda 1 px `--borda`, raio 8 px, padding 16 px, 12 px entre cartões.
- **Linha de resultado**: rótulo à esquerda, valor à direita; linhas separadas por divisória; versão "forte" em negrito.
- **Barra de progresso**: 6 px, raio 3 px, trilho `--linha`, preenchimento verde (`#199e70`) em todas as barras (gastos e caixas), vermelho quando o gasto passou da meta.
- **Pílulas** (categorias, cor do app): altura mínima 44 px, raio total, fundo `--papel-2`, borda `--eixo`; selecionada com fundo de destaque e texto `--sobre-cor` (categorias) ou borda de destaque (cor do app).
- **Botões**: principal (fundo destaque, texto `--sobre-cor`, 600, altura 48 px); secundário (texto e contorno de 1 px na cor de destaque, altura 48 px); perigo (texto e contorno vermelhos); texto (cor de destaque, sublinhado discreto em `--eixo`). Alvo de toque mínimo 44 px.
- **Campos**: fundo `--papel-2`, borda `--eixo`, raio 8 px; números alinhados à direita.
- **Aviso flutuante** (toast): fundo `--papel-2`, borda `--eixo`, sombra, texto + botão "Desfazer" em destaque; some em 6 s.
- **Pede atenção / faixa**: fundo `--ambar-claro`, faixa esquerda de 3 px `--ambar`, raio 6 px.
- **Tabelas**: linhas finas, hover `--papel-2`, linha de total com borda superior de 2 px `--eixo`.
- **Seções recolhíveis**: `<details>/<summary>` com seta.
- Foco visível em todos os controles; movimento reduzido respeitado.

### 11.4 Layout

- Celular: conteúdo com largura máxima de 44 rem, margens de 20 px, barra inferior fixa; folhas sobem do rodapé com fundo escurecido (`rgb(0 0 0 / 0.65)`).
- Computador (≥ 900 px): grade com barra lateral de 14 rem + conteúdo de até 68 rem (padding 16 × 24 px); folhas viram janelas centralizadas; o aviso flutuante vai para o canto inferior direito (24 rem); tabelas com fonte de 13 px.

### 11.5 Ícone

Quadrado preto (`#0a0a0a`) com cantos arredondados (raio 14/64) e três barras horizontais arredondadas em `#f2f1ec`, alinhadas à esquerda, com comprimentos diferentes (como linhas de um livro-caixa): em um quadro de 64, barras de 5 de espessura nas alturas 22, 32 e 42, de x=16 até x=48, 38 e 44. Versão "maskable" sem cantos arredondados. Favicon em SVG com o mesmo desenho.

---

## 12. Dados guardados só no aparelho (localStorage)

| Chave | Conteúdo |
|---|---|
| `financas-dados` | Todos os documentos, no modo local (`{ caminho: dados }`) |
| `financas-ultimo-backup` | Dia do último backup baixado neste aparelho |
| `financas-ocultar` | `"1"` quando os valores estão ocultos |
| `financas-tema` | Id da cor do app |
| `financas-ultima-categoria` | Última categoria usada ao lançar |
| `financas-acesso-{uid}` | Uid do dono que esta conta abre (modo consulta) |

---

## 13. Exportações

### 13.1 Baixar backup

Arquivo `financas-backup-AAAA-MM-DD.json` com `{ versao: 1, origem: "backup de AAAA-MM-DD", docs: [...] }`, contendo **todos** os documentos das 8 coleções, exatamente como estão no banco (inclusive campos legados). É o mesmo formato aceito pela importação.

### 13.2 Exportar para Excel

Arquivo `financas-AAAA-MM-DD.xlsx`, cabeçalhos em negrito, valores em reais como número com formato `#,##0.00`:
- **Lançamentos**: Mês, Data, Categoria (nome), Comi na rua ("Sim"), Valor, Observação — ordenado por mês e categoria.
- **Meses**: Mês, CVM, Extra, Social, Cartão Elis, Poupado, Poup. viagem, Fatura do cartão.
- **Posições**: Investimento, Instituição, Classe, Caixa, Valor atual, Rentabilidade, Vencimento, Liquidez, FGC (Sim/Não), Observação — pela ordem.
- **Compras e vendas**: Data, Ativo, Operação (Compra/Venda/Dividendo/JCP), Quantidade, Total, Observação.
- **Histórico**: Mês, uma coluna por objetivo que aparece em algum fechamento, Convexo, A alocar, Patrimônio, Aporte, Saídas.

---

## 14. Exemplos de verificação

Calculados com o código original (versão 1.13.0). Valores em centavos. Todos os valores, ativos e datas destes exemplos são fictícios: não são dados reais do usuário. Uma recriação correta precisa chegar aos mesmos números.

**14.1 Leitura de valores** (`lerCentavos(texto)` / com negativo permitido):
`"1.234,56"` → 123456 · `"45.9"` → 4590 · `"1.234"` → 123400 · `"R$ 12"` → 1200 · `"abc"` → inválido · `"-340,00"` → inválido / −34000.

**14.2 Semanas do calendário**: novembro de 2026 (dia 1 é domingo) → 1–7, 8–14, 15–21, 22–28, 29–30. Fevereiro de 2026 → 1–7, 8–14, 15–21, 22–28 e a semana 5 "sem dias".

**14.3 Cartão** (mês 2026-11, fatura 300000, ajuste da semana 2 = 1000, demais campos 0). Lançamentos: Alimentação 10000 em 03/11 (abater), Alimentação 5000 em 10/11 (não abater), Transporte 2000 em 05/11 (abater), Outros 7000 em 20/11 (abater), Saúde 3000 em 21/11 (sem marca), Cartão 9999 em 01/11.
→ Lançado por semana = [10000, 0, 0, 0, 0]; Demais lançamentos abatidos = 9000; Abater deste mês = 20000; Cartão atualizado = 280000; abatidos, em ordem: Outros (20/11), Transporte (05/11), Alimentação (03/11).

**14.4 Caixinha**: dois meses com Poup. viagem 100000 cada; viagens com `abatido` 50000, com `abater: true` e gasto 30000, e uma só com gasto 40000 → saldo 120000.

**14.5 Painel e sugestão de aporte**. Objetivos: Reserva (meta 1000000), Carro (meta 500000, não conta para o convexo), Apê (meta 5000000). Convexo: alvo 10%, faixa 8%–12%, teto mensal 100000; ativos WRLD11 80% e GOLD11 20%, tolerância 5%. Posições: Reserva 900000, Carro 500000, Apê 1000000, WRLD11 80000 e GOLD11 20000 (Convexo). Todas no "Banco X" com FGC, menos os ETFs ("Corretora", sem FGC); limite FGC 25000000.
→ Total 2500000; base do convexo 2000000; convexo 5,0% "Abaixo da faixa", meta 200000, falta 100000; WRLD11 80% "OK", GOLD11 20% "OK"; Reserva "Abaixo da meta" (falta 100000); Carro "OK"; Apê "Abaixo da meta" (falta 4000000); A alocar "OK"; Banco X com FGC 2400000, folga 22600000, "OK"; Corretora "Sem FGC".
→ Aporte de 300000 com preços WRLD11 10000 e GOLD11 2500: total 300000; lado convexo 100000 (WRLD11 80000 = 8 cotas; GOLD11 20000 = 8 cotas); Reserva 100000; Carro 0; Apê 100000; sobra 0.

**14.6 IR e compras**. Operações: compra 100 BBAS3 por 200000 em 10/01/2026; venda 100 BBAS3 por 180000 em 10/02/2026; compra 10 WRLD11 por 100000 em 02/03/2026; compra 10 WRLD11 por 120000 em 20/03/2026; venda 10 WRLD11 por 130000 em 01/04/2026.
→ Fevereiro: custo 200000, prejuízo 20000; vendas de ações 180000; prejuízo a compensar 20000; imposto 0; vencimento 31/03/2026.
→ Abril: custo da venda de WRLD11 110000 (preço médio 11000), lucro 20000 (ETF, sem isenção); compensa o prejuízo de 20000; imposto 0; vencimento 29/05/2026.
→ Bens em 31/12/2026: WRLD11, 10 cotas, custo 110000.
→ Resumo por ativo (hoje 28/11/2026, cotação WRLD11 12000): BBAS3 0 cotas, "Sem posição"; WRLD11 10 cotas, preço médio 11000, venda liberada em 19/04/2026, "Liberado", lucro 10000 (+9,1%).
→ Vencimento do DARF: vendas de maio/2026 → 30/06/2026; outubro/2026 → 30/11/2026; dezembro/2026 → 29/01/2027.

**14.7 Histórico**. Novembro/2026: Reserva 900000, Carro 500000 (fora do convexo 500000), convexo 100000, a alocar 0. Dezembro/2026: Reserva 1000000, Carro 510000 (fora 510000), convexo 105000, a alocar 20000, aporte 120000, saídas 10000.
→ Totais 1500000 e 1635000; rendimento de dezembro = 1635000 − 1500000 − 120000 + 10000 = 25000; convexo 10,0% e 9,3% da base.

---

## 15. Limites conhecidos e o que fica fora

- Não há backup automático: o usuário precisa baixar o backup (lembrete a cada 30 dias).
- Desfazer é só do aparelho e da sessão; não desfaz importação.
- IR é estimativa (sem day trade, sem IRRF de 0,005%, sem feriados no vencimento).
- Sem importação de extrato ou fatura (CSV/OFX); tudo é lançado à mão.
- Sem tema claro.
- Lançamentos de anos diferentes do selecionado não são carregados (performance); a troca de ano no topo carrega o outro ano.
- Regras de negócio vindas das planilhas que dependem de data fixa: o campo "Saúde, academia e celular" vale até 2026-11; o status especial da caixa de id `carro` (105% da meta).
- Segurança na versão Firebase: a chave web do Firebase fica no código e é pública por design; a proteção está nas regras do Firestore, no login sem auto-cadastro e na restrição da chave ao domínio do site. O token da brapi fica só nos dados do usuário.

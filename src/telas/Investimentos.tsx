import { useLayoutEffect, useState, type FormEvent } from 'react'
import type { Periodo } from '../App'
import { CampoValor, Composicao, Resultado, Status } from '../componentes'
import type { Config, Historico, MesDoc, Operacao, ParametrosInvest, Posicao } from '../dados/tipos'
import { rendaDoAno } from '../lib/calculos'
import { dataBr, hoje, mesDe, nomeDoMes, somarMes } from '../lib/datas'
import { lerCentavos, numero, porcento, precoMedio, reais } from '../lib/dinheiro'
import {
  alertaDeVencimento,
  diasAte,
  fechamentoDigitado,
  fotoDoMes,
  linhasDoHistorico,
  resumoDoAnoHistorico,
  objetivosNoHistorico,
  painel as calcularPainel,
  resultadoDoAtivo,
  resumoPorAtivo,
  sugestaoDeAporte,
  valorNoHistorico,
  type Painel,
  type ResumoAtivo,
} from '../lib/investimentos'
import { EditorPosicao } from './EditorPosicao'
import { Imposto } from './Imposto'

interface Props {
  posicoes: Posicao[]
  operacoes: Operacao[]
  historico: Historico[]
  meses: MesDoc[]
  config: Config | null
  mes: string
  aoGravar: (caminho: string, dados: object) => void
  aoExcluir: (caminho: string, dados: object, texto: string) => void
  /** Diz ao topo se a visão aberta depende do mês, do ano ou de nenhum dos dois. */
  aoPeriodo: (p: Periodo) => void
}

type Visao = 'painel' | 'posicoes' | 'compras' | 'historico' | 'imposto'
const VISOES: { id: Visao; nome: string; periodo: Periodo }[] = [
  { id: 'painel', nome: 'Painel', periodo: 'nenhum' },
  { id: 'posicoes', nome: 'Posições', periodo: 'nenhum' },
  { id: 'compras', nome: 'Compras', periodo: 'ano' },
  { id: 'historico', nome: 'Histórico', periodo: 'mes' },
  { id: 'imposto', nome: 'IR', periodo: 'ano' },
]

const NOME_DA_OPERACAO: Record<Operacao['tipo'], string> = { compra: 'Compra', venda: 'Venda', dividendo: 'Dividendo', jcp: 'JCP' }
const ehProvento = (tipo: Operacao['tipo']) => tipo === 'dividendo' || tipo === 'jcp'

export function Investimentos(props: Props) {
  const [visao, setVisao] = useState<Visao>('painel')
  const { aoPeriodo } = props
  useLayoutEffect(() => aoPeriodo(VISOES.find((v) => v.id === visao)!.periodo), [visao, aoPeriodo])
  const inv = props.config?.investimentos
  if (!inv)
    return (
      <section className="vazio">
        <h2>Faltam as metas dos investimentos</h2>
        <p>Importe a carga inicial em Mais, na parte Dados, para preencher esta área.</p>
      </section>
    )

  const posicoes = [...props.posicoes].sort((a, b) => a.ordem - b.ordem)
  const p = calcularPainel(posicoes, inv, hoje())

  return (
    <>
      <div className="visoes cinco" role="tablist" aria-label="Visões de Investimentos">
        {VISOES.map((v) => (
          <button key={v.id} role="tab" aria-selected={visao === v.id} onClick={() => setVisao(v.id)}>
            {v.nome}
          </button>
        ))}
      </div>
      {visao === 'painel' && <VisaoPainel p={p} inv={inv} config={props.config!} />}
      {visao === 'posicoes' && <VisaoPosicoes {...props} posicoes={posicoes} p={p} inv={inv} />}
      {visao === 'compras' && <VisaoCompras {...props} posicoes={posicoes} />}
      {visao === 'historico' && <VisaoHistorico key={props.mes} {...props} p={p} />}
      {visao === 'imposto' && (
        <Imposto
          operacoes={props.operacoes}
          posicoes={posicoes}
          config={props.config!}
          ano={props.mes.slice(0, 4)}
          hoje={hoje()}
          aoGravar={props.aoGravar}
        />
      )}
    </>
  )
}

function VisaoPainel({ p, inv, config }: { p: Painel; inv: ParametrosInvest; config: Config }) {
  const [aporte, setAporte] = useState<number | null>(null)
  // Preço digitado aqui vale sobre a cotação guardada.
  const [digitados, setDigitados] = useState<Record<string, number | null>>({})
  const preco = (ativo: string) => (ativo in digitados ? digitados[ativo] : (config.cotacoes?.[ativo]?.preco ?? null))
  const s = sugestaoDeAporte(p, inv, aporte ?? 0, Object.fromEntries(p.ativos.map((a) => [a.nome, preco(a.nome)])))
  const cotas = (n: number | null) => (n === null ? 'informe o preço' : `${n} ${n === 1 ? 'cota' : 'cotas'}`)

  return (
    <>
      <section className="total-mes">
        <h2>Patrimônio total</h2>
        <p className="valor-grande">{reais(p.total)}</p>
        {p.foraDaBase.length > 0 && (
          <p className="apoio">
            Base do convexo, sem {p.foraDaBase.join(', ')}: {reais(p.baseConvexo)}
          </p>
        )}
      </section>

      {(p.vencimentos.quantidade > 0 || p.statusTotal !== 'OK') && (
        <section className="atencao">
          <h2>Pede atenção</h2>
          <ul>
            {p.vencimentos.quantidade > 0 && (
              <li>
                {p.vencimentos.quantidade === 1 ? '1 posição vence' : `${p.vencimentos.quantidade} posições vencem`} em até{' '}
                {inv.alertaVencimentoDias} dias: {reais(p.vencimentos.valor)}.
              </li>
            )}
            {p.statusTotal !== 'OK' && <li>{p.statusTotal}.</li>}
          </ul>
        </section>
      )}

      <section className="bloco">
        <h2>Composição do patrimônio</h2>
        <Composicao partes={p.caixas.map((c) => ({ nome: c.nome, valor: c.atual }))} />
      </section>

      <section className="bloco">
        <h2>Caixas e metas</h2>
        <ul className="razao">
          {p.caixas.map((c) => (
            <li key={c.nome}>
              <div className="linha-razao">
                <span>{c.nome}</span>
                <span className="num">{reais(c.atual)}</span>
              </div>
              {c.meta !== null && c.meta > 0 && (
                <>
                  <div className="barra" role="img" aria-label={`${reais(c.atual)} de ${reais(c.meta)}`}>
                    <span style={{ width: `${Math.min(c.atual / c.meta, 1) * 100}%` }} />
                  </div>
                  <p className="apoio">
                    {porcento(c.atual / c.meta)} da meta de {reais(c.meta)}
                    {c.falta > 0 && `, faltam ${reais(c.falta)}`}
                  </p>
                </>
              )}
              <Status texto={c.status} />
            </li>
          ))}
        </ul>
      </section>

      <section className="bloco">
        <h2>Lado convexo</h2>
        <ul className="razao">
          {[
            { nome: 'Convexo na base do patrimônio', l: p.convexo },
            ...p.ativos.map((a) => ({ nome: `${a.nome} dentro do convexo`, l: a })),
          ].map(({ nome, l }) => (
            <li key={nome}>
              <div className="linha-razao">
                <span>{nome}</span>
                <span className="num">{reais(l.atual)}</span>
              </div>
              <p className="apoio">
                {l.pct === null ? 'Sem posição' : `Atual ${porcento(l.pct)}`}, alvo {porcento(l.alvo)}
              </p>
              <Status texto={l.status} />
            </li>
          ))}
          {p.foraDaProporcao.atual > 0 && (
            <li>
              <div className="linha-razao">
                <span>Fora da proporção</span>
                <span className="num">{reais(p.foraDaProporcao.atual)}</span>
              </div>
              <p className="apoio">Aposta: {porcento(p.foraDaProporcao.pctDoConvexo)} do convexo.</p>
            </li>
          )}
        </ul>
      </section>

      <section className="bloco">
        <h2>Exposição por instituição</h2>
        <ul className="razao">
          {p.fgc
            .filter((f) => f.total > 0)
            .map((f) => (
              <li key={f.instituicao}>
                <div className="linha-razao">
                  <span>{f.instituicao}</span>
                  <span className="num">{reais(f.total)}</span>
                </div>
                <p className="apoio">
                  {f.comFgc > 0 ? `Com FGC ${reais(f.comFgc)}, folga de ${reais(f.folga)}` : 'Sem cobertura do FGC'}
                </p>
                {f.comFgc > 0 && <Status texto={f.status} />}
              </li>
            ))}
        </ul>
        <p className="apoio">Tesouro, ETFs e ações não têm FGC. O Tesouro é garantido pelo governo.</p>
      </section>

      <section className="bloco">
        <h2>Sugestão para o aporte do mês</h2>
        <div className="grade">
          <CampoValor rotulo="Aporte novo" valor={aporte} aoMudar={setAporte} ajuda="Deixe vazio se o dinheiro já está em A alocar." />
          {p.ativos.map((a) => (
            <CampoValor
              key={a.nome}
              rotulo={`Preço de ${a.nome}`}
              valor={preco(a.nome)}
              aoMudar={(v) => setDigitados({ ...digitados, [a.nome]: v })}
            />
          ))}
        </div>
        <Resultado rotulo="Total a distribuir" valor={s.total} forte />
        <Resultado rotulo="Lado convexo" valor={s.convexo} />
        {s.ativos.map((a) => (
          <Resultado key={a.nome} rotulo={`${a.nome}, ${cotas(a.cotas)}`} valor={a.valor} />
        ))}
        {s.objetivos.map((o) => (
          <Resultado key={o.nome} rotulo={o.nome} valor={o.valor} />
        ))}
        {s.sobra > 0 && <Resultado rotulo="Sem destino: crie um objetivo em Mais › Metas" valor={s.sobra} />}
        <p className="apoio">Compre em cotas inteiras. A sobra do arredondamento fica para o mês seguinte.</p>
      </section>
    </>
  )
}

function VisaoPosicoes({ posicoes, p, inv, aoGravar, aoExcluir }: Props & { p: Painel; inv: ParametrosInvest }) {
  const [editando, setEditando] = useState<Posicao | 'nova' | null>(null)
  const agora = hoje()

  return (
    <>
      <section className="bloco sem-linha">
        <Resultado rotulo="Total aplicado" valor={p.total} forte />
        <ul className="posicoes">
          {posicoes.map((pos) => {
            const alerta = alertaDeVencimento(pos, agora, inv.alertaVencimentoDias)
            return (
              <li key={pos.id}>
                <div className="posicao-topo">
                  <strong>{pos.nome}</strong>
                  <span className="apoio num">{p.total ? porcento(pos.valor / p.total) : ''}</span>
                </div>
                <p className="apoio">
                  {pos.instituicao}, {pos.caixa}
                  {pos.vencimento && `, vence em ${dataBr(pos.vencimento)} (${diasAte(pos.vencimento, agora)} dias)`}
                </p>
                <CampoValor
                  rotulo="Valor atual"
                  valor={pos.valor}
                  aoMudar={(v) => aoGravar(`posicoes/${pos.id}`, { ...pos, valor: v ?? 0 })}
                />
                <Status texto={alerta} />
                <div className="botoes">
                  <button className="texto" onClick={() => setEditando(pos)}>
                    Editar
                  </button>
                  <button className="texto" onClick={() => aoExcluir(`posicoes/${pos.id}`, pos, 'Posição excluída')}>
                    Excluir
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
        <button className="secundario" onClick={() => setEditando('nova')}>
          Nova posição
        </button>
      </section>
      {editando && (
        <EditorPosicao
          inicial={editando === 'nova' ? undefined : editando}
          ordem={Math.max(0, ...posicoes.map((x) => x.ordem)) + 1}
          inv={inv}
          aoSalvar={(pos) => {
            aoGravar(`posicoes/${pos.id}`, pos)
            setEditando(null)
          }}
          aoExcluir={(pos) => {
            aoExcluir(`posicoes/${pos.id}`, pos, 'Posição excluída')
            setEditando(null)
          }}
          aoFechar={() => setEditando(null)}
        />
      )}
    </>
  )
}

function VisaoCompras({ operacoes, posicoes, config, mes, aoGravar, aoExcluir }: Props) {
  const agora = hoje()
  const [data, setData] = useState(agora)
  const [ativo, setAtivo] = useState('')
  const [tipo, setTipo] = useState<Operacao['tipo']>('compra')
  const [quantidade, setQuantidade] = useState('')
  const [total, setTotal] = useState('')
  const [erro, setErro] = useState('')
  const [cotando, setCotando] = useState('')
  const resumo = resumoPorAtivo(operacoes, agora)
  const cotacoes = config?.cotacoes ?? {}
  const ano = mes.slice(0, 4)
  const ordenadas = operacoes.filter((o) => o.data.startsWith(ano)).sort((a, b) => b.data.localeCompare(a.data))
  const outrosAnos = [...new Set(operacoes.map((o) => o.data.slice(0, 4)))].filter((a) => a !== ano).sort()
  const emCarteira = resumo.filter((r) => r.cotas !== 0)
  const zerados = resumo.filter((r) => r.cotas === 0)
  function resultado(r: ResumoAtivo) {
    const x = resultadoDoAtivo(r, cotacoes[r.ativo]?.preco)
    if (!x) return null
    const sinal = x.pct > 0 ? '+' : x.pct < 0 ? '−' : ''
    return (
      <p className="apoio">
        <span className={`status status-${x.diferenca > 0 ? 'ok' : x.diferenca < 0 ? 'critico' : 'neutro'}`}>
          {x.diferenca > 0 ? 'Lucro' : x.diferenca < 0 ? 'Prejuízo' : 'No zero a zero'}
        </span>{' '}
        {x.diferenca !== 0 && `de ${reais(Math.abs(x.diferenca))} `}({sinal}
        {porcento(Math.abs(x.pct))}) sobre o preço médio
      </p>
    )
  }

  function adicionar(e: FormEvent) {
    e.preventDefault()
    const qtd = ehProvento(tipo) ? 0 : Number(quantidade.replace(',', '.'))
    const valor = lerCentavos(total)
    if (!data || !ativo.trim() || !(ehProvento(tipo) || qtd > 0) || !valor)
      return setErro(ehProvento(tipo) ? 'Preencha data, ativo e valor recebido.' : 'Preencha data, ativo, quantidade e valor total.')
    const id = crypto.randomUUID()
    const nova: Operacao = { id, data, ativo: ativo.trim().toUpperCase(), tipo, quantidade: qtd, total: valor, obs: '' }
    aoGravar(`operacoes/${id}`, nova)
    setQuantidade('')
    setTotal('')
    setErro('')
  }

  /** Busca na brapi a cotação de cada ativo em carteira e guarda na configuração. */
  async function atualizarCotacoes() {
    if (!config?.brapiToken) return setCotando('Cadastre o token da brapi em Mais, na parte Metas e parâmetros.')
    setCotando('Buscando cotações…')
    const novas = { ...cotacoes }
    const falhas: string[] = []
    for (const r of resumo.filter((x) => x.cotas > 0)) {
      try {
        const resposta = await fetch(`https://brapi.dev/api/quote/${r.ativo}`, {
          headers: { Authorization: `Bearer ${config.brapiToken}` },
        })
        const preco = (await resposta.json()).results?.[0]?.regularMarketPrice
        if (!resposta.ok || typeof preco !== 'number') throw new Error('sem preço')
        novas[r.ativo] = { preco: Math.round(preco * 100), em: new Date().toISOString() }
      } catch {
        falhas.push(r.ativo)
      }
    }
    aoGravar('config/geral', { ...config, cotacoes: novas })
    setCotando(falhas.length ? `Sem cotação para ${falhas.join(', ')}. O preço digitado continua valendo.` : 'Cotações atualizadas.')
  }

  /** Leva a cotação para o saldo das posições com o mesmo nome do ativo. */
  function aplicarAosSaldos() {
    let quantas = 0
    for (const r of resumo) {
      const pos = posicoes.find((p) => p.nome.toUpperCase() === r.ativo)
      const cotacao = cotacoes[r.ativo]
      if (!pos || !cotacao || r.cotas <= 0) continue
      aoGravar(`posicoes/${pos.id}`, { ...pos, valor: Math.round(r.cotas * cotacao.preco) })
      quantas++
    }
    setCotando(quantas ? `${quantas} saldos atualizados em Posições.` : 'Nenhuma posição tem cotação para aplicar.')
  }

  return (
    <>
      <section className="bloco sem-linha">
        <h2>Resumo por ativo</h2>
        <p className="apoio">
          Regra da CVM: vender só 30 dias depois da última compra do mesmo ativo, salvo queda de 10% ou mais, ou despesa
          urgente. Guarde as notas de corretagem.
        </p>
        <ul className="razao">
          {emCarteira.map((r) => (
            <li key={r.ativo}>
              <div className="linha-razao">
                <span>{r.ativo}</span>
                <span className="num">
                  {r.cotas} {r.cotas === 1 ? 'cota' : 'cotas'}
                </span>
              </div>
              <p className="apoio">
                Preço médio {r.precoMedio === null ? 'sem compras' : precoMedio(r.precoMedio)}, custo das compras{' '}
                {reais(r.custoDasCompras)}
                {cotacoes[r.ativo] && r.cotas > 0 && (
                  <>
                    . Cotação {reais(cotacoes[r.ativo].preco)} em {dataBr(cotacoes[r.ativo].em.slice(0, 10))}, valor de{' '}
                    {reais(Math.round(r.cotas * cotacoes[r.ativo].preco))}
                  </>
                )}
              </p>
              {resultado(r)}
              {r.vendaLiberadaEm && (
                <p className="apoio">
                  Venda liberada em {dataBr(r.vendaLiberadaEm)} <Status texto={r.status} />
                </p>
              )}
            </li>
          ))}
        </ul>
        {zerados.length > 0 && (
          <details>
            <summary>
              {zerados.length === 1 ? '1 ativo vendido por inteiro' : `${zerados.length} ativos vendidos por inteiro`}
            </summary>
            <ul className="razao">
              {zerados.map((r) => (
                <li key={r.ativo} className="linha-razao">
                  <span>{r.ativo}</span>
                  <span className="apoio">Sem cotas em carteira</span>
                </li>
              ))}
            </ul>
            <p className="apoio">O resultado das vendas fica em Investimentos › IR.</p>
          </details>
        )}
        <div className="botoes">
          <button className="secundario" onClick={() => void atualizarCotacoes()}>
            Atualizar cotações
          </button>
          <button className="secundario" onClick={aplicarAosSaldos}>
            Aplicar aos saldos
          </button>
        </div>
        {cotando && <p role="status">{cotando}</p>}
      </section>

      <section className="bloco">
        <h2>Nova operação</h2>
        <form className="grade" onSubmit={adicionar}>
          <label className="campo">
            Data
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="campo">
            Ativo
            <input value={ativo} onChange={(e) => setAtivo(e.target.value)} placeholder="WRLD11" />
          </label>
          <label className="campo">
            Operação
            <select value={tipo} onChange={(e) => setTipo(e.target.value as Operacao['tipo'])}>
              <option value="compra">Compra</option>
              <option value="venda">Venda</option>
              <option value="dividendo">Dividendo</option>
              <option value="jcp">JCP</option>
            </select>
          </label>
          {!ehProvento(tipo) && (
            <label className="campo">
              Quantidade
              <input className="num" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
            </label>
          )}
          <label className="campo">
            {tipo === 'jcp' ? 'Valor recebido, já sem o imposto' : ehProvento(tipo) ? 'Valor recebido' : 'Valor total, com custos'}
            <input className="num" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="0,00" />
          </label>
          <button className="secundario">Registrar operação</button>
        </form>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
      </section>

      <section className="bloco">
        <h2>Operações de {ano}</h2>
        {ordenadas.length === 0 && <p>Nenhuma operação em {ano}.</p>}
        {outrosAnos.length > 0 && (
          <p className="apoio">Há operações de {outrosAnos.join(', ')}. Troque o ano no topo para ver.</p>
        )}
        <ul className="razao">
          {ordenadas.map((o) => (
            <li key={o.id}>
              <div className="linha-razao">
                <span>
                  {ehProvento(o.tipo)
                    ? `${NOME_DA_OPERACAO[o.tipo]} de ${o.ativo}`
                    : `${NOME_DA_OPERACAO[o.tipo]} de ${o.quantidade} ${o.ativo}`}
                </span>
                <span className="num">{reais(o.total)}</span>
              </div>
              <p className="apoio">
                {dataBr(o.data)}
                {!ehProvento(o.tipo) && `, a ${precoMedio(o.total / o.quantidade)} por cota`}. {o.obs}
              </p>
              <button className="texto" onClick={() => aoExcluir(`operacoes/${o.id}`, o, 'Operação excluída')}>
                Excluir
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

/** De onde vem o patrimônio do fechamento. */
type Origem = 'saldos' | 'manter' | 'digitar'

function VisaoHistorico({ historico, meses, mes, p, aoGravar }: Props & { p: Painel }) {
  const linhas = linhasDoHistorico(historico)
  const ano = mes.slice(0, 4)
  const doAno = linhas.filter((h) => h.mes.startsWith(ano))
  const doAnoResumo = resumoDoAnoHistorico(linhas, ano)
  const outrosAnos = [...new Set(linhas.map((h) => h.mes.slice(0, 4)))].filter((a) => a !== ano)
  const doMes = historico.find((h) => h.mes === mes)
  const [aporte, setAporte] = useState<number | null>(doMes?.aporte ?? null)
  const [saidas, setSaidas] = useState<number | null>(doMes?.saidas ?? null)
  const [patrimonio, setPatrimonio] = useState<number | null>(doMes?.patrimonio ?? null)
  const temFoto = !!doMes && doMes.patrimonio === undefined
  // Os saldos de Posições são os de hoje: só servem de padrão para o mês atual e o anterior.
  const [origem, setOrigem] = useState<Origem>(
    doMes && !temFoto ? 'digitar' : mes >= somarMes(mesDe(hoje()), -1) ? 'saldos' : temFoto ? 'manter' : 'digitar',
  )
  const renda = rendaDoAno(meses, ano)

  function fechar() {
    const [a, s] = [aporte ?? 0, saidas ?? 0]
    aoGravar(
      `historico/${mes}`,
      origem === 'saldos' ? fotoDoMes(p, mes, a, s)
      : origem === 'manter' ? { ...doMes, aporte: a, saidas: s }
      : fechamentoDigitado(mes, patrimonio, a, s),
    )
  }

  return (
    <>
      <section className="bloco sem-linha">
        <h2>Fechar {nomeDoMes(mes)}</h2>
        <label className="campo">
          Patrimônio do mês
          <select value={origem} onChange={(e) => setOrigem(e.target.value as Origem)}>
            <option value="saldos">Usar os saldos atuais de Posições</option>
            {temFoto && <option value="manter">Manter os saldos já gravados neste mês</option>}
            <option value="digitar">Digitar o total daquele mês</option>
          </select>
        </label>
        <p className="apoio">
          {origem === 'saldos' && 'Grava a foto das caixas com os saldos de hoje. Atualize os saldos antes de fechar.'}
          {origem === 'manter' && 'Muda só o aporte e as saídas.'}
          {origem === 'digitar' && 'Para meses antigos. Se só souber o aporte, deixe o patrimônio vazio: o aporte entra na soma do ano.'}
        </p>
        <div className="grade">
          {origem === 'digitar' && <CampoValor rotulo="Patrimônio no fim do mês" valor={patrimonio} aoMudar={setPatrimonio} />}
          <CampoValor rotulo="Aporte do mês" valor={aporte} aoMudar={setAporte} />
          <CampoValor rotulo="Saídas do mês" valor={saidas} aoMudar={setSaidas} ajuda="Dinheiro gasto dos investimentos." />
        </div>
        <button className="primario" onClick={fechar}>
          {doMes ? 'Refazer o fechamento' : 'Fechar o mês'}
        </button>
      </section>

      <section className="bloco">
        <h2>Evolução por caixa em {ano}</h2>
        {doAnoResumo ? (
          <>
            {doAnoResumo.inicioEm?.startsWith(ano) ? (
              doAnoResumo.meses > 1 && (
                <Resultado rotulo={`Patrimônio no primeiro fechamento, ${nomeDoMes(doAnoResumo.inicioEm)}`} valor={doAnoResumo.inicio} />
              )
            ) : (
              <Resultado rotulo="Patrimônio no início do ano" valor={doAnoResumo.inicio} />
            )}
            {doAnoResumo.fimEm && (
              <Resultado rotulo={`Patrimônio no último fechamento, ${nomeDoMes(doAnoResumo.fimEm)}`} valor={doAnoResumo.fim} forte />
            )}
            {doAnoResumo.inicio !== null && doAnoResumo.fim !== null && doAnoResumo.inicioEm !== doAnoResumo.fimEm && (
              <Resultado rotulo="Avanço do patrimônio no ano" valor={doAnoResumo.fim - doAnoResumo.inicio} />
            )}
            {renda > 0 && <Resultado rotulo="Renda total do ano, CVM e extra" valor={renda} />}
            <Resultado rotulo="Aportes do ano" valor={doAnoResumo.aporte} />
            {renda > 0 && (
              <p className="resultado">
                <span>Aportes sobre a renda do ano</span>
                <span className="num">{porcento(doAnoResumo.aporte / renda)}</span>
              </p>
            )}
            <Resultado rotulo="Saídas do ano" valor={doAnoResumo.saidas} />
            {doAnoResumo.inicioEm?.startsWith(ano) && (
              <p className="apoio">
                Sem fechamento de dezembro de {Number(ano) - 1}, o ano começa a contar do primeiro mês fechado.
              </p>
            )}
          </>
        ) : (
          <p>Nenhum mês de {ano} fechado ainda.</p>
        )}
        {outrosAnos.length > 0 && (
          <p className="apoio">
            Há fechamentos de {outrosAnos.join(', ')}. Troque o ano no topo para ver.
          </p>
        )}
        <ul className="razao">
          {[...doAno].reverse().map((h) => (
            <li key={h.mes}>
              <div className="linha-razao">
                <span className="mes-historico">{nomeDoMes(h.mes)}</span>
                <span className="num">{h.total === null ? 'só aporte' : reais(h.total)}</span>
              </div>
              {h.patrimonio === undefined && (
                <Composicao
                  partes={[
                    ...objetivosNoHistorico(h).map((nome) => ({ nome, valor: valorNoHistorico(h, nome) })),
                    { nome: 'Convexo', valor: h.convexo },
                    { nome: 'A alocar', valor: h.aAlocar },
                  ]}
                />
              )}
              <p className="apoio">
                Aporte {numero(h.aporte)}, saídas {numero(h.saidas)}
                {h.total !== null &&
                  `, rendimento estimado ${h.rendimento === null ? 'sem mês anterior' : numero(h.rendimento)}`}
                {h.rendimento !== null &&
                  h.rendimentoDesde !== somarMes(h.mes, -1) &&
                  ` desde ${nomeDoMes(h.rendimentoDesde!)}`}
                {h.pctConvexo !== null && `, convexo em ${porcento(h.pctConvexo)} da base do patrimônio`}.
              </p>
              {h.obs && <p className="apoio">{h.obs}</p>}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

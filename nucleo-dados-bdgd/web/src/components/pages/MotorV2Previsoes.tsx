"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { EChart, type ChartTokens } from "@/components/charts/EChart";
import {
  AVISO_CURTO, AVISO_PUBLICO_CENARIOS, CENARIOS_V2, ROTA_LABORATORIO, URL_INDICE, completudeV2, csvGrupoV2, csvSerieV2, ehContagemV2, fmtV2, motorV2Habilitado,
  escHtml, nomeModeloV2, notasDecisoesV2, modoMotorV2, pctV2, ROTULO_CURTO_V2, projetada, somaGrupo, urlDist, validarDist, validarIndice, variaveisModeloV2, type CenarioV2, type DistV2, type IndiceV2, type SerieV2,
} from "@/lib/motor-v2";
import { resumoCompletude, type CompletudeSerie } from "@/lib/completude";
import { CompletudeCenarios } from "./CompletudeCenarios";
import { buscar } from "@/lib/precarga";
import s from "./cenarios-motor.module.css";

function Portao() {
  return <section className={s.section} aria-labelledby="motor-v2-title" data-testid="motor-v2-portao">
    <div className="eyebrow">Motor V2 · portão de publicação</div>
    <h2 id="motor-v2-title">Projeções por distribuidora do Motor V2</h2>
    <p className={s.lede}>Os resultados do Motor V2 são experimentais, sem homologação científica, e não estão publicados nesta versão. A publicação, restrita ao escopo experimental, depende de autorização formal.</p>
  </section>;
}

/** Sobrelinha do Motor V2: na homologação diz que é inspeção; publicado, só "experimental". Nunca "homologado". */
const sobrelinha = () => modoMotorV2() === "publicacao" ? "Motor V2 · laboratório experimental · não homologado" : "Motor V2 · homologação · experimental, não homologado";

/** Na página Previsões (NUC-32): portão fechado, só o aviso (produção inalterada); aberto, a experiência principal é o explorador
 *  do Motor V2 — o MESMO componente do laboratório, com o mesmo perfil público, avisos e regras (nada é recalculado). O motor de
 *  cenários publicado (V1) vem depois, rotulado como motor anterior: os dois nunca se misturam numa tabela ou gráfico. */
export function MotorV2Previsoes() {
  if (!motorV2Habilitado()) return <Portao />;
  return <>
    <MotorV2 naPrevisoes />
    <p className={s.limite} data-testid="motor-v2-chamada">
      Mesmas projeções em página dedicada: <Link href={ROTA_LABORATORIO} data-testid="motor-v2-link-laboratorio">abrir no Laboratório Motor V2</Link>.
      O motor de cenários publicado anteriormente continua abaixo, recolhido como legado; os números dos dois motores não são intercambiáveis.
    </p>
  </>;
}

/** Página do Laboratório Motor V2. Produto pré-calculado (perfil público); nada é treinado aqui. Portão fechado, só o aviso. */
export function LaboratorioMotorV2() {
  return motorV2Habilitado() ? <MotorV2 /> : <Portao />;
}

function useJson<T>(url: string | null, parse: (j: unknown) => T) {
  const [st, set] = useState<{ url: string | null; data: T | null; erro: string }>({ url: null, data: null, erro: "" });
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!url) return;
    const c = new AbortController();
    buscar(url, { signal: c.signal })
      .then((r) => { if (!r.ok) throw Error(`Não foi possível carregar ${url}.`); return r.json(); })
      .then((j) => set({ url, data: parse(j), erro: "" }))
      .catch((e) => { if (!(e instanceof DOMException && e.name === "AbortError")) set({ url, data: null, erro: e instanceof Error ? e.message : "Falha ao carregar." }); });
    return () => c.abort();
  }, [url, tentativa, parse]);
  return { data: st.url === url ? st.data : null, erro: st.url === url ? st.erro : "", repetir: () => setTentativa((t) => t + 1) };
}

function MotorV2({ naPrevisoes = false }: { naPrevisoes?: boolean }) {
  const indice = useJson(URL_INDICE, validarIndice);
  return <section className={s.section} aria-labelledby="motor-v2-title" data-testid="motor-v2">
    <div className="eyebrow">{sobrelinha()}</div>
    <h2 id="motor-v2-title">Projeções por distribuidora, ativo e métrica</h2>
    <p className={s.alert} role="note" data-testid="motor-v2-aviso"><b>Aviso.</b> {AVISO_PUBLICO_CENARIOS}</p>
    {/* NUC-35: explicações longas recolhidas; o aviso experimental continua visível */}
    <details className={s.detalhes} data-testid="motor-v2-sobre"><summary>Sobre estas projeções</summary>
    <p className={s.lede}>Para cada distribuidora e métrica física: histórico observado 2022–2025, modelo escolhido pela comparação retrospectiva, erros medidos e três cenários 2026–2030. Comparação retrospectiva não é validação científica: há 2 origens temporais e nenhum horizonte acima de 1 ano verificado. Cenários extremos não são intervalos de confiança.</p>
    <p className={s.limite} data-testid="motor-v2-distincao">{naPrevisoes ? "Estas são as projeções do Motor V2 (modelos por distribuidora do contrato nacional)." : "Este laboratório é o Motor V2 (modelos por distribuidora do contrato nacional)."} Ele é distinto do motor de cenários publicado {naPrevisoes ? "mais abaixo nesta página" : <>em <Link href="/previsoes/">Previsões</Link></>}: os números não são intercambiáveis, e a validação retrospectiva restrita em h=1 de sete métricas daquele motor não se estende a estes modelos.</p>
    </details>
    {!indice.data ? indice.erro ? <div role="alert" className={s.alert}><p>{indice.erro}</p><button type="button" onClick={indice.repetir}>Tentar novamente</button></div>
      : <p role="status">Carregando o índice do Motor V2…</p> : <Explorador ix={indice.data} />}
  </section>;
}

function Explorador({ ix }: { ix: IndiceV2 }) {
  const familias = useMemo(() => [...new Set(ix.objetivos.map((o) => o.familia))].sort((a, b) => a.localeCompare(b, "pt-BR")), [ix]);
  const dists = useMemo(() => [...ix.dists].sort((a, b) => a.empresa.localeCompare(b.empresa, "pt-BR")), [ix]);
  const grupos = useMemo(() => Object.entries(ix.grupos).filter(([g]) => ix.dists.some((d) => d.grupo === g)).sort((a, b) => a[1].localeCompare(b[1], "pt-BR")), [ix]);
  const [familia, setFamilia] = useState("");
  const [chave, setChave] = useState("postes|quantidade");
  const [escopo, setEscopo] = useState("dist:6600");
  const [cenario, setCenario] = useState<CenarioV2>("Moderado");
  const [comparar, setComparar] = useState(true);
  const objetivos = ix.objetivos.filter((o) => !familia || o.familia === familia);
  const obj = objetivos.find((o) => `${o.objetivo}|${o.metrica}` === chave) ?? objetivos[0];
  const [tipo, id] = escopo.split(":");
  const distSel = tipo === "dist" ? (dists.find((d) => String(d.dist) === id) ?? dists[0]) : undefined;
  const membros = tipo === "grupo" ? dists.filter((d) => d.grupo === id) : distSel ? [distSel] : [];
  const arquivos = useArquivos(membros.map((d) => d.dist));
  if (!obj) return <p role="status">Sem métricas no índice do Motor V2.</p>;
  const k = `${obj.objetivo}|${obj.metrica}`;
  const series = membros.map((d) => ({ dist: d.dist, empresa: d.empresa, serie: arquivos.dados[d.dist]?.series.find((x) => `${x.objetivo}|${x.metrica}` === k) }));
  const carregando = membros.some((d) => !arquivos.dados[d.dist] && !arquivos.erros[d.dist]);
  const erro = membros.map((d) => arquivos.erros[d.dist]).find(Boolean);
  const nomeEscopo = distSel ? `${distSel.empresa} · DIST ${distSel.dist}` : `Grupo ${ix.grupos[id] ?? id} (${membros.length} distribuidoras)`;
  // completude no recorte: série da DIST ou soma do grupo (que só inclui DIST com os três cenários publicáveis)
  const comp: CompletudeSerie<CenarioV2> | null = distSel ? (series[0]?.serie ? completudeV2(series[0].serie) : null)
    : series.some((x) => x.serie) ? completudeGrupoV2(series) : null;
  const publicado = (c: CenarioV2) => !!comp?.publicados.includes(c);
  const ativo: CenarioV2 = publicado(cenario) ? cenario : "Moderado";

  return <>
    <div className={s.filters}>
      <label>Família<select value={familia} onChange={(e) => setFamilia(e.target.value)} aria-label="Família de ativos do Motor V2"><option value="">Todas</option>{familias.map((f) => <option key={f}>{f}</option>)}</select></label>
      <label>Ativo e métrica<select value={k} onChange={(e) => setChave(e.target.value)} aria-label="Ativo e métrica do Motor V2">
        {objetivos.map((o) => <option key={`${o.objetivo}|${o.metrica}`} value={`${o.objetivo}|${o.metrica}`}>{o.nome} · {o.metrica} ({o.unidade})</option>)}
      </select></label>
      <label>Distribuidora ou grupo<select value={distSel ? `dist:${distSel.dist}` : escopo} onChange={(e) => setEscopo(e.target.value)} aria-label="Distribuidora ou grupo do Motor V2">
        <optgroup label="Distribuidoras">{dists.map((d) => <option key={d.dist} value={`dist:${d.dist}`}>{d.empresa} · DIST {d.dist}</option>)}</optgroup>
        {grupos.length > 0 && <optgroup label="Grupos econômicos">{grupos.map(([g, nome]) => <option key={g} value={`grupo:${g}`}>{nome}</option>)}</optgroup>}
      </select></label>
    </div>
    <div className={s.cenarios} role="radiogroup" aria-label="Cenário do Motor V2" data-testid="motor-v2-cartoes" onKeyDown={(e) => {
      if (!(e.target as HTMLElement).matches('[role="radio"]')) return;       // só os cartões; o checkbox "Comparar" mantém o teclado padrão
      const disp = CENARIOS_V2.filter(publicado);
      if (!disp.length) return;
      const i = Math.max(0, disp.indexOf(ativo));
      const j = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % disp.length : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i - 1 + disp.length) % disp.length
        : e.key === "Home" ? 0 : e.key === "End" ? disp.length - 1 : -1;
      if (j < 0) return;
      e.preventDefault();
      setCenario(disp[j]);
      e.currentTarget.querySelector<HTMLButtonElement>(`[data-cenario="${disp[j]}"]`)?.focus();
    }}>
      {CENARIOS_V2.map((c) => { const disp = publicado(c); return <button key={c} type="button" role="radio" aria-checked={disp && ativo === c} disabled={!disp} className={s.cenario} data-ativo={ativo === c}
        data-cenario={c} tabIndex={disp && ativo === c ? 0 : -1}
        data-publicado={disp} title={comp?.naoPublicados.find(([x]) => x === c)?.[1]} onClick={() => setCenario(c)}>
        <span className={s.cenarioNome}>{c}</span>
        <span className={s.cenarioModelo}>{!disp ? "Não publicado neste recorte" : c === "Moderado" ? "trajetória do modelo" : c === "Conservador" ? "menor crescimento observado" : "maior crescimento observado"}</span>
      </button>; })}
      {comp && comp.publicados.length > 1 && <label className={s.check}><input type="checkbox" checked={comparar} onChange={(e) => setComparar(e.target.checked)} /> Comparar os {comp.publicados.length} cenários publicados</label>}
    </div>
    <p className={s.limite} data-testid="motor-v2-cenarios-explicacao">Moderado é a trajetória do modelo selecionado. Conservador e Agressivo são derivados do Moderado com o menor e o maior crescimento histórico filtrado da própria série: não são modelos independentes nem intervalos de confiança. Cenário bloqueado não tem valor.</p>
    {erro ? <div role="alert" className={s.alert}><p>{erro}</p><button type="button" onClick={arquivos.repetir}>Tentar novamente</button></div>
      : carregando ? <p role="status">Carregando as séries de {nomeEscopo}…</p>
        : distSel ? <SerieDist ix={ix} d={arquivos.dados[distSel.dist]!} serie={series[0]?.serie} cenario={ativo} comparar={comparar} />
          : <SerieGrupo ix={ix} nome={nomeEscopo} series={series} comp={comp} />}
    <details className={s.detalhes} data-testid="motor-v2-contexto"><summary>Cobertura nacional, escopo da publicação e limitações</summary>
      <Cobertura ix={ix} chave={k} />
      <EscopoPublico ix={ix} />
      <h3>Limitações e proveniência do Motor V2</h3>
      <ul>{ix.limitacoes.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className={s.limite}>Contrato nacional SHA-256 <span className="mono">{ix.contrato_sha256.slice(0, 16)}…</span> · status de publicação <b>{ix.status_publicacao}</b> · coeficientes lineares recuperados e verificados: {ix.coeficientes.recuperados} de {ix.coeficientes.tentados}.</p>
    </details>
    <div className={s.acoes}><Link className={s.export} href="/metodologia/#motor-v2">Metodologia do Motor V2 por empresa e métrica</Link></div>
  </>;
}

const EXTREMO_AGREGADO = "extremos não são somados em agregados (as distribuidoras não atingem o extremo ao mesmo tempo); consulte cada distribuidora";

/** Agregado (grupo): só a trajetória Moderada é somada (decisão 5). Conservador e Agressivo ficam por distribuidora. */
function completudeGrupoV2(series: { dist: number; empresa: string; serie: SerieV2 | undefined }[]): CompletudeSerie<CenarioV2> {
  const g = somaGrupo(series, "Moderado", "moderado");
  return g.total && g.rotulo !== "NAO_SOMAVEL" ? { estado: "PARCIAL", publicados: ["Moderado"], naoPublicados: [["Conservador", EXTREMO_AGREGADO], ["Agressivo", EXTREMO_AGREGADO]] }
    : { estado: "SEM_PREVISAO", publicados: [], naoPublicados: CENARIOS_V2.map((c): [CenarioV2, string] => [c, g.rotulo === "NAO_SOMAVEL" ? "métrica não somável entre distribuidoras" : "nenhuma distribuidora do grupo tem o Moderado publicado com âncora 2025"]) };
}

function useArquivos(ids: number[]) {
  const [dados, setDados] = useState<Record<number, DistV2>>({});
  const [erros, setErros] = useState<Record<number, string>>({});
  const [tentativa, setTentativa] = useState(0);
  const chave = ids.join(",");
  useEffect(() => {
    const c = new AbortController();
    for (const id of chave ? chave.split(",").map(Number) : []) {
      if (dados[id]) continue;
      fetch(urlDist(id), { signal: c.signal })
        .then((r) => { if (!r.ok) throw Error(`Série da DIST ${id} indisponível.`); return r.json(); })
        .then((j) => { const v = validarDist(j); setDados((x) => ({ ...x, [id]: v })); })
        .catch((e) => { if (!(e instanceof DOMException && e.name === "AbortError")) setErros((x) => ({ ...x, [id]: e instanceof Error ? e.message : "Falha ao carregar." })); });
    }
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega só quando o recorte muda ou o usuário repete
  }, [chave, tentativa]);
  return { dados, erros, repetir: () => { setErros({}); setTentativa((t) => t + 1); } };
}

function grafico(anosHist: number[], anosProj: number[], hist: Map<number, number>, ancora: number | null, valorAncora: number | null,
  traj: Partial<Record<CenarioV2, (number | null)[] | null>>, ativo: CenarioV2, comparar: boolean, conta: boolean) {
  return (t: ChartTokens): EChartsCoreOption => {
    const anos = [...anosHist, ...anosProj];
    const cores: Record<CenarioV2, string> = { Conservador: t.sideB, Moderado: t.accent, Agressivo: t.warn };
    const vis = (comparar ? CENARIOS_V2 : [ativo]).filter((c) => traj[c]);
    return {
      textStyle: { fontFamily: t.font, color: t.text2 },
      grid: { left: 72, right: 18, top: 34, bottom: 34 },
      legend: { top: 0, textStyle: { color: t.text2 } },
      tooltip: { trigger: "axis", formatter: (ps: unknown) => {
        const l = (Array.isArray(ps) ? ps : [ps]) as { axisValue?: string; seriesName?: string; value?: unknown; marker?: string }[];
        const ano = Number(l[0]?.axisValue);
        const linhas = l.map((p) => `${p.marker ?? ""}${escHtml(p.seriesName)}: ${typeof p.value === "number" ? p.value.toLocaleString("pt-BR", { maximumFractionDigits: conta ? 0 : 1 }) : "N/D"}`);
        return [`<b>${escHtml(l[0]?.axisValue)}</b>`, ...linhas, ...(ano >= anosProj[0] ? [`<span style="font-size:11px;opacity:.8">${AVISO_CURTO}</span>`] : [])].join("<br/>");
      } },
      xAxis: { type: "category", data: anos.map(String), axisLine: { lineStyle: { color: t.hairline } }, axisLabel: { color: t.text2 } },
      yAxis: { type: "value", scale: true, minInterval: conta ? 1 : undefined, axisLabel: { color: t.text2, formatter: (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: conta ? 0 : 1 }) }, splitLine: { lineStyle: { color: t.hairline, opacity: 0.5 } } },
      series: [
        { name: "Observado", type: "line", data: anos.map((a) => hist.get(a) ?? null), lineStyle: { width: 2.5, color: t.text }, itemStyle: { color: t.text }, symbolSize: 7, connectNulls: false },
        ...vis.map((c) => ({ name: c, type: "line", connectNulls: false,
          data: anos.map((a) => a === ancora ? valorAncora : a >= anosProj[0] ? traj[c]![anosProj.indexOf(a)] ?? null : null),
          lineStyle: { width: c === ativo ? 2.5 : 1.5, type: "dashed", color: cores[c] }, itemStyle: { color: cores[c] }, symbolSize: c === ativo ? 6 : 4 })),
      ],
    };
  };
}

function SerieDist({ ix, d, serie, cenario, comparar }: { ix: IndiceV2; d: DistV2; serie: SerieV2 | undefined; cenario: CenarioV2; comparar: boolean }) {
  const build = useMemo(() => serie ? grafico(ix.anos_historicos, ix.anos_projecao, new Map(serie.historico.filter(([, v]) => v != null).map(([a, v]) => [a, v as number])),
    serie.ancora, serie.valor_ancora, serie.cenarios ?? {}, cenario, comparar, ehContagemV2(serie)) : null, [ix, serie, cenario, comparar]);
  if (!serie || !build) return <p role="status" className={s.alert}>Combinação sem registro para esta distribuidora.</p>;
  const est = ix.estados[serie.estado];
  const csv = csvSerieV2(d, serie);
  const comp = completudeV2(serie);
  const pubs = CENARIOS_V2.filter((c) => comp.publicados.includes(c));
  return <>
    <p className={s.estado} data-testid="motor-v2-estado"><b>{est?.rotulo ?? serie.estado}</b> · experimental, não homologado.</p>
    <AlertasPlausibilidade serie={serie} cenario={cenario} />
    {serie.estado === "SEM_ANCORA_2025" && <p className={s.alert} role="note">Âncora {serie.ancora}: horizonte real {serie.horizonte_real}. Esta série não entra em totais que exigem âncora 2025.</p>}
    {pubs.length > 0 && <EChart build={build} height={320} ariaLabel={`Histórico e cenários do Motor V2 — ${serie.nome} (${serie.unidade}) — ${d.empresa} — ${resumoCompletude(comp, (x) => x)}`} testId="motor-v2-grafico" />}
    <div className={s.scroll} role="region" tabIndex={0} aria-label="Tabela anual do Motor V2">
      <table data-testid="motor-v2-tabela" data-completude={comp.estado}>
        <caption className={s.caption}>{serie.nome} — {serie.metrica} ({serie.unidade}) · {d.empresa} · DIST {d.dist}{projetada(serie) ? ` · ${resumoCompletude(comp, (x) => x)}` : ""}</caption>
        <thead><tr><th scope="col">Ano</th><th scope="col">Natureza</th><th scope="col">Observado</th>{pubs.map((c) => <th scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {serie.historico.map(([a, v, e]) => <tr key={a}><th scope="row">{a}</th><td>Observado · {e}</td><td data-coluna="observado">{fmtV2(v, serie)}</td>
            {pubs.map((c) => <td key={c} aria-label={`${c}: não se aplica a ano observado`}>—</td>)}</tr>)}
          {pubs.length > 0 && ix.anos_projecao.map((a, i) => <tr key={a}><th scope="row">{a}</th><td>Projeção experimental</td><td aria-label="Observado: não se aplica a ano projetado">—</td>
            {pubs.map((c) => <td key={c} data-ativo={c === cenario} data-estado-cenario={serie.cenarios_status?.[c] ?? ""}>{fmtV2(serie.cenarios![c]![i], serie)}{serie.cenarios_status?.[c] === "CORRIGIDO" ? " *" : ""}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
    <ComoEstimado serie={serie} />
    <details className={s.detalhes} data-testid="motor-v2-detalhes"><summary>Ver detalhes técnicos</summary>
      {serie.motivo && <p className={s.limite}>{serie.motivo}</p>}
      {projetada(serie) || serie.estado === "BLOQUEIO_PLAUSIBILIDADE" ? <CompletudeCenarios c={comp} rotulo={(x) => x} testId="motor-v2-completude" /> : null}
      {notasDecisoesV2(serie, d.dist).length > 0 && <ul className={s.limite} data-testid="motor-v2-notas-decisoes">{notasDecisoesV2(serie, d.dist).map((n) => <li key={n}>{n}</li>)}</ul>}
      <Modelo serie={serie} />
    </details>
    <div className={s.acoes}>
      <a className={s.export} data-testid="motor-v2-csv" download={`motor_v2_${serie.objetivo}_${serie.metrica}_DIST_${d.dist}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Exportar série e cenários (CSV)</a>
    </div>
  </>;
}

const ROTULO_CLASSE: Record<string, string> = {
  PLAUSIVEL_COM_EVIDENCIA: "plausível, com evidência na própria série", EXTRAPOLACAO_EXTREMA_NAO_SUSTENTADA: "extrapolação extrema não sustentada", RUPTURA_CADASTRAL: "ruptura cadastral",
  MUDANCA_DE_PERIMETRO: "mudança de perímetro", BASE_HISTORICA_PEQUENA: "base histórica pequena", HISTORICO_INSUFICIENTE: "histórico insuficiente", ERRO_DE_CALCULO: "erro de cálculo",
  PENDENTE_DE_HOMOLOGACAO: "pendente de homologação",
};

/** Alertas do portão de plausibilidade: o que foi bloqueado, o que foi corrigido (com o método) e o alerta de intensidade. */
function AlertasPlausibilidade({ serie, cenario }: { serie: SerieV2; cenario: CenarioV2 }) {
  const pl = serie.plausibilidade;
  if (!pl) return null;
  const cs = (["Conservador", "Agressivo"] as const).filter((c) => pl.cenarios[c] && (pl.cenarios[c].estado !== "ACEITO" || pl.cenarios[c].severidade));
  const ativoBloqueado = serie.cenarios_status?.[cenario] === "BLOQUEADO";
  return <div role="note" data-testid="motor-v2-plausibilidade" className={s.alert}>
    <p><b>Alerta de extrapolação{pl.severidade ? ` · severidade ${pl.severidade.toLowerCase()}` : ""}.</b> Os cenários extremos passam por um portão de plausibilidade: valores fora do que a própria série e as demais distribuidoras sustentaram não são publicados como previsão.</p>
    {ativoBloqueado && <p data-testid="motor-v2-cenario-bloqueado"><b>O cenário {cenario} está bloqueado</b> para esta série e não tem valor publicável. O valor original fica apenas no artefato de auditoria.</p>}
    <ul>{cs.map((c) => { const x = pl.cenarios[c]; return <li key={c}><b>{c}: {x.estado === "BLOQUEADO" ? "bloqueado" : x.estado === "CORRIGIDO" ? "corrigido (*)" : "aceito com alerta"}</b>{x.classe ? ` · ${ROTULO_CLASSE[x.classe] ?? x.classe}` : ""}. {x.motivo}</li>; })}</ul>
    {pl.alerta_intensidade && <p>{pl.alerta_intensidade}.</p>}
    {cs.some((c) => pl.cenarios[c].estado === "CORRIGIDO") && <p>* Corrigido: a taxa extrema foi substituída pelo crescimento que a própria série demonstrou nos últimos anos; o valor original está no artefato de auditoria.</p>}
  </div>;
}

/** NUC-35: resposta curta para leigos — qual modelo produziu o Moderado e com quais dados. Só o que o produto servido registra. */
function ComoEstimado({ serie }: { serie: SerieV2 }) {
  const m = serie.modelo;
  if (!m) return null;
  const nm = nomeModeloV2(m);
  const vs = variaveisModeloV2(m);
  return <div className={s.modelo} data-testid="motor-v2-como" data-modelo={m.id ?? ""}>
    <h3>Como este valor foi estimado?</h3>
    <p data-testid="motor-v2-como-modelo"><b>Modelo selecionado:</b> {nm ? <>{nm.nome}{nm.treino ? `, ${nm.treino}` : ""}</> : "não registrado no produto publicado"}.</p>
    {vs === null ? <p data-testid="motor-v2-como-variaveis">Variáveis utilizadas: não registradas no produto publicado; nenhuma é apresentada por suposição.</p>
      : !vs.length ? <p data-testid="motor-v2-como-variaveis">Sem variáveis explicativas: {m.tipo === "baseline" ? "a projeção usa apenas o histórico da própria série" : "reconcilia séries já projetadas"}.</p>
        : <><p>Variáveis utilizadas:</p><ul data-testid="motor-v2-como-variaveis">{vs.map((v) => <li key={v.variavel}>{ROTULO_CURTO_V2[v.variavel] ?? v.rotulo}</li>)}</ul></>}
    <p className={s.limite}>{m.tipo === "ml" && m.coeficientes?.status !== "recuperado_e_verificado" ? "Modelo sem coeficientes lineares; " : ""}detalhes, erros retrospectivos e motivos de não homologação em “Ver detalhes técnicos”.</p>
  </div>;
}

/** NUC-32: quais variáveis o modelo escolhido usou de fato (do produto servido; nada é inferido nem recalculado). */
function VariaveisModelo({ serie }: { serie: SerieV2 }) {
  const m = serie.modelo!;
  const vs = variaveisModeloV2(m);
  const co = m.coeficientes;
  const num = (x: number | null) => (x === null ? "—" : x.toLocaleString("pt-BR", { maximumSignificantDigits: 3 }));
  return <div data-testid="motor-v2-variaveis">
    <h4>Variáveis usadas pelo modelo</h4>
    {vs === null ? <p>As variáveis deste modelo não estão registradas no produto publicado; nenhuma é apresentada por suposição.</p>
      : !vs.length ? <p>Nenhuma variável explicativa: {m.tipo === "baseline" ? "a projeção usa só o histórico da própria série, pela regra do mecanismo acima" : "a projeção reconcilia séries já projetadas, sem variáveis próprias"}.</p>
        : <>
          <p>Medidas no ano anterior, na mesma distribuidora; o modelo estima o crescimento log(1+x) do ativo de um ano para o seguinte{m.escopo ? `, treinado com ${m.escopo === "comparaveis" ? "distribuidoras comparáveis" : m.escopo === "grupo_economico" ? "o grupo econômico" : m.escopo}` : ""}{co?.linhas_treino ? ` (${co.linhas_treino} linhas de treino${co.dist_no_pool ? `, ${co.dist_no_pool} distribuidoras` : ""})` : ""}.</p>
          <ul>{vs.map((v) => <li key={v.variavel}><code>{v.variavel}</code>: {v.rotulo}{v.coeficiente !== null ? ` · coeficiente ${num(v.coeficiente)}${v.padronizado !== null ? ` (padronizado ${num(v.padronizado)})` : ""}` : ""}</li>)}</ul>
          {co?.status !== "recuperado_e_verificado" && <p className={s.limite}>{co?.motivo ? `Sem coeficientes: ${co.motivo}.` : "Coeficientes não disponíveis para este modelo."}</p>}
          {co?.forma && <p className={s.limite}>Forma: <code>{co.forma}</code>. Coeficientes descrevem associação no treino, não efeito causal.</p>}
        </>}
  </div>;
}

function Modelo({ serie }: { serie: SerieV2 }) {
  const m = serie.modelo; const e = serie.erros;
  if (!m) return null;
  return <div className={s.modelo} data-testid="motor-v2-modelo">
    <h3>Modelo da trajetória moderada: {m.id ?? "N/D"}</h3>
    <p>{m.tipo === "baseline" ? "Baseline" : m.tipo === "reconciliacao" ? "Reconciliação hierárquica" : "Aprendizado de máquina / regressão"} · base: {m.base_da_projecao ?? "N/D"}. {m.justificativa}</p>
    {m.mecanismo && <p><code>{m.mecanismo}</code></p>}
    <VariaveisModelo serie={serie} />
    <p>Erro retrospectivo (horizonte de 1 ano, {e?.origens ?? 0} origem(ns)): MAE {fmtV2(e?.mae, serie)} · RMSE {fmtV2(e?.rmse, serie)} · WAPE {pctV2(e?.wape)} · viés {fmtV2(e?.vies, serie)}
      {serie.melhor_baseline_medido ? ` · melhor baseline medido: ${serie.melhor_baseline_medido}` : ""}{serie.ganho_vs_melhor_baseline != null ? ` · ganho de MAE vs baseline ${pctV2(serie.ganho_vs_melhor_baseline, 1)}` : ""}.</p>
    {serie.cenarios_meta?.degenerados && <p className={s.estado}>Cenários degenerados: o histórico comparável não tem crescimento mais extremo que o moderado, então os três cenários coincidem.</p>}
    <p className={s.limite}>Não homologado: {m.motivo_nao_homologado}.</p>
  </div>;
}

function SerieGrupo({ ix, nome, series, comp }: { ix: IndiceV2; nome: string; series: { dist: number; empresa: string; serie: SerieV2 | undefined }[]; comp: CompletudeSerie<CenarioV2> | null }) {
  const ref = series.find((x) => x.serie)?.serie;
  const g = somaGrupo(series, "Moderado", "moderado");
  const build = useMemo(() => grafico(ix.anos_historicos, ix.anos_projecao, g.hist, 2025, g.hist.get(2025) ?? null, { Moderado: g.total }, "Moderado", false, ref ? ehContagemV2(ref) : true),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- g e ref derivam de series, que já está nas dependências
  [ix, series]);
  if (!ref) return <p role="status" className={s.alert}>Nenhuma distribuidora do grupo tem esta combinação.</p>;
  if (g.rotulo === "NAO_SOMAVEL") return <p role="status" className={s.alert} data-testid="motor-v2-nao-somavel">Potência de reguladores não é somável entre distribuidoras (potência própria e passante). Escolha uma distribuidora.</p>;
  const csv = g.total ? csvGrupoV2(nome, ref, g, ix.anos_projecao, series.length) : null;
  return <>
    {comp && comp.publicados.length === 0 && <CompletudeCenarios c={comp} rotulo={(x) => x} testId="motor-v2-completude" />}
    <p className={s.limite} data-testid="motor-v2-grupo-modelos">Não há um modelo único para o grupo: cada distribuidora tem o seu modelo; escolha uma distribuidora para ver modelo e variáveis.</p>
    <p className={s.limite} data-testid="motor-v2-grupo-extremos">Agregados mostram só a trajetória Moderada somada. Conservador e Agressivo não são somados num cenário do grupo; consulte-os por distribuidora.</p>
    <p className={s.estado} data-testid="motor-v2-grupo-rotulo"><b>{g.rotulo === "PARCIAL" ? "Total PARCIAL" : "Total do grupo"}</b> · {g.incluidas} de {series.length} distribuidoras com o Moderado publicado e âncora 2025.{g.faltam.length ? ` Fora da soma: ${g.faltam.map((e) => `${e} (${g.motivos[e]})`).join("; ")}. Nada foi preenchido com zero.` : ""}</p>
    {g.total && <EChart build={build} height={300} ariaLabel={`Soma Moderada do Motor V2 — ${ref.nome} — ${nome} — ${g.rotulo}`} testId="motor-v2-grafico-grupo" />}
    <div className={s.scroll} role="region" tabIndex={0} aria-label="Tabela do grupo no Motor V2">
      <table data-testid="motor-v2-tabela-grupo"><caption className={s.caption}>{ref.nome} ({ref.unidade}) · {nome} · {g.rotulo} · soma Moderada</caption>
        <thead><tr><th scope="col">Ano</th><th scope="col">Natureza</th><th scope="col">Observado (soma)</th><th scope="col">Moderado (soma)</th></tr></thead>
        <tbody>
          {[...g.hist.entries()].sort((x, y) => x[0] - y[0]).map(([a, v]) => <tr key={a}><th scope="row">{a}</th><td>Observado · soma das incluídas</td><td data-coluna="observado">{fmtV2(v, ref)}</td><td aria-label="Moderado: não se aplica a ano observado">—</td></tr>)}
          {ix.anos_projecao.map((a, i) => <tr key={a}><th scope="row">{a}</th><td>Projeção experimental</td><td aria-label="Observado: não se aplica a ano projetado">—</td><td>{g.total ? fmtV2(g.total[i], ref) : "N/D"}</td></tr>)}
        </tbody>
      </table>
    </div>
    {csv && <div className={s.acoes}><a className={s.export} data-testid="motor-v2-csv-grupo" download={`motor_v2_${ref.objetivo}_${ref.metrica}_grupo.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Exportar soma Moderada do grupo (CSV)</a></div>}
  </>;
}

function Cobertura({ ix, chave }: { ix: IndiceV2; chave: string }) {
  const o = ix.objetivos.find((x) => `${x.objetivo}|${x.metrica}` === chave);
  if (!o) return null;
  const total = ix.dists.length;
  return <div className={s.modelo} data-testid="motor-v2-cobertura">
    <h3>Cobertura nacional de {o.nome} ({o.unidade})</h3>
    {o.completude_cenarios && <p data-testid="motor-v2-completude-nacional">Séries com previsão: <b>{o.completude_cenarios.COMPLETA}</b> com os três cenários · <b>{o.completude_cenarios.PARCIAL}</b> parciais (Moderado com extremo bloqueado) · <b>{o.completude_cenarios.SEM_PREVISAO}</b> bloqueadas, sem cenário publicável.</p>}
    <p>{o.series_com_15_valores} de {total} distribuidoras com os 15 valores (5 anos × 3 cenários){o.series_com_cenario_bloqueado ? `; ${o.series_com_cenario_bloqueado} com cenário extremo bloqueado pela plausibilidade (sem os 15 valores)` : ""}. Estado das demais: {Object.entries(o.estados).filter(([e]) => !projetada({ estado: e })).map(([e, n]) => `${ix.estados[e]?.rotulo ?? e}: ${n}`).join(" · ") || "nenhuma"}.</p>
    {o.total_2030_moderado_todas != null ? <>
      <p>Total 2030 <b data-testid="motor-v2-rotulo-total">{o.rotulo_total}</b>{o.cobertura_estoque_2025 != null ? ` (cobre ${pctV2(o.cobertura_estoque_2025, 2)} do estoque 2025 do contrato)` : ""}: Moderado <b data-testid="motor-v2-total-moderado">{fmtV2(o.total_2030_moderado_todas, o)}</b>, somando {o.n_series_moderado_todas ?? "N/D"} séries com o Moderado publicado e âncora 2025.</p>
      <p className={s.limite} data-testid="motor-v2-total-so-moderado">O total nacional mostra apenas a trajetória Moderada. Somas de extremos individuais não formam um cenário nacional e não são apresentadas; os extremos valem por distribuidora.</p>
    </> : <p>{o.observacao ?? "Sem total nacional."}</p>}
  </div>;
}

/** Escopo da publicação experimental (termo 08), declarado pelo próprio índice servido: o que entra, o que ficou fora e por quê,
 * e as distribuidoras sem nenhuma projeção. */
function EscopoPublico({ ix }: { ix: IndiceV2 }) {
  const e = ix.escopo_publico;
  const r = ix.resumo;
  return <div className={s.modelo} data-testid="motor-v2-escopo" data-perfil={ix.perfil}>
    <h3>Escopo desta publicação experimental</h3>
    <p><b>{e.incluidas.length} combinações</b> de contagem e extensão (km) por distribuidora · {r.dist_com_alguma_projecao} de {r.universo.dist} distribuidoras com alguma projeção · {r.cobertura_previsao.com_15_valores} de {r.universo.combinacoes} séries ({pctV2(r.cobertura_previsao.fracao, 1)}) com os três cenários; {r.cobertura_previsao.com_moderado_e_extremo_bloqueado} só com o Moderado e um extremo bloqueado; {r.cobertura_previsao.series_bloqueadas_inteiras} bloqueadas inteiras. Todos os cenários são experimentais; agregados mostram só o Moderado.</p>
    <p data-testid="motor-v2-escopo-excluidas"><b>Fora desta publicação:</b> {e.excluidas.map((x) => `${x.nome} (${x.metrica === "potencia_kva" ? "kVA" : x.metrica})`).join(" · ")}. Motivos: {[...new Set(e.excluidas.map((x) => x.motivo))].join("; ")}.</p>
    <details><summary>{e.distribuidoras_sem_projecao.length} distribuidoras sem nenhuma projeção neste escopo</summary>
      <ul data-testid="motor-v2-escopo-dist-excluidas">{e.distribuidoras_sem_projecao.map((d) => <li key={d.dist}>{d.empresa} · DIST {d.dist}: {d.motivo}</li>)}</ul>
    </details>
    <p className={s.limite}>{e.motor_publicado}</p>
  </div>;
}

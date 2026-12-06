"use client";
import { Download, Info, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EChart, type ChartTokens } from "@/components/charts/EChart";
import { Button } from "@/components/ui/Button";
import { downloadText, EmptyState, LoadingBlock, useToast } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { Segmented } from "@/components/ui/Segmented";
import { displayName, type Dataset } from "@/lib/dataset";
import { useAsset } from "@/lib/data-context";
import { fmtMedida, toCSV, type UnidadeObjeto } from "@/lib/format";
import type { FiltroUniversal } from "@/lib/filtros-universais";
import { useQueryPatch, useQueryState } from "@/lib/url-state";
import { recorteLista, TITULO, type Tipo } from "./InventarioObjetos";
import s from "./explorar.module.css";

/** Produto do ETL (etl/bdgd2025/98_indicadores_infra.py): uma linha por objeto real, em colunas; razões já calculadas. */
export interface IndicadorMeta {
  id: string; rotulo: string; unidade: UnidadeObjeto; formula: string; fonte: string; aditivo: boolean; nota?: string;
  /** razão: [numerador, denominador], ambos indicadores do mesmo produto (a tela mostra os dois ao lado do quociente) */
  componentes?: [string, string];
  cobertura: { objetos: number; com_valor: number; nd: number };
}
export interface IndicadoresDoc {
  versao: string; tipo: Tipo; data_base: string; fonte: string; regra_nulos: string;
  excluidos: { baldes_sem_vinculo: number; nota: string };
  indicadores: IndicadorMeta[]; indisponiveis: Array<{ id: string; rotulo: string; motivo: string }>;
  motivos: Record<string, string>;
  objetos: { dist: number[]; chave: string[]; nome: string[]; cat?: Array<string | null>; sub?: Array<string | null> };
  valores: Record<string, Array<number | null>>;
  nd: Record<string, Record<string, string>>;
  alertas?: Record<string, Record<string, string>>;
  /** população do produto (auditoria 03/12): objetos, distribuidoras com cadastro e, nos conjuntos, códigos só do histórico */
  universo?: { objetos: number; distribuidoras_com_cadastro: number; distribuidoras_total: number; nota: string };
  /** conjuntos: DEC/FEC da apuração ANEEL (produto da Confiabilidade), junção por (DIST, código) e elegibilidade de 12 meses */
  continuidade?: { ano: number; fonte: string; conjuntos_bdgd: number; com_apuracao: number; elegiveis: number; apuracao_sem_conjunto_bdgd: number; nota: string };
}
/** indicadores que vêm da apuração de continuidade (não do inventário): a nota de método é a da Confiabilidade */
const CONTINUIDADE = new Set(["dec", "fec", "dec_limite", "fec_limite"]);
export type Ordem = "maiores" | "menores" | "todos";
export interface FiltroIndicador { dists: Set<number>; chaves?: Map<number, Set<string>>; subs?: Map<number, Set<string>>; categoria?: string | null; busca?: string; nomeDist?: (d: number) => string }

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Objetos do escopo (índices no documento), sem ordenar. Mesmos recortes do inventário: escopo de distribuidoras, recorte universal
 *  (elementos escolhidos ou SUB do alimentador), categoria do cartão e busca textual. Função pura (testada). */
export function filtrarObjetos(doc: IndicadoresDoc, f: FiltroIndicador): number[] {
  const o = doc.objetos, out: number[] = [];
  const q = f.busca ? norm(f.busca.trim()) : "";
  for (let i = 0; i < o.chave.length; i++) {
    const d = o.dist[i];
    if (!f.dists.has(d)) continue;
    if (f.chaves && !f.chaves.get(d)?.has(o.chave[i])) continue;
    if (f.subs && !f.subs.get(d)?.has(String(o.sub?.[i] ?? ""))) continue;
    if (f.categoria && o.cat && o.cat[i] !== f.categoria) continue;
    if (q && !norm(`${o.nome[i]} ${o.chave[i]} ${f.nomeDist ? f.nomeDist(d) : ""} ${d}`).includes(q)) continue;
    out.push(i);
  }
  return out;
}

/** Ranking exato: só objetos com valor; empate pelo nome e depois pela distribuidora (ordem estável e reprodutível).
 *  Devolve também os objetos sem valor (N/D), que ficam fora do ranking e aparecem ao fim de "Todos" com o motivo. */
export function rankear(doc: IndicadoresDoc, ind: string, idx: number[], ordem: Ordem): { ranking: number[]; semValor: number[] } {
  const v = doc.valores[ind] ?? [];
  const com = idx.filter((i) => v[i] !== null && v[i] !== undefined);
  const semValor = idx.filter((i) => v[i] === null || v[i] === undefined);
  const sinal = ordem === "menores" ? 1 : -1;
  const n = doc.objetos.nome, d = doc.objetos.dist;
  com.sort((a, b) => sinal * ((v[a] as number) - (v[b] as number)) || n[a].localeCompare(n[b], "pt-BR") || d[a] - d[b]);
  return { ranking: com, semValor };
}

const PAGINA = 50;
const PLURAL: Record<Tipo, string> = { sub: "subestações", ctmt: "alimentadores", ctat: "circuitos de alta tensão", conj: "conjuntos" };
const SING: Record<Tipo, string> = { sub: "subestação", ctmt: "alimentador", ctat: "circuito", conj: "conjunto" };
const PADRAO: Record<Tipo, string> = { sub: "consumidores", ctmt: "rede_mt_km", ctat: "rede_at_km", conj: "consumidores" };

/** carrega o produto só quando a seção chega perto da tela (ou se o link já pede um indicador): não pesa na análise principal */
function useVisivel(ativo: boolean) {
  const ref = useRef<HTMLElement>(null);
  // sem IntersectionObserver (ambiente antigo): carrega logo
  const [vis, setVis] = useState(() => ativo || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (vis || !ref.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVis(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [vis]);
  return { ref, vis: vis || ativo };
}

/** Cartão Todos de Subestações, Alimentadores, Circuitos AT e Conjuntos: classificação dos objetos por indicador, complementar ao
 *  "Analisar por" (que continua intacto). Top 10 maiores/menores ou todos (paginado), gráfico e tabela com a mesma lista e a mesma
 *  seleção, busca, CSV e detalhe do objeto. Valores e razões vêm prontos do ETL; aqui só se filtra pelo escopo e se ordena. */
export function IndicadoresInfra({ ds, tipo, dists, u, categoria, rotuloCategoria, bloqueioCaracteristica, escopoNome }: {
  ds: Dataset; tipo: Tipo; dists: number[]; u: FiltroUniversal; categoria?: string | null; rotuloCategoria?: string; bloqueioCaracteristica?: string; escopoNome: string;
}) {
  const patch = useQueryPatch();
  const [indQ] = useQueryState("ind");
  const [rkQ] = useQueryState("ind_rk");
  const [selQ] = useQueryState("ind_sel");
  const { ref, vis } = useVisivel(!!indQ || !!selQ);
  const doc = useAsset<IndicadoresDoc>(vis ? `infraestrutura/indicadores/${tipo}.json` : null);
  const rl = recorteLista(tipo, u);
  return (
    <section ref={ref as React.RefObject<HTMLElement>} className={s.analysis} aria-labelledby="ind-titulo" data-testid="indicadores-infra">
      <div className={s.analysisHead}>
        <div>
          <h3 className="headline" id="ind-titulo" style={{ fontSize: "1rem" }}>Classificar {PLURAL[tipo]} por indicador</h3>
          <div className="caption">{escopoNome}{rotuloCategoria ? ` · ${rotuloCategoria}` : ""} · cada linha identificada pela distribuidora e pelo código</div>
        </div>
      </div>
      {rl?.bloqueio ? <EmptyState title="Recorte universal não aplicável aos indicadores" tone="warn">{rl.bloqueio}</EmptyState>
        : bloqueioCaracteristica ? <EmptyState title="Características sem indicador por objeto" tone="warn">{bloqueioCaracteristica}</EmptyState>
        : !vis || doc.loading ? <LoadingBlock lines={3} label="Carregando indicadores" />
        : doc.error || !doc.data ? <EmptyState title="Indicadores indisponíveis" tone="warn">{doc.error ?? "Produto de indicadores não publicado."}</EmptyState>
        : categoria && !doc.data.objetos.cat ? <EmptyState title="Categoria sem campo por objeto" tone="warn">O produto de indicadores não traz a categoria escolhida por {SING[tipo]}; remova-a para classificar.</EmptyState>
        : <Painel ds={ds} tipo={tipo} doc={doc.data} dists={dists} chaves={rl?.chaves} subs={rl?.subs} nota={rl?.nota} categoria={categoria}
            ind={indQ && doc.data.valores[indQ] ? indQ : PADRAO[tipo]} rk={(rkQ === "menores" || rkQ === "todos" ? rkQ : "maiores") as Ordem} selQ={selQ}
            setInd={(v) => patch({ ind: v === PADRAO[tipo] ? null : v, ind_sel: null })} setRk={(v) => patch({ ind_rk: v === "maiores" ? null : v })}
            setSel={(v) => patch({ ind_sel: v })} />}
    </section>
  );
}

function Painel({ ds, tipo, doc, dists, chaves, subs, nota, categoria, ind, rk, selQ, setInd, setRk, setSel }: {
  ds: Dataset; tipo: Tipo; doc: IndicadoresDoc; dists: number[]; chaves?: Map<number, Set<string>>; subs?: Map<number, Set<string>>; nota?: string; categoria?: string | null;
  ind: string; rk: Ordem; selQ: string | null; setInd: (v: string) => void; setRk: (v: Ordem) => void; setSel: (v: string | null) => void;
}) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [n, setN] = useState(PAGINA);
  const meta = doc.indicadores.find((i) => i.id === ind)!;
  const sigla = useCallback((d: number) => (ds.dist(d) ? displayName(ds.dist(d)!) : `DIST ${d}`), [ds]);
  const chaveDists = dists.join(",");
  const base = useMemo(() => filtrarObjetos(doc, { dists: new Set(chaveDists.split(",").map(Number)), chaves, subs, categoria }), [doc, chaveDists, chaves, subs, categoria]);
  const filtrados = useMemo(() => (q.trim() ? filtrarObjetos(doc, { dists: new Set(chaveDists.split(",").map(Number)), chaves, subs, categoria, busca: q, nomeDist: sigla }) : base),
    [doc, base, q, chaveDists, chaves, subs, categoria, sigla]);
  const { ranking, semValor } = useMemo(() => rankear(doc, ind, filtrados, rk === "menores" ? "menores" : "maiores"), [doc, ind, filtrados, rk]);
  // posição no ranking do escopo inteiro (sem a busca): a busca só localiza objetos, não muda a posição
  const posicao = useMemo(() => { const r = rankear(doc, ind, base, rk === "menores" ? "menores" : "maiores").ranking; return new Map(r.map((i, k) => [i, k + 1])); }, [doc, ind, base, rk]);
  const lista = rk === "todos" ? [...ranking, ...semValor].slice(0, n) : ranking.slice(0, 10);
  const v = doc.valores[ind];
  const id = (i: number) => `${doc.objetos.dist[i]}:${doc.objetos.chave[i]}`;
  const sel = useMemo(() => { if (!selQ) return null; const k = base.find((i) => id(i) === selQ); return k ?? null; }, [selQ, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const nomeDe = (i: number) => doc.objetos.nome[i] || doc.objetos.chave[i];
  const motivo = (indId: string, i: number) => { const c = doc.nd[indId]?.[String(i)]; return c ? doc.motivos[c] ?? c : null; };
  const alerta = (indId: string, i: number) => doc.alertas?.[indId]?.[String(i)] ?? null;
  const soma = meta.aditivo ? ranking.reduce((a, i) => a + (v[i] as number), 0) : null;
  const multi = new Set(base.map((i) => doc.objetos.dist[i])).size > 1;

  const exportCSV = () => {
    const ordem = [...ranking, ...semValor];
    const nome = `bdgd_2025-12-31_indicadores_${tipo}_${ind}_${rk}.csv`;
    const header = ["data_base", "posicao", "dist", "distribuidora", "codigo", "nome", ...doc.indicadores.map((x) => `${x.id} (${x.unidade})`), `motivo_nd_${ind}`, `alerta_${ind}`];
    const linhas = (rk === "todos" ? ordem : ranking.slice(0, 10)).map((i) => ["2025-12-31", posicao.get(i) ?? "", doc.objetos.dist[i], sigla(doc.objetos.dist[i]), doc.objetos.chave[i], doc.objetos.nome[i],
      ...doc.indicadores.map((x) => doc.valores[x.id][i]), motivo(ind, i) ?? "", alerta(ind, i) ?? ""] as Array<string | number | null>);
    downloadText(nome, toCSV(header, linhas));
    toast(`${nome} exportado`);
  };

  const dadosGrafico = (rk === "todos" ? ranking.slice(0, Math.min(n, 20)) : lista).map((i) => ({ i, label: `${nomeDe(i)}${multi ? ` · ${sigla(doc.objetos.dist[i])}` : ""}`, v: v[i] as number }));
  const build = useCallback((t: ChartTokens) => ({
    grid: { left: 8, right: 80, top: 8, bottom: 4, containLabel: true },
    tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.hairline, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 },
      formatter: (p: { dataIndex: number }) => { const x = dadosGrafico[p.dataIndex]; return `<b>${x.label}</b><br/>${doc.objetos.chave[x.i]} · ${fmtMedida(x.v, meta.unidade)} ${meta.unidade === "%" ? "" : meta.unidade}`; } },
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", inverse: true, data: dadosGrafico.map((x) => (x.label.length > 40 ? x.label.slice(0, 39) + "…" : x.label)), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.text2, fontFamily: t.font, fontSize: 11 } },
    series: [{ type: "bar", barWidth: 11, data: dadosGrafico.map((x) => ({ value: x.v, itemStyle: { color: x.i === sel ? t.text : t.accent, borderRadius: 3 } })),
      label: { show: true, position: "right", color: t.text2, fontFamily: t.font, fontSize: 11, formatter: (p: { dataIndex: number }) => fmtMedida(dadosGrafico[p.dataIndex].v, meta.unidade) } }],
  }), [dadosGrafico, meta, sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const comp = meta.componentes?.map((c) => doc.indicadores.find((x) => x.id === c)).filter((x): x is IndicadorMeta => !!x) ?? [];
  const nAlertas = Object.keys(doc.alertas?.[ind] ?? {}).length;
  const opcoes = doc.indicadores.map((x) => ({ value: x.id, label: x.rotulo, meta: x.unidade }));
  return (
    <>
      <div className={s.invTools}>
        <Picker label="Indicador" value={ind} compact width={320} options={opcoes} onChange={setInd} testId="ind-indicador" />
        <Segmented label="Exibir" size="sm" value={rk} onChange={(x) => { setRk(x); setN(PAGINA); }} testId="ind-ranking"
          options={[{ value: "maiores", label: "Top 10 maiores" }, { value: "menores", label: "Top 10 menores" }, { value: "todos", label: "Todos" }]} />
        <label className={s.searchMini}><Search size={14} aria-hidden /><input value={q} onChange={(e) => { setQ(e.target.value); setN(PAGINA); }} placeholder={`Buscar ${SING[tipo]} por nome, código ou distribuidora`} aria-label={`Buscar ${SING[tipo]} nos indicadores`} data-testid="ind-busca" />{q && <button onClick={() => setQ("")} aria-label="Limpar busca"><X size={13} /></button>}</label>
        <span style={{ flex: 1 }} />
        <Button size="sm" onClick={exportCSV} disabled={!ranking.length && !semValor.length} data-testid="ind-csv"><Download size={13} /> CSV</Button>
      </div>
      <p className="caption" data-testid="ind-resumo">
        {ranking.length.toLocaleString("pt-BR")} {ranking.length === 1 ? SING[tipo] : PLURAL[tipo]} com valor{semValor.length ? ` · ${semValor.length.toLocaleString("pt-BR")} sem valor (N/D), fora do ranking` : ""}{q ? " · só os da busca" : ""}{nota ? ` · ${nota}` : ""}
        {soma !== null && !q && <> · soma no escopo: <b className="num" data-testid="ind-soma">{fmtMedida(soma, meta.unidade)}</b> {meta.unidade}</>}
        {!meta.aditivo && <> · não aditivo ({meta.nota})</>}
        {nAlertas > 0 && <> · <span data-testid="ind-n-alertas">⚠ {nAlertas.toLocaleString("pt-BR")} com alerta de cadastro (valor mantido, ver dica)</span></>}
      </p>
      {doc.universo && <p className="caption" data-testid="ind-universo">{doc.universo.nota}.</p>}
      {!lista.length ? <EmptyState title="Nenhum objeto no recorte">{q ? "A busca não encontrou objetos no escopo." : "Nenhum objeto do escopo tem este indicador."}</EmptyState> : (<>
        {dadosGrafico.length > 0 && <EChart build={build} height={Math.max(120, dadosGrafico.length * 24 + 16)} ariaLabel={`${meta.rotulo}: ${rk === "menores" ? "menores" : "maiores"} valores; os mesmos objetos estão na tabela abaixo`}
          onClickIndex={(k) => { const i = dadosGrafico[k]?.i; if (i !== undefined) setSel(sel === i ? null : id(i)); }} testId="ind-grafico" />}
        <div className={s.tableScroll} tabIndex={0} role="region" aria-label={`Ranking de ${PLURAL[tipo]} por ${meta.rotulo.toLowerCase()}`}>
          <table className={s.table} data-testid="ind-tabela">
            <caption className="sr-only">{meta.rotulo} ({meta.unidade}) por {SING[tipo]}</caption>
            <thead><tr><th scope="col">Posição</th><th scope="col" style={{ textAlign: "left" }}>{SING[tipo][0].toUpperCase() + SING[tipo].slice(1)}</th><th scope="col">Código</th><th scope="col">Distribuidora</th><th scope="col">{meta.rotulo} ({meta.unidade})</th>{comp.map((c, k) => <th key={c.id} scope="col" data-testid={`ind-comp-cab-${k}`}>{k === 0 ? "Numerador" : "Denominador"}: {c.rotulo.toLowerCase()} ({c.unidade})</th>)}</tr></thead>
            <tbody>
              {lista.map((i) => {
                const val = v[i], mot = val === null ? motivo(ind, i) : null, al = alerta(ind, i);
                return (
                  <tr key={i} className={s.row} tabIndex={0} aria-selected={sel === i} onClick={() => setSel(sel === i ? null : id(i))} data-testid={`ind-linha-${id(i)}`}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(sel === i ? null : id(i)); } }}>
                    <td className="num">{posicao.get(i) ? `${posicao.get(i)}º` : "—"}</td>
                    <td style={{ textAlign: "left" }}>{nomeDe(i)}</td>
                    <td><span className={s.code} style={{ marginLeft: 0 }}>{doc.objetos.chave[i]}</span></td>
                    <td title={`DIST ${doc.objetos.dist[i]}`}>{sigla(doc.objetos.dist[i])}</td>
                    <td data-testid="ind-valor">{val === null ? <span className="faint" title={mot ?? undefined}>N/D<span className="sr-only">: {mot}</span></span> : fmtMedida(val, meta.unidade)}
                      {al && <span title={al} data-testid="ind-alerta" style={{ marginLeft: 4, color: "var(--warn, #b45309)" }}>⚠<span className="sr-only">: {al}</span></span>}</td>
                    {comp.map((c) => { const x = doc.valores[c.id][i];
                      // extensão abaixo de 1 km em metros, para não exibir "0,0 km" (só exibição; o valor e o CSV não mudam)
                      return <td key={c.id} className="faint">{c.unidade === "km" && x !== null && x > 0 && x < 1 ? `${(x * 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} m` : fmtMedida(x, c.unidade)}</td>; })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rk !== "todos" && <p className="caption" data-testid="ind-nota-ranking">{rk === "maiores" ? "10 maiores" : "10 menores"} de {ranking.length.toLocaleString("pt-BR")} com valor no escopo{q ? " (da busca)" : ""}; empates ordenados pelo nome. “Todos” lista o restante; o CSV traz todos os indicadores de cada objeto.</p>}
        {rk === "todos" && ranking.length + semValor.length > n && <p className="caption" data-testid="ind-paginado">Mostrando {n.toLocaleString("pt-BR")} de {(ranking.length + semValor.length).toLocaleString("pt-BR")}. <button type="button" className={s.linkBtn} onClick={() => setN(n + PAGINA)} data-testid="ind-mais">Mostrar mais {PAGINA}</button> · <button type="button" className={s.linkBtn} onClick={() => setN(ranking.length + semValor.length)}>Mostrar todos</button></p>}
      </>)}
      {sel !== null && (
        <div className={s.detail} data-testid="ind-detalhe" aria-live="polite">
          <div className="headline" style={{ fontSize: "1rem" }}>{nomeDe(sel)} <span className={s.code}>{doc.objetos.chave[sel]}</span></div>
          <div className="caption">Distribuidora: {sigla(doc.objetos.dist[sel])} (DIST {doc.objetos.dist[sel]}){doc.objetos.sub?.[sel] ? ` · Subestação (CTMT.SUB): ${doc.objetos.sub[sel]}` : ""}{posicao.get(sel) ? ` · ${posicao.get(sel)}º em ${meta.rotulo.toLowerCase()} (${rk === "menores" ? "do menor" : "do maior"} para o ${rk === "menores" ? "maior" : "menor"}) no escopo` : ""}</div>
          <div className={s.detailGrid}>
            {doc.indicadores.map((x) => {
              const val = doc.valores[x.id][sel], mot = val === null ? motivo(x.id, sel) : null, al = alerta(x.id, sel);
              return (
                <div key={x.id} className={s.detailItem}>
                  <div className={s.detailLabel}>{x.rotulo}</div>
                  <div className={s.detailValue} data-testid={`ind-detalhe-${x.id}`}>{fmtMedida(val, x.unidade)}{val !== null && x.unidade !== "%" && <span className="caption"> {x.unidade}</span>}</div>
                  {(mot || al) && <div className="caption">{mot ?? al}</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className={s.note} data-testid="ind-metodo"><Info size={13} aria-hidden /><span>
        <b>{meta.rotulo}</b> ({meta.unidade}): {meta.formula}. Fonte: {meta.fonte}. Cobertura nacional: {meta.cobertura.com_valor.toLocaleString("pt-BR")} de {meta.cobertura.objetos.toLocaleString("pt-BR")} {PLURAL[tipo]} com valor.
        {" "}{meta.aditivo ? `Aditivo: ${meta.nota}.` : `Não aditivo: ${meta.nota}.`} Sem valor (N/D) não vira zero e fica fora do ranking.
        {CONTINUIDADE.has(meta.id) && doc.continuidade
          ? <span data-testid="ind-continuidade"> Continuidade {doc.continuidade.ano}: {doc.continuidade.com_apuracao.toLocaleString("pt-BR")} de {doc.continuidade.conjuntos_bdgd.toLocaleString("pt-BR")} conjuntos da BDGD com apuração ANEEL, {doc.continuidade.elegiveis.toLocaleString("pt-BR")} com 12 meses apurados; {doc.continuidade.nota}.</span>
          : " Contagens e extensões: nenhum registro vinculado ao objeto é zero comprovado; se nenhum objeto da distribuidora tem o ativo, o valor fica N/D na distribuidora inteira."}
        {doc.excluidos.baldes_sem_vinculo ? ` Registros sem vínculo identificável (sem código ou código sem cadastro) não são ${PLURAL[tipo]} e não entram.` : ""}
      </span></p>
      {doc.indisponiveis.length > 0 && <p className={s.note} data-testid="ind-indisponiveis"><Info size={13} aria-hidden /><span>Indisponível: {doc.indisponiveis.map((x) => `${x.rotulo} — ${x.motivo}`).join("; ")}.</span></p>}
    </>
  );
}

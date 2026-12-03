"use client";
import { Download, Info } from "lucide-react";
import { useMemo } from "react";
import { EChart, type ChartTokens } from "@/components/charts/EChart";
import { Button } from "@/components/ui/Button";
import { downloadText, EmptyState, LoadingBlock, useToast } from "@/components/ui/Feedback";
import { NOTA_BRASIL_OBSERVADO } from "@/lib/cobertura-nacional";
import type { Dataset } from "@/lib/dataset";
import { fmt, fmtCompact, toCSV } from "@/lib/format";
import { useInventarioNacional, type InventarioNacional } from "@/lib/filtros-universais-hooks";
import type { FiltroUniversal } from "@/lib/filtros-universais";
import type { InventarioData } from "@/lib/types";
import { ESPECIAL, METRICAS as METRICAS_INV, NAO_ADITIVAS, recorteLista, TITULO, type Tipo } from "./InventarioObjetos";
import s from "./explorar.module.css";

/** só ativos associados (contagens, km, kVA): atributos do próprio objeto, como a área do polígono (NUC-48), não entram */
const METRICAS = METRICAS_INV.filter((x): x is [string, string, "itens" | "km" | "kVA"] => x[2] === "itens" || x[2] === "km" || x[2] === "kVA");
/** Campo do inventário que corresponde à categoria dos cartões (Propriedade da SUB, tensão nominal de CTMT/CTAT). */
const CAMPO_CATEGORIA: Partial<Record<Tipo, string>> = { sub: "pos", ctmt: "ten_nom", ctat: "ten_nom" };
const medidaDe = (un: string) => (un === "km" ? "extensao_km" : un === "kVA" ? "potencia_kva" : "quantidade") as "extensao_km" | "potencia_kva" | "quantidade";

export interface LinhaPorAtivo {
  id: string; ativo: string; unidade: "itens" | "km" | "kVA";
  /** soma nos objetos com vínculo do escopo; null = nenhuma DIST do escopo tem o campo */
  vinculado: number | null;
  /** registros do mesmo ativo sem vínculo identificável (sem código ou código sem cadastro) no escopo */
  semVinculo: number | null;
  /** mesmo ativo, mesmos filtros, nas DISTs da base nacional */
  nacional: number | null;
  /** NUC-38: mesmo ativo no escopo inteiro, SEM o filtro de categoria/objeto, com e sem vínculo (denominador do "No recorte");
   *  null sem filtro (o recorte seria a própria população: não há parte a medir) */
  totalEscopo: number | null;
  dists: number; distsNacional: number;
}

/** Agregação "Por ativo" a partir do inventário oficial (vínculos deduplicados). Não é atributo da BDGD: é a soma, por tipo de ativo,
 *  dos ativos ligados aos objetos do escopo. Cada tipo mantém a própria unidade; nada é somado entre tipos. Função pura (testada). */
export function agregarPorAtivo(tipo: Tipo, invs: Record<number, InventarioData | undefined>, escopo: number[], nacional: number[],
  filtro: { categoria?: string | null; chaves?: Map<number, Set<string>>; subs?: Map<number, Set<string>> } = {}): LinhaPorAtivo[] {
  const soma = (dists: number[], esp: boolean) => {
    const out = new Map<string, { v: number; n: number; d: Set<number> }>();
    for (const d of dists) {
      const t = invs[d]?.[tipo];
      if (!t) continue;
      const ci = (c: string) => t.cols.indexOf(c);
      const cat = CAMPO_CATEGORIA[tipo];
      for (const r of t.rows) {
        const chave = String(r[ci("chave")]);
        const especial = chave in ESPECIAL;
        if (especial !== esp) continue;
        // filtros só se aplicam a objetos reais; com filtro, os registros sem vínculo não são atribuíveis e ficam fora
        if (esp && (filtro.categoria || filtro.chaves || filtro.subs)) continue;
        if (!esp && filtro.categoria && cat && String(r[ci(cat)] ?? "") !== filtro.categoria) continue;
        if (!esp && filtro.chaves && !filtro.chaves.get(d)?.has(chave)) continue;
        if (!esp && filtro.subs && !filtro.subs.get(d)?.has(String(r[ci("sub")]))) continue;
        for (const [m] of METRICAS) {
          const i = ci(m);
          if (i < 0) continue;
          let o = out.get(m); if (!o) { o = { v: 0, n: 0, d: new Set() }; out.set(m, o); }
          o.d.add(d);
          const v = r[i];
          if (typeof v === "number") { o.v += v; o.n++; }
        }
      }
    }
    return out;
  };
  const vin = soma(escopo, false), sem = soma(escopo, true), nac = soma(nacional, false);
  // denominador do "No recorte": o mesmo ativo em todo o escopo, sem filtro (objetos com vínculo + registros sem vínculo)
  const semFiltro = filtro.categoria || filtro.chaves || filtro.subs ? agregarPorAtivo(tipo, invs, escopo, [], {}) : null;
  const naoAd = NAO_ADITIVAS[tipo] ?? new Set<string>();
  return METRICAS.filter(([m]) => vin.has(m) && !naoAd.has(m)).map(([m, rotulo, un]) => {
    const a = vin.get(m)!, b = sem.get(m), c = nac.get(m);
    const vinculado = a.d.size ? a.v : null, semVinculo = b && b.d.size ? b.v : null;
    const sf = semFiltro?.find((x) => x.id === m);
    // sem filtro o recorte É a população inteira: o "No recorte" seria a própria população sobre si mesma (100% ou a cobertura de
    // vínculo, já mostrada à parte) e fica indisponível; só com categoria/objetos filtrados há uma parte a medir
    const totalEscopo = sf ? (sf.vinculado === null && sf.semVinculo === null ? null : (sf.vinculado ?? 0) + (sf.semVinculo ?? 0)) : null;
    return { id: m, ativo: rotulo, unidade: un, vinculado, semVinculo, nacional: c && c.d.size ? c.v : null, totalEscopo, dists: a.d.size, distsNacional: c?.d.size ?? 0 };
  });
}

/** Inventário nacional de um tipo -> mapa por DIST no formato do inventário por distribuidora (só a tabela do tipo). */
export function porDistDoNacional(nac: InventarioNacional | undefined, tipo: Tipo): Record<number, InventarioData | undefined> {
  if (!nac) return {};
  const cols = nac.cols.slice(1);
  const out: Record<number, InventarioData> = {};
  for (const r of nac.rows) {
    const d = r[0] as number;
    const inv = (out[d] ??= {} as InventarioData);
    const t = (inv[tipo] ??= { cols, rows: [] });
    t.rows.push(r.slice(1));
  }
  return out;
}

export function PorAtivoInfra({ ds, tipo, escopo, base, u, categoria, rotuloCategoria, nacionalIncompleto, escopoNome, brasil, bloqueioCaracteristica }: {
  ds: Dataset; tipo: Tipo; escopo: number[]; base: number[]; u: FiltroUniversal; categoria: string | null; rotuloCategoria?: string;
  nacionalIncompleto: boolean; escopoNome: string; brasil: boolean; bloqueioCaracteristica?: string;
}) {
  const toast = useToast();
  // NUC-38: um único arquivo nacional do tipo (Brasil, grupo ou distribuidora), em vez de um inventário por DIST
  const nac = useInventarioNacional(tipo);
  const invs = useMemo(() => porDistDoNacional(nac.data, tipo), [nac.data, tipo]);
  const rl = recorteLista(tipo, u);
  const linhas = useMemo(() => (nac.loading || rl?.bloqueio || bloqueioCaracteristica ? [] :
    agregarPorAtivo(tipo, invs, escopo, base, { categoria, chaves: rl?.chaves, subs: rl?.subs })), [nac.loading, invs, tipo, escopo, base, categoria, rl, bloqueioCaracteristica]);
  const noRecorte = (l: LinhaPorAtivo) => (l.vinculado !== null && l.totalEscopo ? l.vinculado / l.totalEscopo : null);
  const temFiltro = !!(categoria || rl?.chaves || rl?.subs);
  const motivoRecorte = temFiltro ? "denominador do mesmo ativo no escopo indisponível ou zero" : "sem recorte: a população analisada é o próprio total (a parte seria a população sobre si mesma); escolha uma categoria ou um elemento de infraestrutura";
  const ast = nacionalIncompleto ? "*" : "";
  const itens = linhas.filter((l) => l.unidade === "itens" && l.vinculado !== null);
  const build = (t: ChartTokens) => ({
    grid: { left: 8, right: 70, top: 10, bottom: 4, containLabel: true },
    tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.hairline, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 },
      formatter: (q: { dataIndex: number }) => `<b>${itens[q.dataIndex].ativo}</b><br/>${fmt(itens[q.dataIndex].vinculado)} itens` },
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", inverse: true, data: itens.map((c) => c.ativo), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.text2, fontFamily: t.font, fontSize: 11 } },
    series: [{ type: "bar", barWidth: 11, data: itens.map((c) => ({ value: c.vinculado, itemStyle: { color: t.accent, borderRadius: 3 } })),
      label: { show: true, position: "right", color: t.text2, fontFamily: t.font, fontSize: 11, formatter: (q: { dataIndex: number }) => fmtCompact(itens[q.dataIndex].vinculado, "quantidade") } }],
  });
  const doBr = (l: LinhaPorAtivo) => (l.vinculado !== null && l.nacional ? l.vinculado / l.nacional : null);
  const pct = (x: number | null) => (x === null ? "N/D" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: x < 0.001 ? 3 : 1 })}%`);
  const cobertura = (l: LinhaPorAtivo) => (l.vinculado !== null && l.semVinculo !== null && l.vinculado + l.semVinculo > 0 ? l.vinculado / (l.vinculado + l.semVinculo) : null);
  const exportCSV = () => {
    const nome = `bdgd_2025-12-31_${tipo}_por-ativo_${brasil ? "brasil" : "escopo"}.csv`;
    downloadText(nome, toCSV(["data_base", "versao", "objeto", "escopo", "distribuidoras", "categoria", "ativo", "unidade", "quantidade_vinculada", "sem_vinculo_identificavel", "cobertura_vinculo",
      "participacao_no_recorte", "motivo_participacao_no_recorte", "participacao_brasil", "base_participacao_brasil", "denominador_brasil", "distribuidoras_com_campo", "fonte"],
      linhas.map((l) => ["2025-12-31", ds.raw.release.release_id, TITULO[tipo], escopoNome, escopo.join(" "), categoria ?? "(todas)", l.ativo, l.unidade, l.vinculado, l.semVinculo, cobertura(l),
        noRecorte(l), noRecorte(l) === null ? motivoRecorte : "", brasil ? null : doBr(l), brasil ? "" : nacionalIncompleto ? "subtotal_nacional_observado" : "brasil_completo",
        brasil ? null : l.nacional, l.dists, `inventário oficial BDGD 2025 por ${TITULO[tipo].toLowerCase()} (vínculos deduplicados)`])));
    toast(`${nome} exportado`);
  };
  if (rl?.bloqueio) return <EmptyState title="Por ativo indisponível neste recorte" tone="warn">{rl.bloqueio}</EmptyState>;
  if (bloqueioCaracteristica) return <EmptyState title="Por ativo indisponível neste recorte" tone="warn">{bloqueioCaracteristica}</EmptyState>;
  if (nac.loading) return <LoadingBlock lines={4} label="Carregando o inventário das distribuidoras" />;
  if (nac.error) return <EmptyState title="Inventário indisponível" tone="warn">{nac.error}</EmptyState>;
  if (!linhas.length) return <EmptyState title="Sem ativos associados">Nenhuma distribuidora do escopo tem {TITULO[tipo].toLowerCase()} com ativos associados no inventário.</EmptyState>;
  return (
    <div data-testid="por-ativo">
      <div className={s.headActions} style={{ justifyContent: "flex-end", marginBottom: 6 }}>
        <Button size="sm" onClick={exportCSV} data-testid="por-ativo-csv"><Download size={13} /> CSV</Button>
      </div>
      {itens.length > 0 && <EChart build={build} height={Math.max(140, itens.length * 26 + 20)} ariaLabel="Quantidade de ativos associados por tipo (só contagens em itens); os valores estão na tabela abaixo" testId="chart-por-ativo" />}
      <div className={s.tableScroll} tabIndex={0} role="region" aria-label="Tabela por ativo">
        <table className={s.table} data-testid="tabela-por-ativo">
          <caption className="sr-only">Ativos associados a {TITULO[tipo].toLowerCase()} por tipo, em {escopoNome}</caption>
          <thead><tr><th scope="col">Ativo</th><th scope="col">Quantidade</th><th scope="col">No recorte</th>{!brasil && <th scope="col" title={nacionalIncompleto ? NOTA_BRASIL_OBSERVADO : undefined}>Do Brasil{ast}</th>}<th scope="col">Vínculo identificado</th><th scope="col">Distribuidoras</th></tr></thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} data-testid={`por-ativo-${l.id}`}>
                <td>{l.ativo}</td>
                <td>{l.vinculado === null ? "N/D" : `${fmt(l.vinculado, medidaDe(l.unidade))}${l.unidade === "itens" ? "" : ` ${l.unidade}`}`}</td>
                <td data-testid={`por-ativo-recorte-${l.id}`} title={noRecorte(l) !== null ? `${fmt(l.vinculado, medidaDe(l.unidade))} ÷ ${fmt(l.totalEscopo, medidaDe(l.unidade))} (mesmo ativo em todo o escopo, com e sem vínculo)` : motivoRecorte}>{noRecorte(l) !== null ? pct(noRecorte(l)) : <>N/D<span className="sr-only">: {motivoRecorte}</span></>}</td>
                {!brasil && <td title={doBr(l) !== null ? `${fmt(l.vinculado, medidaDe(l.unidade))} ÷ ${fmt(l.nacional, medidaDe(l.unidade))} (${l.distsNacional} distribuidoras)` : "denominador nacional indisponível ou zero"}>{pct(doBr(l))}</td>}
                <td title={l.semVinculo !== null ? `${fmt(l.semVinculo, medidaDe(l.unidade))} ${l.unidade} sem ${TITULO[tipo].toLowerCase().replace(/s$/, "")} identificável` : "sem registros sem vínculo no inventário deste recorte"}>{pct(cobertura(l))}</td>
                <td className="faint">{l.dists}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.note} data-testid="por-ativo-nota"><Info size={13} aria-hidden /><span>
        “Por ativo” agrega o inventário: soma, por tipo, dos ativos ligados {tipo === "sub" ? "às subestações" : tipo === "ctmt" ? "aos alimentadores" : tipo === "conj" ? "aos conjuntos" : "aos circuitos de alta tensão"} pelos vínculos oficiais da BDGD, contados uma única vez. Não é um atributo da base.
        Cada tipo mantém a sua unidade e nada é somado entre tipos. “No recorte”: quanto do ativo está nos objetos filtrados (categoria ou elemento escolhido), dividido pelo MESMO ativo em todo o escopo, com e sem vínculo, na mesma unidade{temFiltro ? "" : "; sem filtro fica N/D, porque o recorte é a própria população"}. O gráfico mostra só contagens (itens).
        “Vínculo identificado”: parte do ativo atribuída a {TITULO[tipo].toLowerCase()} do cadastro; o restante está sem código informado ou com código sem cadastro correspondente.
        {categoria && ` Filtrado por ${rotuloCategoria ?? categoria}: registros sem vínculo não são atribuíveis e ficam fora.`}
        {!brasil && ` “Do Brasil${ast}”: mesmo ativo e mesmos filtros na base nacional.`}{!brasil && nacionalIncompleto && ` * ${NOTA_BRASIL_OBSERVADO}`}
      </span></p>
    </div>
  );
}

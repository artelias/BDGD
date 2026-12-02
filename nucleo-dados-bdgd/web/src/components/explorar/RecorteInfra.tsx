"use client";
import { Download, Info } from "lucide-react";
import { useCallback, useMemo } from "react";
import { EChart, type ChartTokens } from "@/components/charts/EChart";
import { Button } from "@/components/ui/Button";
import { downloadText, EmptyState, useToast } from "@/components/ui/Feedback";
import { ROTULO_MEDIDA, UNIDADE } from "@/lib/ativos";
import type { Dataset } from "@/lib/dataset";
import {
  CAMPO_NIVEL, codigoUniversal, descreverFonte, resolverPlano, ROTULO_NIVEL_PLURAL, ROTULO_UNIVERSAL, selecaoPorDist, type FiltroUniversal, type Plano,
} from "@/lib/filtros-universais";
import { fmt, fmtCompact, toCSV } from "@/lib/format";
import type { InventarioData, MedidaConceito, MenuItem } from "@/lib/types";
import s from "./explorar.module.css";

const pct = (x: number | null) => (x === null ? "N/D" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: x < 0.001 ? 3 : 1 })}%`);

/** Explorar com recorte universal de infraestrutura (ou sem fonte exata): total, composição por elemento escolhido e CSV.
 *  Os números vêm do inventário por DIST (campo SUB/CTMT/CONJ do ativo) e passam pela guarda de reconciliação com o total oficial. */
export function RecorteInfra({ ds, item, plano, u, dists, inventarios, m, escopoNome }: {
  ds: Dataset; item: MenuItem; plano: Exclude<Plano, { tipo: "cubo" } | { tipo: "territorial" }>; u: FiltroUniversal; dists: number[];
  inventarios: Record<number, InventarioData | undefined>; m: MedidaConceito; escopoNome: string;
}) {
  const toast = useToast();
  const unidade = UNIDADE[m];
  const res = useMemo(() => (plano.tipo === "inventario"
    ? resolverPlano(plano, u, { dists, medida: m, inventarios, totais: ds.raw.ativosTotais?.[plano.ativo.id]?.[m] ?? [] }) : null), [plano, u, dists, m, inventarios, ds]);

  const linhas = useMemo(() => {
    if (!res || plano.tipo !== "inventario") return [];
    const sel = selecaoPorDist(u[plano.nivel]);
    const oficial = new Map((ds.raw.ativosTotais?.[plano.ativo.id]?.[m] ?? []).map((r) => [r[0], r[1]]));
    const out: Array<{ dist: number; sigla: string; chave: string; nome: string; v: number | null; part: number | null; motivo: string }> = [];
    for (const [d, c] of res.porDist) {
      const sigla = ds.dist(d)?.sigla.replaceAll("_", " ") ?? `DIST ${d}`;
      const tab = inventarios[d]?.[plano.nivel];
      const ci = tab?.cols.indexOf(plano.coluna) ?? -1, ck = tab?.cols.indexOf("chave") ?? -1, cn = tab?.cols.indexOf("nome") ?? -1;
      for (const chave of sel.get(d) ?? []) {
        const r = tab?.rows.find((x) => String(x[ck]) === chave);
        const v = c.v === null || !r || ci < 0 ? null : Number(r[ci] ?? 0);
        const tot = oficial.get(d) ?? null;
        out.push({ dist: d, sigla, chave, nome: r ? String(r[cn] ?? "") || chave : chave, v, part: v !== null && tot ? v / tot : null, motivo: c.v === null ? c.motivo : "" });
      }
    }
    return out.sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
  }, [res, plano, u, ds, inventarios, m]);

  const build = useCallback((t: ChartTokens) => {
    const data = linhas.slice(0, 14);
    return {
      grid: { left: 8, right: 70, top: 10, bottom: 4, containLabel: true },
      tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.hairline, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 },
        formatter: (q: { dataIndex: number }) => `<b>${data[q.dataIndex].nome}</b><br/>${data[q.dataIndex].v === null ? "N/D" : fmt(data[q.dataIndex].v, m)} ${unidade}` },
      xAxis: { type: "value", show: false },
      yAxis: { type: "category", inverse: true, data: data.map((c) => (c.nome.length > 36 ? c.nome.slice(0, 35) + "…" : c.nome)), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.text2, fontFamily: t.font, fontSize: 11 } },
      series: [{ type: "bar", barWidth: 11, data: data.map((c) => ({ value: c.v, itemStyle: { color: c.v === null ? t.nd : t.accent, borderRadius: 3 } })),
        label: { show: true, position: "right", color: t.text2, fontFamily: t.font, fontSize: 11, formatter: (q: { dataIndex: number }) => fmtCompact(data[q.dataIndex].v, m) } }],
    };
  }, [linhas, m, unidade]);

  if (plano.tipo === "indisponivel") {
    return (
      <>
        <div className={s.summary} data-testid="resumo">
          <div className={s.sumCell}>
            <div className={s.sumLabel}>{ROTULO_MEDIDA[m]} · {escopoNome} · recorte universal</div>
            <div className={s.sumValue} data-testid="valor-recorte">N/D</div>
            <div className={s.sumFoot}>sem fonte exata para este recorte</div>
          </div>
        </div>
        <section className={s.analysis} aria-label="Recorte universal sem fonte" data-testid="recorte-indisponivel">
          <EmptyState title="Recorte universal sem fonte exata" tone="warn">{plano.motivo} Nenhum valor é estimado; ajuste o recorte universal ou as características para ver números.</EmptyState>
        </section>
      </>
    );
  }

  const cel = [...(res?.porDist.values() ?? [])];
  const carregando = cel.some((c) => c.st === "e");
  const comValor = cel.filter((c) => c.v !== null);
  const nd = cel.filter((c) => c.v === null && c.st !== "e" && c.st !== "x").length;
  const total = comValor.length ? comValor.reduce((x, c) => x + (c.v as number), 0) : null;
  const oficialDonas = comValor.length ? [...(res?.porDist ?? [])].filter(([, c]) => c.v !== null)
    .reduce((x, [d]) => x + (ds.raw.ativosTotais?.[plano.ativo.id]?.[m]?.find((r) => r[0] === d)?.[1] ?? 0), 0) : null;
  const rotN = ROTULO_UNIVERSAL[plano.nivel].toLowerCase();

  const exportCSV = () => {
    const nome = `bdgd_2025-12-31_${item.id}_por-${plano.nivel}_${m}_recorte-universal.csv`;
    downloadText(nome, toCSV(["data_base", "versao", "ativo", "nivel", "dist", "sigla", "codigo", "nome", "medida", "unidade", "valor", "participacao_na_distribuidora", "motivo", "fonte", "recorte_universal"],
      linhas.map((l) => ["2025-12-31", ds.raw.release.release_id, plano.ativo.nome, ROTULO_UNIVERSAL[plano.nivel], l.dist, l.sigla, l.chave, l.nome, m, unidade, l.v, l.part, l.motivo, descreverFonte(plano), codigoUniversal(u)])));
    toast(`${nome} exportado`);
  };

  return (
    <>
      <div className={s.summary} data-testid="resumo">
        <div className={s.sumCell}>
          <div className={s.sumLabel}>{ROTULO_MEDIDA[m]} · {plano.ativo.nome} · recorte universal</div>
          <div className={s.sumValue} data-testid="valor-recorte">{carregando ? "…" : total === null ? "N/D" : `${fmt(total, m)}${m === "quantidade" ? "" : ` ${unidade}`}`}</div>
          <div className={s.sumFoot}>{carregando ? "carregando o inventário" : `${comValor.length} distribuidora(s) com valor${nd ? ` · ${nd} sem valor (guarda de reconciliação ou N/D oficial)` : ""}`}</div>
        </div>
        <div className={s.sumCell}>
          <div className={s.sumLabel}>Participação nas distribuidoras donas</div>
          <div className={s.sumValue} data-testid="part-donas">{pct(total !== null && oficialDonas ? total / oficialDonas : null)}</div>
          <div className={s.sumFoot}>recorte ÷ total oficial do ativo nas mesmas distribuidoras</div>
        </div>
      </div>
      <section className={s.analysis} aria-label={`${plano.ativo.nome} por ${rotN}`} data-testid="analise-infra">
        <div className={s.analysisHead}>
          <div>
            <div className="headline" style={{ fontSize: "1rem" }}>{ROTULO_MEDIDA[m]} por {rotN}</div>
            <div className="caption">{descreverFonte(plano)} · {unidade}</div>
          </div>
          <div className={s.headActions}>
            <Button size="sm" onClick={exportCSV} disabled={carregando || !linhas.length} data-testid="explorar-csv"><Download size={13} /> CSV</Button>
          </div>
        </div>
        {!linhas.length ? <EmptyState title="Nada no recorte">Nenhum elemento escolhido pertence às distribuidoras do escopo.</EmptyState> : (
          <>
            <EChart build={build} height={Math.max(120, Math.min(14, linhas.length) * 26 + 20)} ariaLabel={`${plano.ativo.nome} por ${rotN}; os valores estão na tabela abaixo`} testId="chart-infra" />
            <div className={s.tableScroll} tabIndex={0} role="region" aria-label={`Tabela por ${rotN}`}>
              <table className={s.table} data-testid="tabela-infra">
                <caption className="sr-only">{plano.ativo.nome} por {rotN}</caption>
                <thead><tr><th scope="col">{ROTULO_UNIVERSAL[plano.nivel]}</th><th scope="col">Distribuidora</th><th scope="col">{ROTULO_MEDIDA[m]} ({unidade})</th><th scope="col">Da distribuidora</th></tr></thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr key={`${l.dist}:${l.chave}`} className={s.row} title={l.motivo || undefined}>
                      <td>{l.nome}<span className={s.code}>{l.chave}</span></td>
                      <td>{l.sigla}</td>
                      <td>{l.v === null ? "N/D" : fmt(l.v, m)}</td>
                      <td>{pct(l.part)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <p className={s.note}><Info size={13} aria-hidden /><span>Valores pelo campo {CAMPO_NIVEL[plano.nivel]} de cada {plano.ativo.nome.toLowerCase()}, só nas distribuidoras em que o inventário por {rotN} soma exatamente o total oficial. A composição por características dentro de {ROTULO_NIVEL_PLURAL[plano.nivel]} exige o cubo territorial, ainda não publicado.</span></p>
      </section>
    </>
  );
}

"use client";
import { Download, Info, Search, X as Xi } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { EChart, type ChartTokens } from "@/components/charts/EChart";
import { Button } from "@/components/ui/Button";
import { EmptyState, LoadingBlock, downloadText } from "@/components/ui/Feedback";
import { MultiPick } from "@/components/ui/MultiPick";
import { Picker } from "@/components/ui/Picker";
import { Segmented } from "@/components/ui/Segmented";
import { toCSV } from "@/lib/format";
import { COR_GRUPO, nf, nomeGrupo, razao, useClusters, useConjuntosCluster, useIndiceClusters, type LinhaCl } from "@/lib/confiabilidade/clusters";
import type { EstadoConf } from "@/lib/confiabilidade/estado";
import type { Indice } from "@/lib/confiabilidade/tipos";
import s from "./conf.module.css";

/* NUC-43 — Grupos comparáveis: X/Y/Z escolhidos pelo usuário sobre o universo do ano e do escopo, com a COR do grupo de contexto
 * PRÉ-CALCULADO (trocar eixos muda a visualização, nunca os grupos). Alternativa 2D: X e Y nos eixos, Z no tamanho do ponto e na
 * tabela; um 3D interativo exige a dependência echarts-gl, não autorizada nesta entrega. */
const EIXOS: Array<[string, string, boolean]> = [
  ["uc", "Consumidores", true], ["km_mt", "Rede MT (km)", true], ["km_bt", "Rede BT (km)", true], ["uc_por_km2", "Densidade (UC/km²)", true], ["pct_uc_rural", "Consumidores em área não urbana (%)", false],
  ["km_mt_por_mil_uc", "Rede MT por mil UC", true], ["km_mt_por_alim", "Rede MT por alimentador (km)", true], ["alim", "Alimentadores", true], ["relig_por_100km", "Religadores por 100 km MT", false],
  ["tlcd_por_100km", "Telecomandados por 100 km MT", false], ["mwh_por_uc", "Consumo por UC (MWh)", true], ["dec", "DEC (h)", false], ["fec", "FEC (interrupções)", false],
  ["__dl", "DEC ÷ limite", false], ["__fl", "FEC ÷ limite", false],
];
const ROT = Object.fromEntries(EIXOS.map(([id, r]) => [id, r]));
const LOG = new Set(EIXOS.filter(([, , l]) => l).map(([id]) => id));
const v = (l: LinhaCl, id: string): number | null => (id === "__dl" ? razao(l.dec, l.ld) : id === "__fl" ? razao(l.fec, l.lf) : typeof l[id] === "number" ? (l[id] as number) : null);
const DESFECHO = new Set(["dec", "fec", "__dl", "__fl"]);
const PAG = 50;
const MAX_PONTOS = 4000;

export function GruposComparaveis({ indice, e, grupos: gruposC, onGrupos, foco, nacional = false }: {
  indice: Indice; e: EstadoConf; grupos?: string[]; onGrupos?: (g: string[]) => void;
  /** conjunto destacado no gráfico ("dist:c"); padrão: a seleção do mapa */ foco?: string | null;
  /** aba Grupos comparáveis: universo nacional, sem o recorte de distribuidora/grupo econômico do mapa */ nacional?: boolean;
}) {
  const cl = useClusters(), cc = useConjuntosCluster();
  const idx = useIndiceClusters(cc.dados);
  const [x, setX] = useState("uc"), [y, setY] = useState("km_mt"), [z, setZ] = useState<string>(e.ind);
  const [gruposL, setGruposL] = useState<string[]>([]);
  const grupos = gruposC ?? gruposL, setGrupos = onGrupos ?? setGruposL;
  const [so, setSo] = useState<"elegiveis" | "todos">("elegiveis");
  const [ord, setOrd] = useState<"maiores" | "menores">("maiores");
  const [q, setQ] = useState(""), [n, setN] = useState(PAG);
  const dists = useMemo(() => new Map(indice.distribuidoras.map((d) => [d.dist, d])), [indice]);
  const noEscopo = useCallback((l: LinhaCl) => (nacional ? true : e.dist !== null ? l.dist === e.dist : e.grupo ? dists.get(l.dist)?.grupo === e.grupo : true), [nacional, e.dist, e.grupo, dists]);
  const nomes = cc.dados?.nomes ?? {};
  const universo = useMemo(() => [...idx.values()].filter((l) => l.ano === e.ano && noEscopo(l)
    && (so === "todos" || (l.cl !== null && (!DESFECHO.has(z) || l.des)))
    && (!grupos.length || grupos.includes(String(l.cl)))), [idx, e.ano, noEscopo, so, grupos, z]);
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    const xs = universo.filter((l) => !t || `${nomes[`${l.dist}:${l.c}`] ?? ""} ${l.c} ${dists.get(l.dist)?.nome ?? ""}`.toLowerCase().includes(t));
    return xs.sort((a, b) => { const va = v(a, z), vb = v(b, z); return va === null ? 1 : vb === null ? -1 : ord === "maiores" ? vb - va : va - vb; });
  }, [universo, q, z, ord, nomes, dists]);
  const pontos = useMemo(() => universo.filter((l) => v(l, x) !== null && v(l, y) !== null && (!LOG.has(x) || v(l, x)! > 0) && (!LOG.has(y) || v(l, y)! > 0)), [universo, x, y]);
  const zs = pontos.map((l) => v(l, z)).filter((w): w is number => w !== null);
  const zmin = zs.length ? Math.min(...zs) : 0, zmax = zs.length ? Math.max(...zs) : 1;
  const alvo = foco !== undefined ? foco : e.dist !== null && e.conj !== null ? `${e.dist}:${e.conj}` : null;
  const build = useCallback((t: ChartTokens) => {
    const porG = new Map<number, LinhaCl[]>();
    for (const l of pontos.slice(0, MAX_PONTOS)) { const g = typeof l.cl === "number" ? l.cl : -1; if (!porG.has(g)) porG.set(g, []); porG.get(g)!.push(l); }
    const tam = (l: LinhaCl) => { const w = v(l, z); return w === null ? 4 : 4 + 14 * ((w - zmin) / Math.max(1e-9, zmax - zmin)); };
    return {
      grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
      legend: { top: 0, textStyle: { color: t.text2, fontSize: 11 }, type: "scroll" },
      tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.hairline, textStyle: { color: t.text, fontSize: 12 },
        formatter: (p: { data: { l: LinhaCl } }) => { const l = p.data.l; return `<b>${nomes[`${l.dist}:${l.c}`] ?? l.c}</b> · ${dists.get(l.dist)?.sigla ?? l.dist}<br/>${ROT[x]}: ${nf(v(l, x))}<br/>${ROT[y]}: ${nf(v(l, y))}<br/>${ROT[z]}: ${nf(v(l, z))}<br/>${nomeGrupo(cl.dados, l.cl)}`; } },
      xAxis: { type: LOG.has(x) ? "log" : "value", name: ROT[x], nameLocation: "middle", nameGap: 26, axisLabel: { color: t.text2, fontSize: 10, formatter: (v: number) => v.toLocaleString("pt-BR") }, splitLine: { lineStyle: { color: t.hairline } } },
      yAxis: { type: LOG.has(y) ? "log" : "value", name: ROT[y], axisLabel: { color: t.text2, fontSize: 10, formatter: (v: number) => v.toLocaleString("pt-BR") }, splitLine: { lineStyle: { color: t.hairline } } },
      series: [...porG.entries()].sort((a, b) => a[0] - b[0]).map(([g, ls]) => ({
        type: "scatter", name: g < 0 ? "Sem grupo" : g === 0 ? "Atípicos" : `Grupo ${g}`, itemStyle: { color: g < 0 ? t.nd : COR_GRUPO[g % COR_GRUPO.length], opacity: 0.75 },
        data: ls.map((l) => ({ value: [v(l, x), v(l, y)], symbolSize: tam(l), l, ...(alvo === `${l.dist}:${l.c}` ? { itemStyle: { borderColor: t.text, borderWidth: 2 } } : {}) })),
      })),
    };
  }, [pontos, x, y, z, zmin, zmax, nomes, dists, cl.dados, alvo]);
  if (cl.carregando || cc.carregando) return <LoadingBlock label="Carregando os grupos de contexto" />;
  if (!cl.dados || !cc.dados) return <EmptyState title="Grupos de contexto indisponíveis" tone="warn">{cl.erro ?? cc.erro}</EmptyState>;
  const csv = () => downloadText(`confiabilidade_grupos_comparaveis_${e.ano}.csv`, toCSV(["ano", "dist", "distribuidora", "conjunto", "codigo", "grupo", "distancia_ao_centro", "elegivel_desfecho", "uc", "km_mt", "dec", "fec", "ld", "lf", ROT[x], ROT[y], ROT[z], "motivo_exclusao"],
    lista.map((l) => [e.ano, l.dist, dists.get(l.dist)?.nome ?? "", nomes[`${l.dist}:${l.c}`] ?? "", l.c, nomeGrupo(cl.dados, l.cl), l.dc as number, l.des ? "sim" : "não", l.uc as number, l.km_mt as number, l.dec as number, l.fec as number, l.ld as number, l.lf as number, v(l, x), v(l, y), v(l, z), String(l.motivo ?? "")])));
  const m = cl.dados.metodo;
  return (
    <section style={{ marginTop: 28 }} aria-labelledby="gc-titulo" data-testid="conf-grupos">
      <div className={s.secaoTopo}><h3 className="headline" id="gc-titulo">Grupos comparáveis · {e.ano}</h3></div>
      <p className={s.blocoSub}>Conjuntos agrupados por <b>contexto operacional</b> ({m.features.join(", ")}; perfil de {cl.dados.ano_referencia}), sem DEC nem FEC na formação. {m.k} grupos por k-means (estabilidade por reamostragem: ARI mediano ≥ {m.ari_min}); conjuntos muito distantes de todos os centros ficam “atípicos”. Escolher eixos não muda os grupos.</p>
      <div className={s.filtros} role="toolbar" aria-label="Eixos e filtros dos grupos comparáveis">
        <Picker label="Eixo X" compact value={x} width={220} testId="gc-x" onChange={setX} options={EIXOS.map(([id, r]) => ({ value: id, label: r }))} />
        <Picker label="Eixo Y" compact value={y} width={220} testId="gc-y" onChange={setY} options={EIXOS.map(([id, r]) => ({ value: id, label: r }))} />
        <Picker label="Eixo Z (tamanho)" compact value={z} width={220} testId="gc-z" onChange={setZ} options={EIXOS.map(([id, r]) => ({ value: id, label: r }))} />
        <MultiPick label="Grupos" options={cl.dados.grupos.map((g) => ({ value: String(g.id), label: g.id === 0 ? "Atípicos" : `Grupo ${g.id}`, meta: `${g.conjuntos_2024}`, hint: g.rotulo, color: COR_GRUPO[g.id % COR_GRUPO.length] }))} value={grupos} onChange={setGrupos} testId="gc-grupos" width={360} />
        <Segmented label="Universo" size="sm" value={so} onChange={setSo} options={[{ value: "elegiveis", label: "Só elegíveis" }, { value: "todos", label: "Mostrar excluídos" }]} />
      </div>
      <div className={s.bloco}>
        <p className={s.blocoSub}>Cada ponto é um conjunto real (DIST, conjunto) em {e.ano}; cor = grupo de contexto; tamanho = {ROT[z]}. {pontos.length > MAX_PONTOS ? `Exibidos ${MAX_PONTOS.toLocaleString("pt-BR")} de ${pontos.length.toLocaleString("pt-BR")} pontos; a tabela e o CSV trazem todos. ` : ""}{universo.length - pontos.length > 0 ? `${universo.length - pontos.length} conjunto(s) sem valor em X ou Y ficam fora do gráfico (na tabela). ` : ""}<b>Visualização 2D</b>: o gráfico 3D com rotação exige a biblioteca echarts-gl, ainda não autorizada.</p>
        {pontos.length ? <EChart build={build} height={420} ariaLabel={`Dispersão de ${ROT[x]} × ${ROT[y]} por conjunto, cor por grupo de contexto; os valores estão na tabela abaixo`} testId="gc-grafico" /> : <EmptyState title="Sem pontos">Nenhum conjunto do recorte tem os dois eixos.</EmptyState>}
      </div>
      <div className={s.filtros} role="toolbar" aria-label="Tabela dos grupos comparáveis" style={{ marginTop: 12 }}>
        <label className={s.busca}><Search size={14} aria-hidden /><input value={q} onChange={(ev) => { setQ(ev.target.value); setN(PAG); }} placeholder="Buscar conjunto, código ou distribuidora" aria-label="Buscar conjunto" data-testid="gc-busca" />{q && <button onClick={() => setQ("")} aria-label="Limpar"><Xi size={13} /></button>}</label>
        <Segmented label="Ordenar" size="sm" value={ord} onChange={setOrd} options={[{ value: "maiores", label: `Maiores ${ROT[z]}` }, { value: "menores", label: `Menores ${ROT[z]}` }]} />
        <span className={s.espaco} />
        <span className="caption" data-testid="gc-contagem">{lista.length.toLocaleString("pt-BR")} conjuntos</span>
        <Button size="sm" onClick={csv} data-testid="gc-csv"><Download size={14} aria-hidden /> CSV</Button>
      </div>
      <div className={`${s.bloco} ${s.rolagem}`}>
        <table className={s.tabela} data-testid="gc-tabela">
          <thead><tr><th scope="col">Conjunto</th><th scope="col">Grupo</th><th scope="col">Consumidores</th><th scope="col">Rede MT (km)</th><th scope="col">DEC</th><th scope="col">FEC</th><th scope="col">DEC ÷ lim.</th><th scope="col">FEC ÷ lim.</th><th scope="col">Dist. ao centro</th>{![ "uc", "km_mt", "dec", "fec", "__dl", "__fl"].includes(z) && <th scope="col">{ROT[z]}</th>}</tr></thead>
          <tbody>{lista.slice(0, n).map((l) => (
            <tr key={`${l.dist}:${l.c}`} style={{ cursor: "pointer" }} title="Abrir na comparação A × B" onClick={() => e.set({ aba: "comparar", a: `${l.dist}-${l.c}`, b: null, bref: null }, true)} data-testid={`gc-linha-${l.dist}-${l.c}`}>
              <td>{nomes[`${l.dist}:${l.c}`] ?? l.c}<span className={s.sub}>{dists.get(l.dist)?.nome} · {l.c}{l.motivo ? ` · ${l.motivo}` : ""}</span></td>
              <td><span aria-hidden style={{ display: "inline-block", width: 9, height: 9, borderRadius: 9, background: typeof l.cl === "number" ? COR_GRUPO[l.cl % COR_GRUPO.length] : "var(--text-3)", marginRight: 6 }} />{l.cl === null ? "—" : l.cl === 0 ? "Atípico" : `G${l.cl}`}</td>
              <td>{nf(l.uc, 0)}</td><td>{nf(l.km_mt, 1)}</td><td>{nf(l.dec)}</td><td>{nf(l.fec)}</td>
              <td>{razao(l.dec, l.ld) === null || !l.des ? "N/D" : `${Math.round(razao(l.dec, l.ld)! * 100)}%`}</td><td>{razao(l.fec, l.lf) === null || !l.des ? "N/D" : `${Math.round(razao(l.fec, l.lf)! * 100)}%`}</td>
              <td>{nf(l.dc)}</td>{!["uc", "km_mt", "dec", "fec", "__dl", "__fl"].includes(z) && <td>{nf(v(l, z))}</td>}
            </tr>))}</tbody>
        </table>
        {lista.length > n && <p className="caption" data-testid="gc-paginacao">Mostrando {n} de {lista.length.toLocaleString("pt-BR")}. <button type="button" className={s.link} onClick={() => setN(n + PAG)} data-testid="gc-mais">Mostrar mais {PAG}</button></p>}
        <p className={s.nota}><Info size={13} aria-hidden />Grupo = contexto parecido, não desempenho; nenhum grupo é “bom” ou “ruim”. N/D em ÷ limite: apuração com menos de 12 meses ou sem limite publicado (fora dos rankings). Clique numa linha para comparar o conjunto como A.</p>
      </div>
    </section>
  );
}

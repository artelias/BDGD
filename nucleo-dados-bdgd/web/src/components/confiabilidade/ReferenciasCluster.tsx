"use client";
import { Download, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { downloadText } from "@/components/ui/Feedback";
import { toCSV } from "@/lib/format";
import { NOME_IND, UNIDADE_IND } from "@/lib/confiabilidade/calculo";
import { nf, nomeGrupo, percentil, razao, type CandidatoEvolucao, type ClustersProduto, type LinhaCl } from "@/lib/confiabilidade/clusters";
import type { Lado } from "@/lib/confiabilidade/estado";
import type { Indicador, Indice } from "@/lib/confiabilidade/tipos";
import s from "./conf.module.css";

const PERFIL: Array<[string, string, string]> = [
  ["uc", "Consumidores", "unidades"], ["km_mt", "Rede MT", "km"], ["uc_por_km2", "Densidade", "UC/km²"], ["pct_uc_rural", "Consumidores em área não urbana", "%"],
  ["km_mt_por_mil_uc", "Rede MT por mil consumidores", "km/mil UC"], ["km_mt_por_alim", "Rede MT por alimentador", "km/alim."], ["alim", "Alimentadores", "alim."],
  ["relig_por_100km", "Religadores por 100 km MT", "inst./100 km"], ["tlcd_por_100km", "Pontos telecomandados por 100 km MT", "inst./100 km"], ["mwh_por_uc", "Consumo por consumidor", "MWh/UC"],
];
const fmtV = (id: string, v: unknown) => (id === "pct_uc_rural" && typeof v === "number" ? `${nf(v * 100, 1)}%` : nf(v, id === "uc" || id === "alim" ? 0 : 2));

/** NUC-45/41 — B = "Benchmarking do cluster": A contra o PERFIL ESTATÍSTICO do seu grupo de contexto (mediana e quartis).
 *  Não é empresa nem conjunto real; nenhum DIST/CONJ é atribuído à mediana. */
export function ReferenciaCluster({ indice, produto, idx, a, nomeA, ano, ind }: { indice: Indice; produto: ClustersProduto; idx: Map<string, LinhaCl>; a: Lado; nomeA: string; ano: number; ind: Indicador }) {
  const la = idx.get(`${a.dist}:${a.conj}:${ano}`);
  const g = la && typeof la.cl === "number" ? produto.grupos.find((x) => x.id === la.cl) : undefined;
  if (!la || la.cl === null || la.cl === undefined) return <div className={s.bloco} data-testid="conf-ref-cluster"><p className={s.blocoTitulo}>Benchmarking do cluster</p><p className={s.blocoSub}>A não tem grupo de contexto em {ano}: {String(la?.motivo || "conjunto sem contexto completo neste ano")}. Nenhum perfil é comparado.</p></div>;
  if (la.cl === 0 || !g) return <div className={s.bloco} data-testid="conf-ref-cluster"><p className={s.blocoTitulo}>Benchmarking do cluster</p><p className={s.blocoSub}>A é atípico em {ano} (distância ao centro mais próximo acima do percentil {produto.metodo.percentil_atipico} do treino): não é forçado a um grupo homogêneo, e nenhum perfil de grupo é usado como referência.</p></div>;
  const pares = [...idx.values()].filter((l) => l.ano === ano && l.cl === la.cl);
  const p = g.perfil[String(ano)] ?? {};
  const des = g.desfecho[String(ano)];
  const exc = produto.excelencia[String(g.id)];
  const posicao = (id: string, v: unknown) => {
    const vs = pares.map((l) => l[id]).filter((x): x is number => typeof x === "number");
    return typeof v === "number" && vs.length >= 10 ? `P${Math.round(percentil(vs, v) * 100)}` : "N/D";
  };
  const desfechoA = (k: Indicador) => (la.des ? razao(la[k], la[k === "dec" ? "ld" : "lf"]) : null);
  const posDes = (k: Indicador) => {
    const vs = pares.filter((l) => l.des).map((l) => razao(l[k], l[k === "dec" ? "ld" : "lf"])).filter((x): x is number => x !== null);
    const v = desfechoA(k);
    return v !== null && vs.length >= 10 ? `P${Math.round(percentil(vs, v) * 100)}` : "N/D";
  };
  const linhas: Array<[string, string, string, string, string]> = [
    ...(["dec", "fec"] as Indicador[]).flatMap((k): Array<[string, string, string, string, string]> => [
      [`${NOME_IND[k]} (${UNIDADE_IND[k]})`, la.des ? nf(la[k]) : `${nf(la[k])} (apuração parcial ou sem limite)`, nf(p[k]?.mediana), p[k] ? `${nf(p[k]!.p25)} – ${nf(p[k]!.p75)}` : "N/D", (() => { const vs = pares.filter((l) => l.des).map((l) => l[k]).filter((x): x is number => typeof x === "number"); return la.des && typeof la[k] === "number" && vs.length >= 10 ? `P${Math.round(percentil(vs, la[k] as number) * 100)}` : "N/D"; })()],
      [`${NOME_IND[k]} ÷ limite`, desfechoA(k) === null ? "N/D" : `${Math.round(desfechoA(k)! * 100)}%`, des?.[`${k}_lim` as "dec_lim"] ? `${Math.round(des[`${k}_lim` as "dec_lim"]!.mediana * 100)}%` : "N/D", des?.[`${k}_lim` as "dec_lim"] ? `${Math.round(des[`${k}_lim` as "dec_lim"]!.p25 * 100)}% – ${Math.round(des[`${k}_lim` as "dec_lim"]!.p75 * 100)}%` : "N/D", posDes(k)],
    ]),
    ...PERFIL.map(([id, nome, un]): [string, string, string, string, string] => [`${nome} (${un})`, fmtV(id, la[id]), fmtV(id, p[id]?.mediana), p[id] ? `${fmtV(id, p[id]!.p25)} – ${fmtV(id, p[id]!.p75)}` : "N/D", posicao(id, la[id])]),
  ];
  const csv = () => downloadText(`confiabilidade_benchmarking_cluster_${a.dist}-${a.conj}_${ano}.csv`, toCSV(["metrica", "A", "mediana_grupo", "p25_p75_grupo", "posicao_de_A_no_grupo", "grupo", "conjuntos_no_grupo", "ano", "observacao"],
    linhas.map((l) => [...l, nomeGrupo(produto, g.id), pares.length, ano, "perfil estatístico do grupo (não é empresa nem conjunto real)"])));
  return (
    <div className={s.bloco} data-testid="conf-ref-cluster">
      <div className={s.secaoTopo}><p className={s.blocoTitulo} style={{ margin: 0 }}>{nomeA} (A) × perfil do seu grupo de contexto · {ano}</p><span className={s.espaco} /><Button size="sm" onClick={csv} data-testid="conf-ref-cluster-csv"><Download size={14} aria-hidden /> CSV</Button></div>
      <p className={s.blocoSub} data-testid="conf-ref-cluster-grupo"><b>{nomeGrupo(produto, g.id)}</b> · {pares.length.toLocaleString("pt-BR")} conjuntos em {ano} ({g.distribuidoras_2024} distribuidoras em 2024). Referência estatística (mediana e quartis): <b>não é uma empresa nem um conjunto real</b>. DEC/FEC e limites: {nf(p.dec?.n, 0)} pares elegíveis; perfil físico: todos os membros do grupo.</p>
      <table className={s.tabela} data-testid="conf-ref-cluster-tabela">
        <thead><tr><th scope="col">Medida</th><th scope="col"><span className={s.vA}>A</span></th><th scope="col">Mediana do grupo</th><th scope="col">Quartis do grupo (P25–P75)</th><th scope="col">Posição de A no grupo</th></tr></thead>
        <tbody>{linhas.map((l) => <tr key={l[0]}><td>{l[0]}</td><td className={s.vA}>{l[1]}</td><td>{l[2]}</td><td>{l[3]}</td><td>{l[4]}</td></tr>)}</tbody>
      </table>
      <p className={s.nota}><Info size={13} aria-hidden />Grupos formados só por contexto (porte, rede MT, densidade e ruralidade em {produto.ano_referencia}); DEC e FEC não entram na formação. Percentil baixo de {NOME_IND[ind]} = menos interrupção que os pares do grupo, não prova de eficiência causal.
        {exc?.validada ? <> Referência real de excelência do grupo (desempenho sustentado 2024–2025): <b>{exc.n}</b> ({indice.distribuidoras.find((d) => d.dist === exc.dist)?.nome}), escolhível em “Conjunto B”{exc.alerta ? ` — atenção: ${exc.alerta}` : ""}.
          {exc.sensibilidade && <> Sensibilidade: {exc.sensibilidade.so_2025.mesma ? "mesma escolha" : `outra escolha (${exc.sensibilidade.so_2025.n})`} usando só 2025; {exc.sensibilidade.sem_conjuntos_abaixo_de_1000_uc === null ? "sem candidato" : exc.sensibilidade.sem_conjuntos_abaixo_de_1000_uc.mesma ? "mesma escolha" : `outra escolha (${exc.sensibilidade.sem_conjuntos_abaixo_de_1000_uc.n})`} excluindo conjuntos com menos de 1.000 UCs{exc.sensibilidade.sem_valor_oficial_zero && !exc.sensibilidade.sem_valor_oficial_zero.mesma ? `; sem DEC/FEC oficial igual a zero, a referência seria ${exc.sensibilidade.sem_valor_oficial_zero.n}` : ""}.</>}{exc.alerta_piora ? ` Atenção: ${exc.alerta_piora}.` : ""}</>
          : <> Sem referência real de excelência validada neste grupo: {exc?.motivo}.</>}</p>
    </div>
  );
}

const EVOL: Array<[string, string, number]> = [
  ["dec", "DEC (h)", 2], ["fec", "FEC (interrupções)", 2], ["__dl", "DEC ÷ limite", 0], ["__fl", "FEC ÷ limite", 0], ["uc", "Consumidores", 0], ["km_mt", "Rede MT (km)", 1], ["km_bt", "Rede BT (km)", 1],
  ["alim", "Alimentadores", 0], ["sec_religador", "Religadores (instalações)", 0], ["sec_tlcd", "Pontos telecomandados", 0], ["sec", "Pontos de seccionamento", 0], ["trafos", "Transformadores de distribuição", 0], ["reg_eq", "Reguladores de tensão", 0],
];
const val = (l: LinhaCl | undefined, id: string) => !l ? null : id === "__dl" ? (l.des ? razao(l.dec, l.ld) : null) : id === "__fl" ? (l.des ? razao(l.fec, l.lf) : null) : typeof l[id] === "number" ? (l[id] as number) : null;
const mudancaCadastral = (l: LinhaCl | undefined) => Array.isArray(l?.alertas) && l.alertas.some((x) => typeof x === "string" && x.startsWith("variacao_cadastral"));
const comparavelTemporal = (linhas: Array<LinhaCl | undefined>) => linhas.every((l) => Boolean(l?.des && l?.ctx)) && !mudancaCadastral(linhas[1]);
const fmtE = (id: string, v: number | null, d: number) => (v === null ? "N/D" : id.startsWith("__") ? `${Math.round(v * 100)}%` : nf(v, d));
const delta = (id: string, a: number | null, b: number | null, d: number, permitido = true) => (!permitido || a === null || b === null ? "N/D" : id.startsWith("__") ? `${b - a > 0 ? "+" : ""}${Math.round((b - a) * 100)} p.p.` : `${b - a > 0 ? "+" : ""}${nf(b - a, d)}`);

/** NUC-42/45 — B = "Ideal (evolução)": conjunto REAL do mesmo grupo de contexto de 2024, que melhorou em 2025. A e B em 2024 e 2025 e as
 *  mudanças de infraestrutura OBSERVADAS (não causais). */
export function EvolucaoAB({ indice, idx, a, b, nomeA, nomeB, candidato, regras }: { indice: Indice; idx: Map<string, LinhaCl>; a: Lado; b: Lado; nomeA: string; nomeB: string; candidato?: CandidatoEvolucao; regras?: string }) {
  const A = [idx.get(`${a.dist}:${a.conj}:2024`), idx.get(`${a.dist}:${a.conj}:2025`)], B = [idx.get(`${b.dist}:${b.conj}:2024`), idx.get(`${b.dist}:${b.conj}:2025`)];
  const nomeB_ = `${nomeB} · ${indice.distribuidoras.find((d) => d.dist === b.dist)?.nome ?? b.dist}`;
  const aOk = comparavelTemporal(A), bOk = comparavelTemporal(B) && Boolean(candidato);
  const nHistB = [2022, 2023].filter((ano) => idx.get(`${b.dist}:${b.conj}:${ano}`)?.des).length;
  const fmtAno = (l: LinhaCl | undefined, id: string, v: number | null, d: number) => fmtE(id, v, d) + ((id === "dec" || id === "fec") && l && !l.des && v !== null ? " (não comparável)" : "");
  const csv = () => downloadText(`confiabilidade_evolucao_${a.dist}-${a.conj}_x_${b.dist}-${b.conj}.csv`, toCSV(["medida", "A_2024", "A_2025", "delta_A", "B_2024", "B_2025", "delta_B", "conjunto_A", "conjunto_B", "observacao"],
    EVOL.map(([id, nome]) => { const a0 = val(A[0], id), a1 = val(A[1], id), b0 = val(B[0], id), b1 = val(B[1], id);
      return [nome, a0, a1, !aOk || a0 === null || a1 === null ? null : a1 - a0, b0, b1, !bOk || b0 === null || b1 === null ? null : b1 - b0, nomeA, nomeB_, `mudança observada, não causal; A comparável: ${aOk ? "sim" : "não"}; B comparável: ${bOk ? "sim" : "não"}`]; })));
  return (
    <div className={s.bloco} style={{ marginTop: 16 }} data-testid="conf-evolucao">
      <div className={s.secaoTopo}><p className={s.blocoTitulo} style={{ margin: 0 }}>Melhorou 2024→2025 (referência de evolução): A e B em 2024 e 2025</p><span className={s.espaco} /><Button size="sm" onClick={csv} data-testid="conf-evolucao-csv"><Download size={14} aria-hidden /> CSV</Button></div>
      <p className={s.blocoSub} data-testid="conf-evolucao-por-que">B = <b>{nomeB_}</b>, conjunto real sugerido automaticamente{candidato ? <>: mesmo grupo de contexto de A em 2024, melhora em <b>{candidato.melhora}</b> de 2024 para 2025 acima da variação mediana do grupo, distância de contexto {nf(candidato.dist_contexto)} (intervalos interquartis){candidato.mesma_empresa ? "; da mesma distribuidora de A (não havia candidato de outra empresa mais próximo)" : ""}</> : " (referência não confirmada entre os candidatos deste alvo)"}.</p>
      {(!aOk || !bOk) && <p className={s.nota} data-testid="conf-evolucao-incomparavel"><Info size={13} aria-hidden />{!aOk ? "A: comparação temporal indisponível (apuração, contexto ou identidade cadastral incomparáveis). " : ""}{!bOk ? "B: referência ou comparação temporal não validada. " : ""}Os valores observados permanecem visíveis, mas as variações Δ dos lados não comparáveis ficam N/D.</p>}
      {candidato && nHistB < 2 && <p className={s.nota} data-testid="conf-evolucao-historico"><Info size={13} aria-hidden />Histórico de B insuficiente para avaliar integralmente regressão à média: {nHistB} de 2 anos elegíveis em 2022–2023. Ausência de sinal não equivale a ausência de risco.</p>}
      {candidato?.alerta_regressao_media && <p className={s.nota} data-testid="conf-evolucao-rtm"><Info size={13} aria-hidden />Cautela: o DEC ou FEC ÷ limite de B em 2024 estava mais de 20% acima da média do próprio B em 2022–2023{candidato.dec_lim_2022_2023 != null ? ` (DEC ÷ limite: ${Math.round(candidato.dec_lim_2022_2023 * 100)}% em 2022–2023, ${Math.round((candidato.dec_lim_2024 ?? 0) * 100)}% em 2024, ${Math.round((candidato.dec_lim_2025 ?? 0) * 100)}% em 2025)` : ""}; parte da melhora pode ser volta ao nível habitual. Candidatos sem esse sinal são sugeridos primeiro.</p>}
      <div className={s.rolagem}>
        <table className={s.tabela} data-testid="conf-evolucao-tabela">
          <thead><tr><th scope="col">Medida</th><th scope="col"><span className={s.vA}>A 2024</span></th><th scope="col"><span className={s.vA}>A 2025</span></th><th scope="col">Δ A</th><th scope="col"><span className={s.vB}>B 2024</span></th><th scope="col"><span className={s.vB}>B 2025</span></th><th scope="col">Δ B</th></tr></thead>
          <tbody>{EVOL.map(([id, nome, d]) => {
            const a0 = val(A[0], id), a1 = val(A[1], id), b0 = val(B[0], id), b1 = val(B[1], id);
            return <tr key={id}><td>{nome}</td><td className={s.vA}>{fmtAno(A[0], id, a0, d)}</td><td className={s.vA}>{fmtAno(A[1], id, a1, d)}</td><td>{delta(id, a0, a1, d, aOk)}</td><td className={s.vB}>{fmtAno(B[0], id, b0, d)}</td><td className={s.vB}>{fmtAno(B[1], id, b1, d)}</td><td>{delta(id, b0, b1, d, bOk)}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <p className={s.nota}><Info size={13} aria-hidden />As variações de infraestrutura são as observadas na BDGD dos dois anos; podem refletir obras, reconfiguração ou atualização cadastral. Não comprovam que causaram a melhora: manutenção, clima, vegetação, origem das falhas e transferência de cargas não estão nestes dados. Pergunta útil para investigar, não recomendação de investimento.{regras ? ` Regras: ${regras}` : ""}</p>
    </div>
  );
}

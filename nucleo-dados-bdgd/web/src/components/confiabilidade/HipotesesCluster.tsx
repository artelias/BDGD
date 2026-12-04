"use client";
import { Info } from "lucide-react";
import { useState } from "react";
import { EmptyState, LoadingBlock } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { useRecurso } from "@/lib/confiabilidade/dados";
import { nomeGrupo, useClusters } from "@/lib/confiabilidade/clusters";
import type { Hipotese, Indicador } from "@/lib/confiabilidade/tipos";
import s from "./conf.module.css";

type Veredito = "COMPATIVEL" | "NAO_SUSTENTADA" | "INCONCLUSIVA" | "SEM_DADOS" | "AMOSTRA_INSUFICIENTE";
interface ResultadoCluster {
  grupo: number; hipotese: string; variavel: string; alvo: Indicador; n: number; distribuidoras: number; conjuntos?: number; spearman?: number | null; parcial?: number | null;
  dentro_dist?: number | null; p_bruto?: number | null; q_bruto_bh?: number | null; p_ajustado?: number | null; q_ajustado?: number | null;
  parcial_ic95?: [number, number] | null; dentro_dist_ic95?: [number, number] | null; parcial_nacional?: number | null;
  veredito: Veredito; veredito_versao_1?: Veredito | null; motivo?: string; sinal_diferente_do_nacional?: boolean;
}
interface Interacao { hipotese: string; alvo?: Indicador; grupos: number[]; parciais?: number[]; estatistica: number | null; gl: number | null; p: number | null; q_bh?: number | null; conclusao?: string | null; motivo?: string }
interface H7Grupo { grupo: number; veredito: string; evidencia: string; itens: Array<{ variavel: string; n: number; spearman: number | null; ic95: [number, number] | null }> }
interface ProdutoHip {
  versao: string; bootstrap: number; minimos: { conjunto_anos: number; distribuidoras: number }; comparacoes: number; notas: string[]; resultados: ResultadoCluster[];
  interacoes?: Interacao[]; h7_por_grupo?: H7Grupo[];
}

const LEIGO: Record<Veredito, string> = {
  COMPATIVEL: "Compatível: efeito ajustado na direção esperada, significativo após correção por múltiplas comparações e presente dentro das distribuidoras.",
  NAO_SUSTENTADA: "Não sustentada: efeito ajustado significativo no sentido contrário, ou desprezível com os dois intervalos inteiros dentro de ±0,10.",
  INCONCLUSIVA: "Inconclusiva: a evidência ajustada não permite concluir (intervalo inclui zero, sinais divergem ou não resiste à correção).",
  SEM_DADOS: "Sem dados suficientes da variável neste grupo.",
  AMOSTRA_INSUFICIENTE: "Não testada: amostra pequena para inferência formal; só estimativa descritiva.",
};
const CURTO: Record<Veredito, string> = { COMPATIVEL: "Compatível", NAO_SUSTENTADA: "Não sustentada", INCONCLUSIVA: "Inconclusiva", SEM_DADOS: "Sem dados", AMOSTRA_INSUFICIENTE: "Não testada" };
const f2 = (v: number | null | undefined) => (v === null || v === undefined ? "N/D" : `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const ic = (x?: [number, number] | null) => (x ? `${f2(x[0])} a ${f2(x[1])}` : "sem IC");
const p = (v?: number | null) => (v === null || v === undefined ? "N/D" : v < 0.001 ? "< 0,001" : v.toLocaleString("pt-BR", { maximumFractionDigits: 3 }));

/** NUC-44 — mesmas hipóteses da análise nacional, dentro de cada grupo de contexto, com inferência do efeito AJUSTADO (versão 2). */
export function HipotesesCluster({ ind, hipoteses }: { ind: Indicador; hipoteses: Hipotese[] }) {
  const cl = useClusters();
  const hp = useRecurso<ProdutoHip>("clusters/hipoteses.json");
  const [g, setG] = useState<string>("1");
  if (cl.carregando || hp.carregando) return <LoadingBlock label="Carregando as hipóteses por grupo" />;
  if (!cl.dados || !hp.dados) return <EmptyState title="Hipóteses por grupo ainda não publicadas">{hp.erro ?? cl.erro}</EmptyState>;
  const grupos = cl.dados.grupos.filter((x) => x.id > 0);
  const linhas = hp.dados.resultados.filter((r) => String(r.grupo) === g && r.alvo === ind);
  const enun = new Map(hipoteses.map((h) => [h.id, h]));
  const inter = (hp.dados.interacoes ?? []).filter((i) => !i.alvo || i.alvo === ind);
  const h7 = (hp.dados.h7_por_grupo ?? []).find((h) => String(h.grupo) === g);
  return (
    <section style={{ marginTop: 22 }} aria-labelledby="hc-titulo" data-testid="conf-hip-cluster">
      <div className={s.secaoTopo}><h3 className="headline" id="hc-titulo">Hipóteses por grupo de contexto</h3><span className={s.espaco} />
        <Picker label="Grupo" compact value={g} width={420} testId="hc-grupo" onChange={setG} options={grupos.map((x) => ({ value: String(x.id), label: nomeGrupo(cl.dados, x.id), meta: `${x.conjuntos_2024} conj.` }))} /></div>
      <div className={`${s.bloco} ${s.rolagem}`}>
        <p className={s.blocoSub}>Efeito ajustado pelo contexto, dentro do grupo escolhido. IC 95% e p por bootstrap de distribuidoras inteiras (conjuntos e anos da mesma empresa reamostrados juntos); q ajustado por Benjamini–Hochberg sobre {hp.dados.comparacoes} comparações hipótese × grupo. Inferência formal só com ≥ {hp.dados.minimos.conjunto_anos} conjunto-anos e ≥ {hp.dados.minimos.distribuidoras} distribuidoras.</p>
        {!linhas.length ? <EmptyState title="Sem hipóteses deste indicador no grupo">Nenhuma hipótese de {ind.toUpperCase()} foi calculada para este grupo.</EmptyState> : (
          <table className={s.tabela} data-testid="hc-tabela">
            <thead><tr><th scope="col">Hipótese</th><th scope="col">Conclusão no grupo</th><th scope="col">Amostra</th><th scope="col">Efeito ajustado (IC 95%)</th><th scope="col">Dentro da distribuidora (IC 95%)</th><th scope="col">q ajustado · p</th><th scope="col">Nacional</th></tr></thead>
            <tbody>{linhas.map((r) => (
              <tr key={r.hipotese} data-testid={`hc-${r.hipotese}`}>
                <td><b>{r.hipotese}</b><span className={s.sub}>{enun.get(r.hipotese)?.enunciado ?? r.variavel}</span></td>
                <td><b data-testid={`hc-veredito-${r.hipotese}`}>{CURTO[r.veredito]}</b><span className={s.sub}>{LEIGO[r.veredito]}</span>{r.motivo && <span className={s.sub}>{r.motivo}</span>}</td>
                <td>{r.n.toLocaleString("pt-BR")} conj.-anos<span className={s.sub}>{r.conjuntos !== undefined ? `${r.conjuntos.toLocaleString("pt-BR")} conjuntos · ` : ""}{r.distribuidoras} distribuidoras</span></td>
                <td>{f2(r.parcial)}<span className={s.sub}>{ic(r.parcial_ic95)}</span></td>
                <td>{f2(r.dentro_dist)}<span className={s.sub}>{ic(r.dentro_dist_ic95)}</span></td>
                <td>{p(r.q_ajustado)} · {p(r.p_ajustado)}<span className={s.sub}>bruto (descritivo): p {p(r.p_bruto)}</span></td>
                <td>{f2(r.parcial_nacional)}{r.sinal_diferente_do_nacional && <span className={s.sub}>sinal diferente</span>}</td>
              </tr>))}</tbody>
          </table>
        )}
        {inter.length > 0 && (
          <details style={{ marginTop: 14 }} data-testid="hc-interacoes">
            <summary>Os efeitos diferem entre grupos? Teste formal de interação ({ind.toUpperCase()})</summary>
            <table className={s.tabela}>
              <thead><tr><th scope="col">Hipótese</th><th scope="col">Grupos testados</th><th scope="col">Wald (gl)</th><th scope="col">p · q BH</th><th scope="col">Leitura</th></tr></thead>
              <tbody>{inter.map((i) => (
                <tr key={i.hipotese}><td><b>{i.hipotese}</b></td><td>{i.grupos.map((x) => `G${x}`).join(", ") || "—"}</td>
                  <td>{i.estatistica === null ? "N/D" : `${i.estatistica.toLocaleString("pt-BR")} (${i.gl})`}</td><td>{p(i.p)} · {p(i.q_bh)}</td><td>{i.conclusao ?? i.motivo ?? "N/D"}</td></tr>))}</tbody>
            </table>
          </details>
        )}
        {h7 && (
          <details style={{ marginTop: 14 }} data-testid="hc-h7">
            <summary>H7 no grupo: mudanças de infraestrutura (2022→2023) × variação posterior (2023→2025) — {h7.veredito === "SEM_DADOS" ? "não testada (amostra insuficiente)" : h7.veredito.toLowerCase().replace("_", " ")}</summary>
            <p className={s.blocoSub}>{h7.evidencia}</p>
            <table className={s.tabela}>
              <thead><tr><th scope="col">Variação</th><th scope="col">n</th><th scope="col">Spearman (IC 95%)</th></tr></thead>
              <tbody>{h7.itens.map((x) => <tr key={x.variavel}><td>{x.variavel}</td><td>{x.n.toLocaleString("pt-BR")}</td><td>{x.spearman === null ? "N/D (n < 200)" : `${f2(x.spearman)} · ${ic(x.ic95)}`}</td></tr>)}</tbody>
            </table>
          </details>
        )}
        <p className={s.nota}><Info size={13} aria-hidden />{hp.dados.notas.join(" · ")}.</p>
      </div>
    </section>
  );
}

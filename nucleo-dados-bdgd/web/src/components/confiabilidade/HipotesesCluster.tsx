"use client";
import { Info } from "lucide-react";
import { useState } from "react";
import { EmptyState, LoadingBlock } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { useRecurso } from "@/lib/confiabilidade/dados";
import { nomeGrupo, useClusters } from "@/lib/confiabilidade/clusters";
import type { Hipotese, Indicador } from "@/lib/confiabilidade/tipos";
import s from "./conf.module.css";

interface ResultadoCluster {
  grupo: number; hipotese: string; variavel: string; alvo: Indicador; n: number; distribuidoras: number; spearman?: number | null; parcial?: number | null; dentro_dist?: number | null;
  p_bruto?: number | null; q_bh?: number | null; parcial_ic95?: [number, number] | null; dentro_dist_ic95?: [number, number] | null; parcial_nacional?: number | null;
  veredito: "COMPATIVEL" | "NAO_SUSTENTADA" | "INCONCLUSIVA" | "SEM_DADOS" | "AMOSTRA_INSUFICIENTE"; motivo?: string; sinal_diferente_do_nacional?: boolean;
}
interface ProdutoHip { versao: string; bootstrap: number; minimos: { conjunto_anos: number; distribuidoras: number }; comparacoes: number; notas: string[]; resultados: ResultadoCluster[] }

const LEIGO: Record<ResultadoCluster["veredito"], string> = {
  COMPATIVEL: "Os dados do grupo são compatíveis com a hipótese (associação na direção esperada, com controle de contexto e dentro das distribuidoras).",
  NAO_SUSTENTADA: "No grupo, os dados não sustentam a hipótese (associação ausente ou no sentido contrário).",
  INCONCLUSIVA: "No grupo, os dados não permitem concluir: os intervalos incluem associação nula ou os sinais divergem.",
  SEM_DADOS: "Sem dados suficientes da variável neste grupo.",
  AMOSTRA_INSUFICIENTE: "Amostra pequena para inferência formal: há só a estimativa descritiva, sem intervalo nem veredito.",
};
const f2 = (v: number | null | undefined) => (v === null || v === undefined ? "N/D" : `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const ic = (x?: [number, number] | null) => (x ? `${f2(x[0])} a ${f2(x[1])}` : "sem IC");
const p = (v?: number | null) => (v === null || v === undefined ? "N/D" : v < 0.001 ? "< 0,001" : v.toLocaleString("pt-BR", { maximumFractionDigits: 3 }));

/** NUC-44 — mesmas hipóteses da análise nacional, dentro de cada grupo de contexto. Camada nova: os vereditos nacionais não mudam. */
export function HipotesesCluster({ ind, hipoteses }: { ind: Indicador; hipoteses: Hipotese[] }) {
  const cl = useClusters();
  const hp = useRecurso<ProdutoHip>("clusters/hipoteses.json");
  const [g, setG] = useState<string>("1");
  if (cl.carregando || hp.carregando) return <LoadingBlock label="Carregando as hipóteses por grupo" />;
  if (!cl.dados || !hp.dados) return <EmptyState title="Hipóteses por grupo ainda não publicadas">{hp.erro ?? cl.erro}</EmptyState>;
  const grupos = cl.dados.grupos.filter((x) => x.id > 0);
  const linhas = hp.dados.resultados.filter((r) => String(r.grupo) === g && r.alvo === ind);
  const enun = new Map(hipoteses.map((h) => [h.id, h]));
  return (
    <section style={{ marginTop: 22 }} aria-labelledby="hc-titulo" data-testid="conf-hip-cluster">
      <div className={s.secaoTopo}><h3 className="headline" id="hc-titulo">Hipóteses por grupo de contexto</h3><span className={s.espaco} />
        <Picker label="Grupo" compact value={g} width={420} testId="hc-grupo" onChange={setG} options={grupos.map((x) => ({ value: String(x.id), label: nomeGrupo(cl.dados, x.id), meta: `${x.conjuntos_2024} conj.` }))} /></div>
      <div className={`${s.bloco} ${s.rolagem}`}>
        <p className={s.blocoSub}>As mesmas hipóteses da análise nacional, calculadas só com os conjuntos do grupo escolhido (mesmo controle de contexto, mesmo bootstrap por distribuidora, mesmo critério de veredito). Inferência formal só com ≥ {hp.dados.minimos.conjunto_anos} conjunto-anos e ≥ {hp.dados.minimos.distribuidoras} distribuidoras. {hp.dados.comparacoes} comparações hipótese × grupo: q-valor de Benjamini–Hochberg ao lado do valor-p bruto.</p>
        {!linhas.length ? <EmptyState title="Sem hipóteses deste indicador no grupo">Nenhuma hipótese de {ind.toUpperCase()} foi calculada para este grupo.</EmptyState> : (
          <table className={s.tabela} data-testid="hc-tabela">
            <thead><tr><th scope="col">Hipótese</th><th scope="col">Conclusão no grupo</th><th scope="col">Amostra</th><th scope="col">Parcial (IC 95%)</th><th scope="col">Nacional</th><th scope="col">p bruto · q BH</th></tr></thead>
            <tbody>{linhas.map((r) => (
              <tr key={r.hipotese} data-testid={`hc-${r.hipotese}`}>
                <td><b>{r.hipotese}</b><span className={s.sub}>{enun.get(r.hipotese)?.enunciado ?? r.variavel}</span></td>
                <td>{LEIGO[r.veredito]}{r.motivo && <span className={s.sub}>{r.motivo}</span>}{r.sinal_diferente_do_nacional && <span className={s.sub}>Sinal diferente do nacional (descritivo; diferença entre grupos não testada formalmente).</span>}</td>
                <td>{r.n.toLocaleString("pt-BR")} conj.-anos<span className={s.sub}>{r.distribuidoras} distribuidoras</span></td>
                <td>{f2(r.parcial)}<span className={s.sub}>{ic(r.parcial_ic95)}</span></td>
                <td>{f2(r.parcial_nacional)}</td>
                <td>{p(r.p_bruto)} · {p(r.q_bh)}</td>
              </tr>))}</tbody>
          </table>
        )}
        <p className={s.nota}><Info size={13} aria-hidden />{hp.dados.notas.join(" · ")}.</p>
      </div>
    </section>
  );
}

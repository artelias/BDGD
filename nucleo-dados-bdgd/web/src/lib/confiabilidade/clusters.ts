"use client";
import { useMemo } from "react";
import { useRecurso } from "./dados";

/* NUC-39 a NUC-45 — produto de grupos de contexto operacional (confiabilidade/clusters.py). Exploratório: não altera DEC/FEC oficiais.
 * Os grupos são formados SÓ por contexto (porte, extensão de rede MT, densidade, ruralidade) em 2024; DEC/FEC não entram. */

export interface Resumo5 { n: number; p25: number; mediana: number; p75: number }
export interface SelecaoK { k: number; silhueta: number; ari_mediano: number; ari_p10: number; menor_grupo: number; menor_n_dist: number; aprovado: boolean }
export interface Grupo {
  id: number; rotulo: string; conjuntos_2024: number; distribuidoras_2024: number;
  perfil: Record<string, Record<string, Resumo5 | null>>;
  desfecho: Record<string, { dec_lim: Resumo5 | null; fec_lim: Resumo5 | null }>;
}
export interface Excelencia {
  validada: boolean; motivo?: string; dist?: number; c?: string; n?: string; ano?: number; dec?: number; fec?: number; ld?: number; lf?: number;
  pct_dec_lim?: number; pct_fec_lim?: number; elegiveis?: number; candidatos?: number; criterio?: string;
  dec_2024?: number; fec_2024?: number; uc?: number; escore?: number; alerta?: string | null; alerta_piora?: string | null;
  top3?: Array<{ dist: number; c: string; n: string; escore: number; uc: number | null }>;
  sensibilidade?: { so_2025: { dist: number; c: string; n: string; mesma: boolean }; sem_conjuntos_abaixo_de_1000_uc: { dist: number; c: string; n: string; mesma: boolean } | null; sem_valor_oficial_zero?: { dist: number; c: string; n: string; mesma: boolean } | null };
}
export interface Destaque { cl: number; dist: number; medida: "dec_lim" | "fec_lim"; c: string; n: string; valor: number; conjuntos_da_empresa_no_grupo: number }
export interface ClustersProduto {
  versao: string; ano_referencia: number; anos: number[]; estado: string;
  metodo: { features: string[]; algoritmo: string; k: number; semente: number; selecao_k: SelecaoK[]; nota: string; corte_atipico: number; percentil_atipico: number; ari_min: number; ari_p10_min: number; min_conjuntos: number; min_distribuidoras: number };
  cobertura: Record<string, { conjuntos: number; contexto: number; desfecho: number; ambos: number; exclusoes: Record<string, number> }>;
  grupos: Grupo[]; excelencia: Record<string, Excelencia>; destaques: Destaque[]; regras_evolucao: string;
}
export interface ConjuntosCluster { versao: string; campos: string[]; linhas: Array<Array<number | string | boolean | null | string[]>>; nomes: Record<string, string> }
export interface CandidatoEvolucao { dist: number; c: string; n: string; dist_contexto: number; melhora: "DEC e FEC" | "só DEC" | "só FEC"; mesma_empresa: boolean; alerta_regressao_media?: boolean; dec_lim_2022_2023?: number | null; dec_lim_2024?: number; dec_lim_2025?: number }
export interface EvolucaoProduto { versao: string; regras: string; candidatos: Record<string, CandidatoEvolucao[]> }

export const useClusters = (ativo = true) => useRecurso<ClustersProduto>(ativo ? "clusters/clusters.json" : null);
export const useConjuntosCluster = (ativo = true) => useRecurso<ConjuntosCluster>(ativo ? "clusters/conjuntos.json" : null);
export const useEvolucao = (ativo = true) => useRecurso<EvolucaoProduto>(ativo ? "clusters/evolucao.json" : null);

/** Linha de um conjunto num ano no produto de clusters (acesso por nome de campo). */
export type LinhaCl = Record<string, number | string | boolean | null | string[]> & { dist: number; c: string; ano: number; cl: number | null };
export function indexar(t: ConjuntosCluster | undefined): Map<string, LinhaCl> {
  const m = new Map<string, LinhaCl>();
  if (!t) return m;
  for (const r of t.linhas) {
    const o = Object.fromEntries(t.campos.map((k, i) => [k, r[i]])) as LinhaCl;
    o.c = String(o.c);
    m.set(`${o.dist}:${o.c}:${o.ano}`, o);
  }
  return m;
}
export function useIndiceClusters(t: ConjuntosCluster | undefined) {
  return useMemo(() => indexar(t), [t]);
}

export const nomeGrupo = (p: ClustersProduto | undefined, id: number | null | undefined) =>
  id === null || id === undefined ? "Sem grupo (contexto incompleto)" : id === 0 ? "Atípicos (sem grupo homogêneo)" : `Grupo ${id} · ${p?.grupos.find((g) => g.id === id)?.rotulo ?? ""}`;

export const nf = (v: unknown, d = 2) => (typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("pt-BR", { maximumFractionDigits: d }) : "N/D");
export const razao = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" && b > 0 ? a / b : null);
export function percentil(vals: number[], v: number): number {
  const a = [...vals].sort((x, y) => x - y);
  let k = 0;
  while (k < a.length && a[k] <= v) k++;
  return a.length ? k / a.length : 0;
}
/** Paleta categórica dos grupos (0 = atípicos em cinza). Índices estáveis por id de grupo. */
export const COR_GRUPO = ["#8a8f98", "#4f7cff", "#16a37f", "#e0a106", "#d4583b", "#9b5de5", "#00a6c8", "#c2185b", "#6d8b22", "#795548", "#3949ab"];

"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { load, loadSemCache, useAsset } from "./data-context";
import {
  escolherProjecao, escreverUniversal, lerUniversal, LIMPAR_UNIVERSAL, mesclarTerritorial, partesDaProjecao, reduzirTerritorial, universalAtivo, type ConceitoTerritorialArquivo, type FiltroUniversal,
  type IndiceProjecoes, type IndiceTerritorial, type ListaMunicipiosArquivo, type Municipio, type ProjecaoArquivo, type ProjecaoInfo, type RelacoesDist,
} from "./filtros-universais";
import type { ConceitoData, InventarioData } from "./types";
import { useQueryPatch } from "./url-state";

/** Recorte universal na URL (u_area, u_mun, u_sub, u_ctmt, u_conj): sobrevive à troca de ativo, de análise (A1/A2) e de gráfico. */
export function useFiltroUniversal() {
  const params = useSearchParams();
  const patch = useQueryPatch();
  const chave = (["u_area", "u_mun", "u_sub", "u_ctmt", "u_conj"] as const).map((k) => params.get(k) ?? "").join("\u0001");
  const u = useMemo(() => lerUniversal((k) => params.get(k)), [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((p: Partial<FiltroUniversal>) => patch(escreverUniversal(p)), [patch]);
  const limpar = useCallback(() => patch(LIMPAR_UNIVERSAL), [patch]);
  return { u, set, limpar, ativo: universalAtivo(u) };
}

/** Inventários por DIST (subestações, alimentadores, circuitos AT e conjuntos) para as DISTs pedidas. */
export function useInventarios(dists: number[]) {
  const key = [...new Set(dists)].sort((a, b) => a - b).join(",");
  const [st, set] = useState<{ key: string; data: Record<number, InventarioData>; error?: string }>({ key: "", data: {} });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    Promise.all(key.split(",").map((d) => load<InventarioData>(`inventario/${d}.json`).then((x) => [Number(d), x] as const)))
      .then((pares) => alive && set({ key, data: Object.fromEntries(pares) }))
      .catch((e: Error) => alive && set({ key, data: {}, error: e.message }));
    return () => { alive = false; };
  }, [key]);
  if (!key) return { loading: false, data: {} as Record<number, InventarioData | undefined> };
  const pronto = st.key === key;
  return { loading: !pronto, data: (pronto ? st.data : {}) as Record<number, InventarioData | undefined>, error: pronto ? st.error : undefined };
}

/** Índice dos cubos territoriais. Ausente (404) = recurso não publicado: as telas voltam às fontes nacionais (falha fechada). */
export const useIndiceTerritorial = () => useAsset<IndiceTerritorial>("territorial/indice.json");
/** NUC-46/47: índice das projeções nacionais materializadas (enxuto, ~9 KB); ausente (404) = caminho por DIST. */
export const useIndiceProjecoes = (ativo: boolean) => useAsset<IndiceProjecoes>(ativo ? "territorial/projecoes/indice.json" : null);

/** Cubos territoriais dos conceitos pedidos, só nas DISTs do recorte, mesclados por conceito (um ConceitoData com o cubo "territorial").
 *
 *  NUC-38 — escala nacional sem limite de distribuidoras: com `manter`, cada arquivo por DIST é REDUZIDO às dimensões pedidas assim
 *  que chega (soma exata por grupo, mesma regra de nulos e de "não se aplica" do motor de cubos) e o arquivo bruto é descartado; o
 *  navegador guarda só o cubo reduzido (ex.: transformadores × subestação × tipo), nunca os 99 cubos completos. Os arquivos são
 *  baixados em lotes (carregamento progressivo, com contagem `feitos/total` para a tela). */
export function useTerritorial(indice: IndiceTerritorial | undefined, conceitos: string[], dists: Set<number> | null, manter?: string[] | null) {
  const alvo = [...new Set(conceitos)].sort().join(",");
  const distKey = dists ? [...dists].sort((a, b) => a - b).join(",") : "";
  const manterKey = manter ? [...new Set(manter)].join(",") : "";
  const pedidos = useMemo(() => {
    if (!indice || !dists || !alvo) return [] as Array<[string, number]>;
    const out: Array<[string, number]> = [];
    for (const c of alvo.split(",")) for (const d of indice.conceitos[c]?.dists ?? []) if (dists.has(d)) out.push([c, d]);
    return out;
  }, [indice, alvo, distKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = `${alvo}|${manterKey}|${pedidos.map(([c, d]) => `${c}/${d}`).join(",")}`;
  /* NUC-46/47: cubo reduzido (escopos grandes) -> projeção nacional materializada, UM arquivo por conceito com o bloco já reduzido
   * de cada DIST (97_projecoes_territoriais.py). Sem projeção que cubra as dimensões pedidas (combinação fora do plano), ou se o
   * arquivo falhar, segue o caminho por DIST. Os números são os mesmos nos dois caminhos (mesma redução e mesma junção). */
  const querP = !!(indice && dists && alvo && manterKey);
  const ixP = useIndiceProjecoes(querP);
  const [falhaP, setFalhaP] = useState("");
  const projs = useMemo(() => {
    if (!querP || !ixP.data || falhaP === key) return null;
    const out: Record<string, ProjecaoInfo> = {};
    for (const c of alvo.split(",")) {
      const p = escolherProjecao(ixP.data, indice?.versao, c, manterKey.split(","));
      if (!p) return null;
      out[c] = p;
    }
    return out;
  }, [querP, ixP.data, falhaP, key, alvo, manterKey, indice]);
  const aguardaP = querP && ixP.loading;
  const projKey = projs ? Object.values(projs).map((p) => p.arquivo).join(",") : "";
  const [st, set] = useState<{ key: string; data: Record<string, ConceitoData | null>; error?: string }>({ key: "", data: {} });
  const [prog, setProg] = useState<{ key: string; feitos: number }>({ key: "", feitos: 0 });
  useEffect(() => {
    if (!indice || !dists || !alvo || aguardaP) return;
    if (CACHE_TERR.has(key)) return;
    let alive = true;
    const dimsManter = manterKey ? manterKey.split(",") : null;
    if (projs && dimsManter) {
      Promise.all(alvo.split(",").map((c) => loadSemCache<ProjecaoArquivo>(`territorial/projecoes/${projs[c].arquivo}?v=${encodeURIComponent(indice.versao)}`)
        .then((p) => [c, mesclarTerritorial(partesDaProjecao(p, dists, dimsManter)) ?? cuboVazio(indice, c, dimsManter)] as const)))
        .then((pares) => {
          if (!alive) return;
          const data = Object.fromEntries(pares);
          guardarCache(key, data);
          set({ key, data });
        })
        .catch(() => alive && setFalhaP(key));
      return () => { alive = false; };
    }
    const por: Record<string, ConceitoTerritorialArquivo[]> = {};
    let feitos = 0;
    const ler = dimsManter ? loadSemCache : load;
    const um = ([c, d]: [string, number]) => ler<ConceitoTerritorialArquivo>(`territorial/${c}/${d}.json?v=${encodeURIComponent(indice.versao)}`).then((x) => {
      (por[c] ??= []).push(dimsManter ? reduzirTerritorial(x, dimsManter) : x);
      feitos++;
      if (alive && (feitos % 6 === 0 || feitos === pedidos.length)) setProg({ key, feitos });
    });
    emLotes(pedidos, LOTE_TERR, um, () => alive)
      .then(() => {
        if (!alive) return;
        // conceito sem arquivo nas DISTs do recorte: cubo vazio (ativo inexistente nelas), nunca "carregando" eterno
        const data = Object.fromEntries(alvo.split(",").map((c) => [c, mesclarTerritorial((por[c] ?? []).sort((a, b) => a.dist - b.dist)) ?? cuboVazio(indice, c, dimsManter)]));
        guardarCache(key, data);
        set({ key, data });
      })
      .catch((e: Error) => alive && set({ key, data: {}, error: e.message }));
    return () => { alive = false; };
  }, [key, aguardaP, projKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const projecao = projs ? Object.values(projs) : null;
  if (!indice || !dists || !alvo) return { loading: false, data: {} as Record<string, ConceitoData | null>, feitos: 0, total: 0, projecao: null };
  const cache = CACHE_TERR.get(key);
  if (cache) return { loading: false, data: cache, error: undefined, feitos: pedidos.length, total: pedidos.length, projecao };
  const pronto = st.key === key;
  return { loading: !pronto, data: pronto ? st.data : {}, error: pronto ? st.error : undefined, feitos: prog.key === key ? prog.feitos : 0, total: pedidos.length, projecao };
}

/** lotes paralelos pequenos: não abre 99 conexões de uma vez e libera a thread entre lotes */
const LOTE_TERR = 8;
async function emLotes<T>(xs: T[], n: number, f: (x: T) => Promise<void>, vivo: () => boolean) {
  for (let i = 0; i < xs.length && vivo(); i += n) await Promise.all(xs.slice(i, i + n).map(f));
}
/** cache de sessão dos cubos já mesclados/reduzidos (trocar de análise e voltar não baixa de novo); poucas entradas para limitar memória */
const CACHE_TERR = new Map<string, Record<string, ConceitoData | null>>();
function guardarCache(k: string, v: Record<string, ConceitoData | null>) {
  CACHE_TERR.delete(k); CACHE_TERR.set(k, v);
  while (CACHE_TERR.size > 4) CACHE_TERR.delete(CACHE_TERR.keys().next().value!);
}

function cuboVazio(indice: IndiceTerritorial, c: string, manter?: string[] | null): ConceitoData | null {
  const todas = indice.conceitos[c]?.dims;
  if (!todas) return null;
  const dims = manter ? todas.filter((d) => manter.includes(d)) : todas;
  return { id: c, medidas: ["quantidade", "extensao_km", "potencia_kva"], valores: Object.fromEntries(dims.map((d) => [d, []])), rotulos: {}, cubos: { territorial: { dims, entidades: [], rows: [] } } };
}

/** NUC-38: índice nacional de busca de subestações, alimentadores e conjuntos (territorial/busca/<nivel>.json): uma linha por
 *  objeto real [dist, chave, nome, sub], identidade (DIST, chave). Carregado só quando um seletor é aberto ou já há seleção. */
export interface BuscaInfra { versao: string; nivel: "sub" | "ctmt" | "conj"; cols: string[]; rows: Array<[number, string, string, string]> }
export function useBuscaInfra(ativar: boolean) {
  const sub = useAsset<BuscaInfra>(ativar ? "territorial/busca/sub.json" : null);
  const ctmt = useAsset<BuscaInfra>(ativar ? "territorial/busca/ctmt.json" : null);
  const conj = useAsset<BuscaInfra>(ativar ? "territorial/busca/conj.json" : null);
  return { data: { sub: sub.data, ctmt: ctmt.data, conj: conj.data }, loading: sub.loading || ctmt.loading || conj.loading, error: sub.error ?? ctmt.error ?? conj.error };
}

/** NUC-38: inventário nacional de um tipo de objeto (inventario/nacional/<tipo>.json): a tabela de todas as DISTs com a coluna dist. */
export interface InventarioNacional { versao: string; tipo: string; cols: string[]; dists: number[]; rows: Array<Array<string | number | null>> }
export const useInventarioNacional = (tipo: string | null) => useAsset<InventarioNacional>(tipo ? `inventario/nacional/${tipo}.json` : null);

/* NUC-36: os arquivos por DIST levam a versão do manifesto (indice.versao) na URL; um pacote territorial novo invalida o cache antigo. */
/** Relações observadas (SUB × CTMT × CONJ × MUN) das DISTs pedidas, para opções coerentes entre filtros. */
export function useRelacoes(indice: IndiceTerritorial | undefined, dists: number[]) {
  const key = indice ? [...new Set(dists)].sort((a, b) => a - b).join(",") : "";
  const [st, set] = useState<{ key: string; data: RelacoesDist[] }>({ key: "", data: [] });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    Promise.all(key.split(",").map((d) => load<RelacoesDist>(`territorial/relacoes/${d}.json?v=${encodeURIComponent(indice!.versao)}`).catch(() => null)))
      .then((xs) => alive && set({ key, data: xs.filter((x): x is RelacoesDist => !!x) }));
    return () => { alive = false; };
  }, [key]);
  return { pronto: !key || st.key === key, data: st.key === key ? st.data : [] };
}

export type { Municipio } from "./filtros-universais";

/** Catálogo de municípios com presença por DIST (cubo municipal de unidades consumidoras, o mais abrangente do pacote).
 *  NUC-47: lido da lista MATERIALIZADA territorial/municipios.json (web/scripts/gera-municipios.mjs, mesma função
 *  listaMunicipios() e mesma ordem; ~0,3 MB em vez de baixar o cubo de consumidores de 1,7 MB e ordenar 5.570 nomes no navegador).
 *  Carregado só quando o seletor é usado ou já há município na URL. */
export function useMunicipios(ativar: boolean) {
  const c = useAsset<ListaMunicipiosArquivo>(ativar ? "territorial/municipios.json" : null);
  const lista = useMemo<Municipio[] | null>(() => (c.data ? c.data.rows.map(([code, label, uf, dists]) => ({ code, label, uf, dists })) : null), [c.data]);
  const porCodigo = useMemo(() => new Map((lista ?? []).map((m) => [m.code, m])), [lista]);
  return { lista, porCodigo, carregando: c.loading, erro: c.error };
}

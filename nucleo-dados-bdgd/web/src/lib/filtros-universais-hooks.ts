"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { load, useAsset, useConceito } from "./data-context";
import {
  escreverUniversal, lerUniversal, LIMPAR_UNIVERSAL, mesclarTerritorial, universalAtivo, type ConceitoTerritorialArquivo, type FiltroUniversal, type IndiceTerritorial, type RelacoesDist,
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

/** Cubos territoriais dos conceitos pedidos, só nas DISTs do recorte, mesclados por conceito (um ConceitoData com o cubo "territorial"). */
export function useTerritorial(indice: IndiceTerritorial | undefined, conceitos: string[], dists: Set<number> | null) {
  const alvo = [...new Set(conceitos)].sort().join(",");
  const distKey = dists ? [...dists].sort((a, b) => a - b).join(",") : "";
  const pedidos = useMemo(() => {
    if (!indice || !dists || !alvo) return [] as Array<[string, number]>;
    const out: Array<[string, number]> = [];
    for (const c of alvo.split(",")) for (const d of indice.conceitos[c]?.dists ?? []) if (dists.has(d)) out.push([c, d]);
    return out;
  }, [indice, alvo, distKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = `${alvo}|${pedidos.map(([c, d]) => `${c}/${d}`).join(",")}`;
  const [st, set] = useState<{ key: string; data: Record<string, ConceitoData | null>; error?: string }>({ key: "", data: {} });
  useEffect(() => {
    if (!indice || !dists || !alvo) return;
    let alive = true;
    Promise.all(pedidos.map(([c, d]) => load<ConceitoTerritorialArquivo>(`territorial/${c}/${d}.json?v=${encodeURIComponent(indice.versao)}`).then((x) => [c, x] as const)))
      .then((pares) => {
        if (!alive) return;
        const por: Record<string, ConceitoTerritorialArquivo[]> = {};
        for (const [c, x] of pares) (por[c] ??= []).push(x);
        // conceito sem arquivo nas DISTs do recorte: cubo vazio (ativo inexistente nelas), nunca "carregando" eterno
        set({ key, data: Object.fromEntries(alvo.split(",").map((c) => [c, mesclarTerritorial(por[c] ?? []) ?? cuboVazio(indice, c)])) });
      })
      .catch((e: Error) => alive && set({ key, data: {}, error: e.message }));
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!indice || !dists || !alvo) return { loading: false, data: {} as Record<string, ConceitoData | null> };
  const pronto = st.key === key;
  return { loading: !pronto, data: pronto ? st.data : {}, error: pronto ? st.error : undefined };
}

function cuboVazio(indice: IndiceTerritorial, c: string): ConceitoData | null {
  const dims = indice.conceitos[c]?.dims;
  if (!dims) return null;
  return { id: c, medidas: ["quantidade", "extensao_km", "potencia_kva"], valores: Object.fromEntries(dims.map((d) => [d, []])), rotulos: {}, cubos: { territorial: { dims, entidades: [], rows: [] } } };
}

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

export interface Municipio { code: string; label: string; uf: string; dists: number[] }

/** Catálogo de municípios com presença por DIST, lido do cubo municipal de unidades consumidoras (o mais abrangente do pacote).
 *  Carregado só quando o seletor é usado ou já há município na URL. */
export function useMunicipios(ativar: boolean) {
  const c = useConceito(ativar ? "consumidores" : null);
  const lista = useMemo<Municipio[] | null>(() => {
    const cd = c.data;
    if (!cd?.cubos.municipio) return null;
    const pm = cd.cubos.municipio.dims.indexOf("municipio") + 1;
    const pres = new Map<number, Set<number>>();
    for (const r of cd.cubos.municipio.rows) { const i = r[pm] as number; if (!pres.has(i)) pres.set(i, new Set()); pres.get(i)!.add(r[0] as number); }
    return (cd.valores.municipio ?? []).map((code, i) => {
      const label = cd.rotulos.municipio?.[code] ?? code;
      const uf = /\(([A-Z]{2})\)\s*$/.exec(label)?.[1] ?? "—";
      return { code, label, uf, dists: [...(pres.get(i) ?? [])].sort((a, b) => a - b) };
    }).sort((a, b) => a.uf.localeCompare(b.uf) || a.label.localeCompare(b.label, "pt-BR"));
  }, [c.data]);
  const porCodigo = useMemo(() => new Map((lista ?? []).map((m) => [m.code, m])), [lista]);
  return { lista, porCodigo, carregando: c.loading, erro: c.error, cd: c.data };
}

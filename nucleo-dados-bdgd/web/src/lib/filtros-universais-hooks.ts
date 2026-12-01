"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { load, useConceito } from "./data-context";
import { escreverUniversal, lerUniversal, LIMPAR_UNIVERSAL, universalAtivo, type FiltroUniversal } from "./filtros-universais";
import type { InventarioData } from "./types";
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

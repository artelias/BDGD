import type { FacetData, FacetSpec, Metric, Status } from "./types";

/** Semântica normativa (MODELO-FATOS-FACETAS-2025):
 *  - filtro DDA usa UM cubo cujo conjunto de dimensões é exatamente o conjunto filtrado;
 *  - sem cubo compatível -> "combinacao_nao_suportada" (nunca multiplicar marginais);
 *  - valores bloqueados/nulos ficam N/D, sem zero implícito;
 *  - somar categorias do mesmo cubo só com permite_rollup = sim. */

export type FacetFilter = Record<string, string>;

export interface FacetResult {
  status: "ok" | "combinacao_nao_suportada" | "metrica_indisponivel" | "sem_dados";
  v: number | null;
  n: number;
  nd: number;
  alerta: number;
  facet?: FacetSpec;
  motivos: string[];
}

export interface Category {
  code: string;
  label: string;
  v: number | null;
  n: number;
  nd: number;
  alerta: number;
}

export interface Distribution {
  status: FacetResult["status"];
  facet?: FacetSpec;
  categories: Category[];
  /** soma das categorias só é um total quando a partição é disjunta e completa */
  additive: boolean;
  /** DISTs do escopo presentes no cubo (cobertura do recorte) */
  covered: number;
}

export const SEM_CODIGO = "SEM_CODIGO";

export function findFacet(data: FacetData, attrs: string[]): FacetSpec | undefined {
  const want = [...attrs].sort().join("+");
  return data.facets.find((f) => [...f.dims].sort().join("+") === want);
}

/** Atributos que podem ser combinados com `attr` (existe cubo conjunto com as duas dimensões). */
export function combinableWith(data: FacetData, attr: string): string[] {
  return data.facets.filter((f) => f.dims.length === 2 && f.dims.includes(attr)).map((f) => f.dims.find((d) => d !== attr)!).sort();
}

export function singleAttributes(data: FacetData): string[] {
  return data.facets.filter((f) => f.dims.length === 1).map((f) => f.dims[0]).sort();
}

export function describe(data: FacetData, attr: string, code: string): string {
  if (code === SEM_CODIGO) return "Sem código informado";
  const d = data.descricoes[attr]?.[code];
  return d ? d : `Código ${code} (sem descrição no DDA)`;
}

function rowMatches(codes: string[], dims: string[], filter: FacetFilter) {
  return dims.every((dim, i) => filter[dim] === undefined || filter[dim] === codes[i]);
}

/** Valor de um recorte DDA, somado sobre os DISTs do escopo. */
export function facetValue(data: FacetData, filter: FacetFilter, metric: Metric, dists: Set<number>): FacetResult {
  const attrs = Object.keys(filter);
  const facet = findFacet(data, attrs);
  if (!facet) return { status: "combinacao_nao_suportada", v: null, n: 0, nd: 0, alerta: 0, motivos: [] };
  if (!facet.metricas[metric]) return { status: "metrica_indisponivel", v: null, n: 0, nd: 0, alerta: 0, facet, motivos: [] };
  const rows = data.rows[facet.id] ?? [];
  let v = 0;
  const motivos = new Set<string>();
  const ok = new Set<number>(), blocked = new Set<number>(), warned = new Set<number>();
  for (const [dist, codes, vals, sts] of rows) {
    if (!dists.has(dist) || !rowMatches(codes, facet.dims, filter)) continue;
    const st: Status | undefined = sts[metric];
    const val = vals[metric];
    const m = data.motivos[`${dist}|${metric}`];
    if (st === "b" || val === null || val === undefined) { blocked.add(dist); if (m) motivos.add(m); continue; }
    v += val; ok.add(dist);
    if (st === "l") { warned.add(dist); if (m) motivos.add(m); }
  }
  // um DIST com parte das células bloqueadas não entra como valor completo
  for (const d of blocked) ok.delete(d);
  if (!ok.size && !blocked.size) return { status: "sem_dados", v: null, n: 0, nd: 0, alerta: 0, facet, motivos: [] };
  if (blocked.size) {
    // recalcula sem os DISTs bloqueados para não misturar parcial com completo
    v = 0;
    for (const [dist, codes, vals] of rows) if (ok.has(dist) && rowMatches(codes, facet.dims, filter)) v += vals[metric] ?? 0;
  }
  return { status: "ok", v: ok.size ? v : null, n: ok.size, nd: blocked.size, alerta: warned.size, facet, motivos: [...motivos] };
}

/** Distribuição de `attr`, opcionalmente condicionada a outro atributo via cubo conjunto. */
export function distribution(data: FacetData, attr: string, metric: Metric, dists: Set<number>, given?: FacetFilter): Distribution {
  const attrs = [attr, ...Object.keys(given ?? {})];
  const facet = findFacet(data, attrs);
  if (!facet) return { status: "combinacao_nao_suportada", categories: [], additive: false, covered: 0 };
  const spec = facet.metricas[metric];
  if (!spec) return { status: "metrica_indisponivel", facet, categories: [], additive: false, covered: 0 };
  const present = new Set<number>();
  const i = facet.dims.indexOf(attr);
  const acc = new Map<string, Category>();
  for (const [dist, codes, vals, sts] of data.rows[facet.id] ?? []) {
    if (!dists.has(dist)) continue;
    present.add(dist);
    if (!rowMatches(codes, facet.dims, given ?? {})) continue;
    const code = codes[i];
    const c = acc.get(code) ?? { code, label: describe(data, attr, code), v: null, n: 0, nd: 0, alerta: 0 };
    const st = sts[metric]; const val = vals[metric];
    if (st === "b" || val === null || val === undefined) c.nd++;
    else { c.v = (c.v ?? 0) + val; c.n++; if (st === "l") c.alerta++; }
    acc.set(code, c);
  }
  const categories = [...acc.values()].sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
  // códigos distintos com a mesma descrição no DDA recebem o código para desambiguar
  const seen = new Map<string, number>();
  for (const c of categories) seen.set(c.label, (seen.get(c.label) ?? 0) + 1);
  for (const c of categories) if ((seen.get(c.label) ?? 0) > 1) c.label = `${c.label} · ${c.code}`;
  return { status: categories.length ? "ok" : "sem_dados", facet, categories, additive: spec.rollup && spec.disjunta, covered: present.size };
}

/** Códigos existentes de `attr` (para facetas em cascata), restritos ao escopo e a um filtro já aplicado. */
export function availableCodes(data: FacetData, attr: string, dists: Set<number>, given?: FacetFilter): string[] {
  const facet = findFacet(data, [attr, ...Object.keys(given ?? {})]);
  if (!facet) return [];
  const i = facet.dims.indexOf(attr);
  const out = new Set<string>();
  for (const [dist, codes] of data.rows[facet.id] ?? []) if (dists.has(dist) && rowMatches(codes, facet.dims, given ?? {})) out.add(codes[i]);
  return [...out];
}

/* ---------- recorte universal (NUC-26): filtros com vários códigos por dimensão ---------- */

export type FacetFilterMulti = Record<string, string[]>;
export type StatusMulti = Distribution["status"] | "metrica_nao_aditiva";

const ativos = (f: FacetFilterMulti) => Object.entries(f).filter(([, v]) => v.length);
function casaMulti(codes: string[], dims: string[], f: FacetFilterMulti) {
  return dims.every((dim, i) => !f[dim]?.length || f[dim].includes(codes[i]));
}
/** Somar linhas de códigos diferentes de uma mesma dimensão (ex.: dois municípios) só é válido em medidas aditivas
 *  (rollup e partição disjunta). Contagens distintas (ex.: COD_ID distinto de UC) não somam entre categorias. */
function exigeAditiva(f: FacetFilterMulti, exceto?: string) {
  return ativos(f).some(([d, v]) => d !== exceto && v.length > 1);
}

/** Distribuição de `attr` dentro de um recorte com vários códigos por dimensão, num único cubo com TODAS as dimensões. */
export type DistributionMulti = Omit<Distribution, "status"> & { status: StatusMulti };
export function distributionMulti(data: FacetData, attr: string, metric: Metric, dists: Set<number>, filtro: FacetFilterMulti): DistributionMulti {
  const dims = [...new Set([attr, ...ativos(filtro).map(([d]) => d)])];
  const facet = findFacet(data, dims);
  if (!facet) return { status: "combinacao_nao_suportada", categories: [], additive: false, covered: 0 };
  const spec = facet.metricas[metric];
  if (!spec) return { status: "metrica_indisponivel", facet, categories: [], additive: false, covered: 0 };
  if (exigeAditiva(filtro, attr) && !(spec.rollup && spec.disjunta)) return { status: "metrica_nao_aditiva", facet, categories: [], additive: false, covered: 0 };
  const i = facet.dims.indexOf(attr);
  const present = new Set<number>();
  const acc = new Map<string, { c: Category; ok: Set<number>; nd: Set<number>; al: Set<number> }>();
  for (const [dist, codes, vals, sts] of data.rows[facet.id] ?? []) {
    if (!dists.has(dist)) continue;
    present.add(dist);
    if (!casaMulti(codes, facet.dims, filtro)) continue;
    const code = codes[i];
    let e = acc.get(code);
    if (!e) { e = { c: { code, label: describe(data, attr, code), v: null, n: 0, nd: 0, alerta: 0 }, ok: new Set(), nd: new Set(), al: new Set() }; acc.set(code, e); }
    const st = sts[metric]; const val = vals[metric];
    if (st === "b" || val === null || val === undefined) e.nd.add(dist);
    else { e.c.v = (e.c.v ?? 0) + val; e.ok.add(dist); if (st === "l") e.al.add(dist); }
  }
  const categories = [...acc.values()].map(({ c, ok, nd, al }) => {
    // DIST com parte das linhas bloqueadas sai da soma da categoria (nunca parcial)
    if (nd.size) {
      let v = 0;
      for (const [dist, codes, vals] of data.rows[facet.id] ?? []) if (dists.has(dist) && ok.has(dist) && !nd.has(dist) && casaMulti(codes, facet.dims, filtro) && codes[i] === c.code) v += vals[metric] ?? 0;
      c.v = [...ok].some((d) => !nd.has(d)) ? v : null;
    }
    return { ...c, n: [...ok].filter((d) => !nd.has(d)).length, nd: nd.size, alerta: al.size };
  }).sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
  const seen = new Map<string, number>();
  for (const c of categories) seen.set(c.label, (seen.get(c.label) ?? 0) + 1);
  for (const c of categories) if ((seen.get(c.label) ?? 0) > 1) c.label = `${c.label} · ${c.code}`;
  return { status: categories.length ? "ok" : "sem_dados", facet, categories, additive: spec.rollup && spec.disjunta, covered: present.size };
}

/** Valor de um recorte com vários códigos por dimensão, somado sobre os DISTs do escopo (mesmas regras de facetValue). */
export function facetValueMulti(data: FacetData, filtro: FacetFilterMulti, metric: Metric, dists: Set<number>): FacetResult | { status: "metrica_nao_aditiva"; v: null; n: 0; nd: 0; alerta: 0; motivos: string[] } {
  const dims = ativos(filtro).map(([d]) => d);
  const facet = findFacet(data, dims);
  if (!facet) return { status: "combinacao_nao_suportada", v: null, n: 0, nd: 0, alerta: 0, motivos: [] };
  const spec = facet.metricas[metric];
  if (!spec) return { status: "metrica_indisponivel", v: null, n: 0, nd: 0, alerta: 0, facet, motivos: [] };
  if (exigeAditiva(filtro) && !(spec.rollup && spec.disjunta)) return { status: "metrica_nao_aditiva", v: null, n: 0, nd: 0, alerta: 0, motivos: [] };
  const rows = (data.rows[facet.id] ?? []).filter(([dist, codes]) => dists.has(dist) && casaMulti(codes, facet.dims, filtro));
  const ok = new Set<number>(), blocked = new Set<number>(), warned = new Set<number>(), motivos = new Set<string>();
  for (const [dist, , vals, sts] of rows) {
    const st = sts[metric]; const val = vals[metric]; const m = data.motivos[`${dist}|${metric}`];
    if (st === "b" || val === null || val === undefined) { blocked.add(dist); if (m) motivos.add(m); continue; }
    ok.add(dist); if (st === "l") { warned.add(dist); if (m) motivos.add(m); }
  }
  for (const d of blocked) ok.delete(d);
  if (!ok.size && !blocked.size) return { status: "sem_dados", v: null, n: 0, nd: 0, alerta: 0, facet, motivos: [] };
  let v = 0;
  for (const [dist, , vals] of rows) if (ok.has(dist)) v += vals[metric] ?? 0;
  return { status: "ok", v: ok.size ? v : null, n: ok.size, nd: blocked.size, alerta: warned.size, facet, motivos: [...motivos] };
}

/** Recorte universal traduzido para os atributos DDA das facetas (ARE_LOC, MUN). Infraestrutura não existe nas facetas. */
export const ATRIBUTO_UNIVERSAL: Record<"area" | "municipio", string> = { area: "ARE_LOC", municipio: "MUN" };

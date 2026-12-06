import { agregarPorDist, dimsDoRecorte, escolherCubo, foraDoCubo, juntar, type Recorte } from "./cubo";
import type { AtivoCfg, ConceitoData, ConceitosCatalogo, Filtro, InventarioData, MedidaConceito, Status, TotalAtivoRow } from "./types";

/* Filtros universais (NUC-25 / NUC-26): o recorte territorial e elétrico é aplicado ANTES dos filtros de cada ativo.
 *
 * Contrato semântico (o mesmo para Matriz Nacional e Explorar):
 *  1. Composição por interseção: universal ∩ recorte-base do ativo ∩ filtro individual. Nunca se estima um cruzamento
 *     multiplicando proporções de filtros independentes.
 *  2. Um valor só existe quando UMA fonte publicada contém todas as dimensões pedidas:
 *     - localização (ARE_LOC) e município (MUN): cubos exatos do conceito (`area`, `municipio`);
 *     - subestação, alimentador e conjunto: inventário por distribuidora (campos SUB, CTMT e CONJ do próprio ativo),
 *       que publica somente o TOTAL do ativo por elemento, sem características e sem cruzamento entre níveis.
 *     Sem fonte exata, a célula fica indisponível com o motivo; nunca vira zero e nunca mostra o número sem o recorte.
 *  3. Nenhuma relação é inferida: o vínculo de cadastro CTMT.SUB não é usado para cruzar subestação × alimentador,
 *     porque diverge da atribuição dos ativos (evidência em docs/NUC-25-26-27/AUDITORIA-FONTES.md).
 *  4. Guardas de cobertura: o cubo com a dimensão universal precisa reproduzir o cubo principal na população do ativo,
 *     e o inventário precisa somar exatamente o total oficial da distribuidora; caso contrário, a DIST fica N/D. */

export type NivelInfra = "sub" | "ctmt" | "conj";
export const NIVEIS: NivelInfra[] = ["sub", "ctmt", "conj"];
export type DimUniversal = "area" | "municipio" | NivelInfra;
export interface FiltroUniversal { area: string[]; municipio: string[]; sub: string[]; ctmt: string[]; conj: string[] }
export const UNIVERSAL_VAZIO: FiltroUniversal = { area: [], municipio: [], sub: [], ctmt: [], conj: [] };

export const PARAMS_UNIVERSAIS: Record<DimUniversal, string> = { area: "u_area", municipio: "u_mun", sub: "u_sub", ctmt: "u_ctmt", conj: "u_conj" };
export const ROTULO_UNIVERSAL: Record<DimUniversal, string> = { area: "Localização", municipio: "Município", sub: "Subestação", ctmt: "Alimentador", conj: "Conjunto" };
export const ROTULO_NIVEL_PLURAL: Record<NivelInfra, string> = { sub: "subestações", ctmt: "alimentadores", conj: "conjuntos" };
/** campo do ativo na BDGD que define o vínculo de cada nível */
export const CAMPO_NIVEL: Record<NivelInfra, string> = { sub: "SUB", ctmt: "CTMT", conj: "CONJ" };
/** ARE_LOC (DDA TARE): só os dois valores territoriais; NA e sem vínculo ficam fora de ambos */
export const AREAS = [{ code: "UB", label: "Urbana" }, { code: "NU", label: "Não urbana" }] as const;
/** baldes técnicos do inventário: registros sem código, sem o campo ou com código sem cadastro. Contam na reconciliação, nunca são opção. */
export const CHAVES_TECNICAS = new Set(["SEM_CODIGO", "NA", "SEM_VINCULO", "AMBIGUO"]);
/** NUC-38: NÃO é mais limite funcional. Até este número de DISTs o cubo territorial é carregado completo (todas as características
 *  disponíveis); acima dele, é carregado de forma progressiva e reduzido às dimensões em uso (Brasil e grupos grandes). */
export const LIMIAR_CUBO_COMPLETO = 12;
/** relações SUB × CTMT × CONJ × MUN carregadas só para as DISTs envolvidas na seleção (opções coerentes), até este número */
export const MAX_DISTS_RELACOES = 40;

const CODIGO = /^[0-9A-Za-z_.-]{1,40}$/;
const lista = (s: string | null | undefined) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);

/* ---------------------------------------------------------------- URL */

export function lerUniversal(get: (k: string) => string | null): FiltroUniversal {
  const infra = (k: NivelInfra) => [...new Set(lista(get(PARAMS_UNIVERSAIS[k])).filter((x) => /^[1-9]\d*:[^,:|;~!\s]{1,40}$/.test(x)))];
  return {
    area: [...new Set(lista(get(PARAMS_UNIVERSAIS.area)).filter((x) => AREAS.some((a) => a.code === x)))],
    municipio: [...new Set(lista(get(PARAMS_UNIVERSAIS.municipio)).filter((x) => CODIGO.test(x)))],
    sub: infra("sub"), ctmt: infra("ctmt"), conj: infra("conj"),
  };
}

export function escreverUniversal(u: Partial<FiltroUniversal>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const k of Object.keys(PARAMS_UNIVERSAIS) as DimUniversal[]) if (u[k] !== undefined) out[PARAMS_UNIVERSAIS[k]] = u[k]!.length ? u[k]!.join(",") : null;
  return out;
}
export const LIMPAR_UNIVERSAL: Record<string, null> = Object.fromEntries(Object.values(PARAMS_UNIVERSAIS).map((p) => [p, null]));

/** NUC-38: código que pode ir ao recorte universal (estado u_area/u_mun). Categorias técnicas das características (não informado,
 *  sem vínculo, não se aplica, ambíguo) continuam filtros da característica do ativo, nunca do recorte universal. */
export function codigoUniversalValido(dim: "area" | "municipio", code: string): boolean {
  return dim === "area" ? AREAS.some((a) => a.code === code) : /^\d{7}$/.test(code);
}

export const universalAtivo = (u: FiltroUniversal) => (Object.keys(PARAMS_UNIVERSAIS) as DimUniversal[]).some((k) => u[k].length > 0);
export const niveisAtivos = (u: FiltroUniversal) => NIVEIS.filter((n) => u[n].length > 0);

export const chaveInfra = (dist: number, chave: string) => `${dist}:${chave}`;
export function lerChaveInfra(s: string): { dist: number; chave: string } | null {
  const i = s.indexOf(":");
  if (i <= 0) return null;
  const dist = Number(s.slice(0, i));
  return Number.isInteger(dist) && dist > 0 ? { dist, chave: s.slice(i + 1) } : null;
}
/** seleção de um nível agrupada por DIST */
export function selecaoPorDist(codigos: string[]): Map<number, Set<string>> {
  const m = new Map<number, Set<string>>();
  for (const c of codigos) { const k = lerChaveInfra(c); if (!k) continue; if (!m.has(k.dist)) m.set(k.dist, new Set()); m.get(k.dist)!.add(k.chave); }
  return m;
}
/** DISTs donas dos elementos de infraestrutura selecionados (interseção entre níveis) ou null se não houver filtro de infraestrutura */
export function distsDaInfra(u: FiltroUniversal): Set<number> | null {
  const conjuntos = niveisAtivos(u).map((n) => new Set<number>(selecaoPorDist(u[n]).keys()));
  if (!conjuntos.length) return null;
  return conjuntos.reduce((acc, s) => new Set([...acc].filter((d) => s.has(d))));
}
/** remove elementos de infraestrutura de DISTs fora do escopo (evita opções incoerentes ao trocar de distribuidora) */
export function podarInfra(u: FiltroUniversal, escopo: Set<number>): Partial<FiltroUniversal> | null {
  const out: Partial<FiltroUniversal> = {};
  let mudou = false;
  for (const n of NIVEIS) {
    const k = u[n].filter((c) => { const x = lerChaveInfra(c); return !!x && escopo.has(x.dist); });
    if (k.length !== u[n].length) { out[n] = k; mudou = true; }
  }
  return mudou ? out : null;
}

/* ---------------------------------------------------------------- equivalências verificadas */

/** Coluna do inventário que reproduz o total oficial do ativo, por nível. Mesma regra de contagem do ETL
 *  (etl/bdgd2025/77_conceitos.py, função inventarios) e reconciliação exata versionada nos testes de dados.
 *  Ausência = o ativo/medida não é publicado por aquele nível. Ficam DE FORA, por regra diferente da do ativo:
 *  conj.alimentadores e conj.subestacoes (contagem distinta a partir das UCs) e todo o nível de circuito AT. */
export const INVENTARIO_POR_NIVEL: Record<NivelInfra, Record<string, Partial<Record<MedidaConceito, string>>>> = {
  sub: {
    consumidores: { quantidade: "consumidores" }, geradores: { quantidade: "geradores" }, iluminacao: { quantidade: "iluminacao" },
    rede_mt: { extensao_km: "rede_mt_km" }, rede_bt: { extensao_km: "rede_bt_km" },
    trafo_dist: { quantidade: "trafo_dist", potencia_kva: "trafo_dist_kva" }, trafo_forca: { quantidade: "trafo_forca" },
    chaves: { quantidade: "chaves" }, religadores: { quantidade: "religadores" }, disjuntores: { quantidade: "disjuntores" },
    reguladores: { quantidade: "reguladores" }, bancos_capacitores: { quantidade: "bancos_capacitores" },
    alimentadores: { quantidade: "alimentadores" }, barramentos: { quantidade: "barramentos" },
  },
  ctmt: {
    consumidores: { quantidade: "consumidores" }, geradores: { quantidade: "geradores" }, iluminacao: { quantidade: "iluminacao" },
    rede_mt: { extensao_km: "rede_mt_km" }, rede_bt: { extensao_km: "rede_bt_km" }, ramais: { extensao_km: "ramais_km" },
    trafo_dist: { quantidade: "trafo_dist", potencia_kva: "trafo_dist_kva" },
    chaves: { quantidade: "chaves" }, religadores: { quantidade: "religadores" }, disjuntores: { quantidade: "disjuntores" },
    reguladores: { quantidade: "reguladores" }, bancos_capacitores: { quantidade: "bancos_capacitores" },
  },
  conj: {
    consumidores: { quantidade: "consumidores" }, geradores: { quantidade: "geradores" }, iluminacao: { quantidade: "iluminacao" },
    rede_mt: { extensao_km: "rede_mt_km" }, rede_bt: { extensao_km: "rede_bt_km" }, ramais: { extensao_km: "ramais_km" }, rede_at: { extensao_km: "rede_at_km" },
    trafo_dist: { quantidade: "trafo_dist", potencia_kva: "trafo_dist_kva" }, trafo_forca: { quantidade: "trafo_forca" },
    chaves: { quantidade: "chaves" }, religadores: { quantidade: "religadores" }, disjuntores: { quantidade: "disjuntores" },
    reguladores: { quantidade: "reguladores" }, bancos_capacitores: { quantidade: "bancos_capacitores" },
  },
};

const normFiltro = (f: Filtro | undefined) => Object.entries(f ?? {}).filter(([, v]) => v.length).map(([k, v]) => `${k}=${[...v].sort().join("|")}`).sort().join(";");
/** Ativo do catálogo cuja população é EXATAMENTE o recorte (mesmo conceito, mesmos filtros, sem exclusões). */
export function ativoEquivalente(cat: ConceitosCatalogo, conceito: string, r: Recorte): AtivoCfg | undefined {
  if (Object.values(r.excluir ?? {}).some((v) => v.length)) return undefined;
  const alvo = normFiltro(r.filtro);
  return cat.ativos.find((a) => a.conceito === conceito && normFiltro(a.filtro) === alvo);
}

/* ---------------------------------------------------------------- plano (decisão estática) e resolução */

export type StatusCelula = Status | "x";
export interface Celula { v: number | null; st: StatusCelula; motivo: string }

/* ---------------------------------------------------------------- cubo territorial (base local, NUC-25/26) */

/** Índice dos cubos territoriais publicados (territorial/indice.json, gerado por etl/bdgd2025/90_territorial_web.py).
 *  Cada conceito tem, por DIST, um cubo exato ativo × SUB × CTMT × CONJ × MUN × ARE_LOC × características essenciais,
 *  com o vínculo de cada REGISTRO (campo próprio ou instalação vinculada), sem inferência por cadastro. */
export interface IndiceTerritorial {
  versao: string; data_base: string; fonte: string; bytes: number;
  conceitos: Record<string, { dims: string[]; dists: number[] }>;
  /** município (IBGE) -> DISTs com algum registro atribuído a ele, em qualquer conceito */
  municipios: Record<string, number[]>;
  rotulos_municipio: Record<string, string>;
}
/** arquivo por conceito e DIST: linhas sem a coluna DIST (constante) */
export type ConceitoTerritorialArquivo = ConceitoData & { dist: number };

export const CUBO_TERRITORIAL = "territorial";
/** campo BDGD de cada dimensão universal (para os motivos) */
export const CAMPO_UNIVERSAL: Record<DimUniversal, string> = { area: "ARE_LOC", municipio: "MUN", sub: "SUB", ctmt: "CTMT", conj: "CONJ" };
const DIMS_UNIVERSAIS: DimUniversal[] = ["area", "municipio", "sub", "ctmt", "conj"];
export const dimsUniversaisAtivas = (u: FiltroUniversal) => DIMS_UNIVERSAIS.filter((k) => u[k].length > 0);

/** Código técnico (sem código, sem o campo, sem cadastro, ambíguo), inclusive na forma "<dist>:<chave>" da infraestrutura. */
export function ehTecnico(code: string): boolean {
  const i = code.indexOf(":");
  return CHAVES_TECNICAS.has(i > 0 && /^\d+$/.test(code.slice(0, i)) ? code.slice(i + 1) : code);
}

/** Junta os arquivos por DIST de um conceito num único ConceitoData com o cubo "territorial" (reindexa os valores e recoloca a DIST). */
export function mesclarTerritorial(partes: ConceitoTerritorialArquivo[]): ConceitoData | null {
  if (!partes.length) return null;
  const dims = partes[0].cubos[CUBO_TERRITORIAL].dims;
  const valores: Record<string, string[]> = Object.fromEntries(dims.map((d) => [d, [] as string[]]));
  const pos: Record<string, Map<string, number>> = Object.fromEntries(dims.map((d) => [d, new Map<string, number>()]));
  const rotulos: Record<string, Record<string, string>> = Object.fromEntries(dims.map((d) => [d, {} as Record<string, string>]));
  const rows: Array<Array<number | null>> = [];
  const entidades = new Set<string>();
  const lacunas: NonNullable<ConceitoData["cobertura_incompleta"]> = [];
  for (const p of partes) {
    const c = p.cubos[CUBO_TERRITORIAL];
    if (c.dims.join("|") !== dims.join("|")) throw new Error(`cubo territorial de ${p.id} com dimensões divergentes na DIST ${p.dist}`);
    const mapa = dims.map((d) => (p.valores[d] ?? []).map((code) => {
      let i = pos[d].get(code);
      if (i === undefined) { i = valores[d].length; valores[d].push(code); pos[d].set(code, i); rotulos[d][code] = p.rotulos[d]?.[code] ?? code; }
      return i;
    }));
    // NUC-47: laço direto (antes: spread + slice + map por linha, ~4 alocações por linha em centenas de milhares de linhas)
    const nd = dims.length;
    for (const r of c.rows) {
      const o: Array<number | null> = new Array(r.length + 1);
      o[0] = p.dist;
      for (let j = 0; j < nd; j++) o[j + 1] = mapa[j][r[j] as number];
      for (let j = nd; j < r.length; j++) o[j + 1] = r[j];
      rows.push(o);
    }
    c.entidades.forEach((e) => entidades.add(e));
    lacunas.push(...(p.cobertura_incompleta ?? []));
  }
  return {
    id: partes[0].id, medidas: partes[0].medidas, valores, rotulos, a1PorTuc: partes[0].a1PorTuc,
    cubos: { [CUBO_TERRITORIAL]: { dims, entidades: [...entidades].sort(), rows } },
    ...(lacunas.length ? { cobertura_incompleta: lacunas } : {}),
  };
}

/** NUC-38: reduz o arquivo territorial de uma DIST às dimensões `manter` (na ordem do arquivo), somando as medidas por grupo com a
 *  MESMA regra do motor de cubos (lib/cubo.ts): nulo em qualquer linha do grupo -> nulo (N/D, nunca soma parcial); -1 (medida não se
 *  aplica à entidade) não soma nem gera N/D, e um grupo só com -1 continua -1. Qualquer filtro ou agrupamento sobre as dimensões
 *  mantidas dá exatamente o mesmo resultado que no arquivo completo. */
export function reduzirTerritorial(x: ConceitoTerritorialArquivo, manter: string[]): ConceitoTerritorialArquivo {
  const c = x.cubos[CUBO_TERRITORIAL];
  const dims = c.dims.filter((d) => manter.includes(d));
  if (dims.length === c.dims.length) return x;
  const pos = dims.map((d) => c.dims.indexOf(d));
  const nm = c.rows.length ? c.rows[0].length - c.dims.length : x.medidas.length;
  const grupos = new Map<string, Array<number | null>>();
  type Acc = number | null | undefined;
  const somar = (acc: Acc, v: number | null): Acc => (v === -1 ? (acc === undefined ? -1 : acc) : acc === undefined || acc === -1 ? v : acc === null || v === null ? null : acc + v);
  const usados = dims.map(() => new Set<number>());
  for (const r of c.rows) {
    const k = pos.map((p) => r[p] as number);
    const kk = k.join(",");
    let g = grupos.get(kk);
    if (!g) { g = [...k, ...new Array<number | null>(nm).fill(undefined as unknown as null)]; grupos.set(kk, g); k.forEach((v, i) => usados[i].add(v)); }
    for (let j = 0; j < nm; j++) g[dims.length + j] = somar(g[dims.length + j] as Acc, r[c.dims.length + j] as number | null) as number | null;
  }
  // reindexa os valores só com os códigos usados (memória proporcional ao que fica)
  const valores: Record<string, string[]> = {}, rotulos: Record<string, Record<string, string>> = {};
  const novo = dims.map((d, i) => {
    const vs = [...usados[i]].sort((a, b) => a - b);
    valores[d] = vs.map((v) => x.valores[d][v]);
    rotulos[d] = Object.fromEntries(valores[d].filter((code) => x.rotulos[d]?.[code] !== undefined).map((code) => [code, x.rotulos[d][code]]));
    return new Map(vs.map((v, j) => [v, j]));
  });
  const rows = [...grupos.values()].map((g) => [...g.slice(0, dims.length).map((v, i) => novo[i].get(v as number)!), ...g.slice(dims.length).map((v) => (v === undefined ? null : v))]);
  return { ...x, valores, rotulos, cubos: { [CUBO_TERRITORIAL]: { dims, entidades: c.entidades, rows } } };
}

/* NUC-46/47 — projeções nacionais materializadas (etl/bdgd2025/97_projecoes_territoriais.py). Cada arquivo guarda, por DIST, o
 * bloco que reduzirTerritorial(<arquivo da DIST>, dims) produzia no navegador (mesma regra, verificada linha a linha e por soma na
 * geração). O navegador baixa UM arquivo por conceito em vez de 99, separa os blocos das DISTs do escopo e os junta com o mesmo
 * mesclarTerritorial(): números, rankings, participações e CSV idênticos, sem amostragem nem truncamento. */
export interface ProjecaoInfo { dims: string[]; arquivo: string; bytes: number; linhas: number }
export interface IndiceProjecoes { versao: string; data_base: string; conceitos: Record<string, { projecoes: ProjecaoInfo[] }> }
export interface BlocoProjecao { dist: number; valores: ConceitoData["valores"]; rotulos: ConceitoData["rotulos"]; entidades: string[]; rows: Array<Array<number | null>>; a1PorTuc?: ConceitoData["a1PorTuc"]; cobertura_incompleta?: ConceitoData["cobertura_incompleta"] }
export interface ProjecaoArquivo { id: string; versao: string; dims: string[]; medidas: ConceitoData["medidas"]; a1PorTuc?: ConceitoData["a1PorTuc"]; partes: BlocoProjecao[] }

/** Menor projeção publicada que contém TODAS as dimensões pedidas (na versão do cubo territorial vigente); null = sem projeção. */
export function escolherProjecao(ix: IndiceProjecoes | null | undefined, versao: string | undefined, conceito: string, manter: string[]): ProjecaoInfo | null {
  if (!ix || !versao || ix.versao !== versao) return null;
  const ok = (ix.conceitos[conceito]?.projecoes ?? []).filter((p) => manter.every((d) => p.dims.includes(d)));
  return ok.sort((a, b) => a.bytes - b.bytes)[0] ?? null;
}

/** Blocos das DISTs pedidas, no formato do arquivo por DIST já reduzido a `manter` (redução exata quando a projeção tem dimensões a mais). */
export function partesDaProjecao(p: ProjecaoArquivo, dists: Set<number>, manter: string[]): ConceitoTerritorialArquivo[] {
  const out: ConceitoTerritorialArquivo[] = [];
  for (const b of p.partes) {
    if (!dists.has(b.dist)) continue;
    const a1 = "a1PorTuc" in b ? b.a1PorTuc : p.a1PorTuc;
    const x: ConceitoTerritorialArquivo = {
      id: p.id, dist: b.dist, medidas: p.medidas, valores: b.valores, rotulos: b.rotulos, ...(a1 !== undefined && a1 !== null ? { a1PorTuc: a1 } : {}),
      cubos: { [CUBO_TERRITORIAL]: { dims: p.dims, entidades: b.entidades, rows: b.rows } }, ...(b.cobertura_incompleta ? { cobertura_incompleta: b.cobertura_incompleta } : {}),
    };
    out.push(p.dims.every((d) => manter.includes(d)) ? x : reduzirTerritorial(x, manter));
  }
  return out;
}

export interface Municipio { code: string; label: string; uf: string; dists: number[] }
/** territorial/municipios.json: a lista abaixo já calculada (rows = [code, label, uf, dists]) e a origem (sha256 do cubo de consumidores). */
export interface ListaMunicipiosArquivo { versao: string; fonte: string; sha256_fonte: string; campos: string[]; rows: Array<[string, string, string, number[]]> }
/** Municípios do cubo municipal de um conceito, com as DISTs que têm registro em cada um, por UF e nome (pt-BR). Função de referência
 *  da lista materializada (web/scripts/gera-municipios.mjs reproduz exatamente esta regra; tests/municipios-lista.test.ts compara). */
export function listaMunicipios(cd: ConceitoData): Municipio[] | null {
  if (!cd?.cubos.municipio) return null;
  const pm = cd.cubos.municipio.dims.indexOf("municipio") + 1;
  const pres = new Map<number, Set<number>>();
  for (const r of cd.cubos.municipio.rows) { const i = r[pm] as number; if (!pres.has(i)) pres.set(i, new Set()); pres.get(i)!.add(r[0] as number); }
  return (cd.valores.municipio ?? []).map((code, i) => {
    const label = cd.rotulos.municipio?.[code] ?? code;
    const uf = /\(([A-Z]{2})\)\s*$/.exec(label)?.[1] ?? "—";
    return { code, label, uf, dists: [...(pres.get(i) ?? [])].sort((a, b) => a - b) };
  }).sort((a, b) => a.uf.localeCompare(b.uf) || a.label.localeCompare(b.label, "pt-BR"));
}

/** DISTs que contêm o recorte universal (infraestrutura: donas dos códigos; município: com registro atribuído). null = sem recorte por DIST. */
export function distsTerritoriais(u: FiltroUniversal, indice: IndiceTerritorial | null | undefined): Set<number> | null {
  let s = distsDaInfra(u);
  if (u.municipio.length && indice) {
    const m = new Set(u.municipio.flatMap((c) => indice.municipios[c] ?? []));
    s = s ? new Set([...s].filter((d) => m.has(d))) : m;
  }
  return s;
}

export interface LacunaVinculo { dim: DimUniversal; sem: number; total: number }
/** Por DIST, quanto da população (base ∩ filtros individuais, sem o recorte universal) não tem código atribuível em cada dimensão
 *  universal ativa. Usa o mesmo motor de cubos; só considera DISTs com total positivo e não nulo na medida. */
export function lacunasVinculo(cd: ConceitoData, cubo: string, populacao: Recorte, dims: DimUniversal[], m: MedidaConceito): Map<number, LacunaVinculo[]> {
  const out = new Map<number, LacunaVinculo[]>();
  const c = cd.cubos[cubo];
  if (!c) return out;
  const tot = agregarPorDist(cd, populacao, m, cubo);
  if (!tot) return out;
  for (const dim of dims) {
    if (!c.dims.includes(dim)) continue;
    const tec = (cd.valores[dim] ?? []).filter(ehTecnico);
    if (!tec.length) continue;
    const sem = agregarPorDist(cd, juntar(populacao, { filtro: { [dim]: tec } }), m, cubo);
    if (!sem) continue;
    for (const [d, t] of tot) {
      const s = sem.get(d);
      if (t === null || !t || s === null || !s) continue;
      if (!out.has(d)) out.set(d, []);
      out.get(d)!.push({ dim, sem: s, total: t });
    }
  }
  return out;
}

const pctTxt = (x: number) => `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: x < 0.001 ? 3 : 1 })}%`;
/** Célula com a guarda de vínculo: população inteira sem código -> indisponível; parte sem código -> alerta com a fração excluída. */
function aplicarVinculo(cel: Celula, lac: LacunaVinculo[] | undefined): Celula {
  if (!lac?.length || cel.v === null) return cel;
  const total = lac.filter((l) => l.sem >= l.total - 1e-9);
  if (total.length)
    return { v: null, st: "b", motivo: `a BDGD não identifica ${lst(total.map((l) => `${ROTULO_UNIVERSAL[l.dim].toLowerCase()} (${CAMPO_UNIVERSAL[l.dim]})`))} para este ativo nesta distribuidora: o recorte não pode ser aplicado` };
  const partes = lac.map((l) => `${pctTxt(l.sem / l.total)} sem ${ROTULO_UNIVERSAL[l.dim].toLowerCase()} identificável (${CAMPO_UNIVERSAL[l.dim]})`);
  return { v: cel.v, st: cel.st === "a" ? "l" : cel.st, motivo: [cel.motivo, `valor só com registros vinculados; ${lst(partes)} na população deste ativo nesta distribuidora`].filter(Boolean).join("; ") };
}

export type Plano =
  | { tipo: "cubo"; recorte: Recorte; base: Recorte; populacao: Recorte; dims: string[] }
  | { tipo: "territorial"; recorte: Recorte; base: Recorte; populacao: Recorte; dims: string[]; geo: DimUniversal[] }
  | { tipo: "inventario"; nivel: NivelInfra; coluna: string; ativo: AtivoCfg }
  | { tipo: "indisponivel"; motivo: string };

const lst = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

/** Filtro universal territorial como filtro de cubo (somente as dimensões com seleção). */
export function filtroTerritorial(u: FiltroUniversal): Filtro {
  const f: Filtro = {};
  if (u.area.length) f.area = [...u.area];
  if (u.municipio.length) f.municipio = [...u.municipio];
  return f;
}

/** Decide a fonte do recorte sem carregar dados (usa o catálogo de cubos do índice).
 *  `base` = população do ativo/item; `individual` = filtros próprios do ativo (coluna da Matriz ou características do Explorar). */
export function planoUniversal(u: FiltroUniversal, ctx: { cat: ConceitosCatalogo; conceito: string; base: Recorte; individual: Filtro; medida: MedidaConceito; nomeAtivo: string; territorial?: IndiceTerritorial | null }): Plano {
  const niveis = niveisAtivos(u);
  const rotN = (n: NivelInfra) => ROTULO_UNIVERSAL[n].toLowerCase();
  const terrDims = ctx.territorial?.conceitos[ctx.conceito]?.dims;
  if (terrDims) {
    // localização e/ou município sem infraestrutura: os cubos nacionais têm prioridade (mesmos números, sem carregar arquivos por DIST);
    // o cubo territorial entra com infraestrutura, com município + localização ou com característica fora dos cubos nacionais
    if (!niveis.length) {
      const nacional = planoUniversal(u, { ...ctx, territorial: null });
      if (nacional.tipo === "cubo") return nacional;
    }
    return planoTerritorial(u, ctx, terrDims);
  }
  if (niveis.length > 1)
    return { tipo: "indisponivel", motivo: `Cruzamento ${lst(niveis.map(rotN))} sem fonte exata: cada ativo é vinculado a cada nível por um campo próprio (${niveis.map((n) => CAMPO_NIVEL[n]).join(", ")}) e o pacote publica totais por nível, não o cruzamento.` };
  const individual = Object.fromEntries(Object.entries(ctx.individual).filter(([, v]) => v.length));
  if (niveis.length === 1) {
    const n = niveis[0];
    if (u.area.length || u.municipio.length)
      return { tipo: "indisponivel", motivo: `Combinar ${rotN(n)} com ${lst([...(u.municipio.length ? ["município"] : []), ...(u.area.length ? ["localização"] : [])])} exige o cubo territorial (ativo × ${CAMPO_NIVEL[n]} × MUN × ARE_LOC), ainda não publicado.` };
    // a população efetiva (base ∩ filtros individuais) precisa ser EXATAMENTE um ativo do catálogo: ex. Transformadores + tipo 565 = trafo_dist
    const ativo = ativoEquivalente(ctx.cat, ctx.conceito, juntar(ctx.base, { filtro: individual }));
    const disponiveis = Object.keys(INVENTARIO_POR_NIVEL[n]).filter((id) => ctx.cat.ativos.some((a) => a.id === id && a.conceito === ctx.conceito));
    if (!ativo && Object.keys(individual).length)
      return { tipo: "indisponivel", motivo: `Por ${rotN(n)}, o pacote publica só o total do ativo; recortar por ${lst(Object.keys(individual).map((d) => ctx.cat.dimensoes[d]?.rotulo.toLowerCase() ?? d))} dentro de ${rotN(n)} exige o cubo territorial.` };
    if (!ativo)
      return { tipo: "indisponivel", motivo: `Por ${rotN(n)}, o pacote publica totais de ativos específicos${disponiveis.length ? ` (${lst(disponiveis.map((id) => ctx.cat.ativos.find((a) => a.id === id)!.nome))})` : ""}, não de “${ctx.nomeAtivo}” como um todo.` };
    const coluna = INVENTARIO_POR_NIVEL[n][ativo.id]?.[ctx.medida];
    if (!coluna)
      return { tipo: "indisponivel", motivo: `${ativo.nome} (${ctx.cat.medidas[ctx.medida]?.rotulo.toLowerCase() ?? ctx.medida}) não é publicado por ${rotN(n)}.` };
    return { tipo: "inventario", nivel: n, coluna, ativo };
  }
  // localização e/ou município: cubo exato do conceito
  const terr = filtroTerritorial(u);
  for (const [d, v] of Object.entries(terr)) {
    const ind = individual[d];
    if (ind && !ind.some((x) => v.includes(x)))
      return { tipo: "indisponivel", motivo: `Filtros contraditórios: ${ROTULO_UNIVERSAL[d as DimUniversal].toLowerCase()} do recorte universal e do filtro do ativo não se sobrepõem.` };
  }
  const recorte = juntar(juntar(ctx.base, { filtro: individual }), { filtro: terr });
  const dims = dimsDoRecorte(recorte);
  const cubos = ctx.cat.conceitos[ctx.conceito]?.cubos ?? {};
  if (!Object.values(cubos).some((ds) => dims.every((d) => ds.includes(d)))) {
    const semDim = Object.keys(terr).filter((d) => !Object.values(cubos).some((ds) => ds.includes(d)));
    return { tipo: "indisponivel", motivo: semDim.length
      ? `${ctx.nomeAtivo}: nenhum cubo publicado tem ${lst(semDim.map((d) => ROTULO_UNIVERSAL[d as DimUniversal].toLowerCase()))}.`
      : `${ctx.nomeAtivo}: nenhum cubo publicado combina ${lst(dims.map((d) => ctx.cat.dimensoes[d]?.rotulo.toLowerCase() ?? d))}.` };
  }
  return { tipo: "cubo", recorte, base: ctx.base, populacao: juntar(ctx.base, { filtro: individual }), dims };
}

function planoTerritorial(u: FiltroUniversal, ctx: { cat: ConceitosCatalogo; conceito: string; base: Recorte; individual: Filtro; nomeAtivo: string }, terrDims: string[]): Plano {
  const individual = Object.fromEntries(Object.entries(ctx.individual).filter(([, v]) => v.length));
  const geo = dimsUniversaisAtivas(u);
  const filtroGeo: Filtro = Object.fromEntries(geo.map((k) => [k, [...u[k]]]));
  for (const [d, v] of Object.entries(filtroGeo)) {
    const ind = individual[d] ?? ctx.base.filtro[d];
    if (ind?.length && !ind.some((x) => v.includes(x)))
      return { tipo: "indisponivel", motivo: `Filtros contraditórios: ${ROTULO_UNIVERSAL[d as DimUniversal].toLowerCase()} do recorte universal e do filtro do ativo não se sobrepõem.` };
  }
  const populacao = juntar(ctx.base, { filtro: individual });
  const recorte = juntar(populacao, { filtro: filtroGeo });
  const dims = dimsDoRecorte(recorte);
  const falta = dims.filter((d) => !terrDims.includes(d));
  if (falta.length)
    return { tipo: "indisponivel", motivo: `${ctx.nomeAtivo}: o cubo territorial combina o recorte universal só com ${lst(terrDims.filter((d) => !DIMS_UNIVERSAIS.includes(d as DimUniversal)).map((d) => ctx.cat.dimensoes[d]?.rotulo.toLowerCase() ?? d))}; ${lst(falta.map((d) => ctx.cat.dimensoes[d]?.rotulo.toLowerCase() ?? d))} fica sem fonte exata neste recorte.` };
  return { tipo: "territorial", recorte, base: ctx.base, populacao, dims, geo };
}

const iguais = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const INEXISTENTE = "tipo de ativo inexistente no GDB desta distribuidora";
const FORA_RECORTE = "distribuidora sem registros no recorte universal";
export const MOTIVO_SEM_ALCANCE = "esta combinação de localização com característica só existe no cubo territorial, carregado por distribuidora: escolha também um município, subestação, alimentador ou conjunto";

/** DISTs em que o cubo `cubo` não reproduz o cubo principal na população analisada (cobertura parcial do campo).
 *  `pop` = base ∩ filtros individuais; se o principal não tiver essas dimensões, compara na população-base do ativo (`fallback`). */
export function divergenciasCobertura(cd: ConceitoData, pop: Recorte, m: MedidaConceito, cubo: string, fallback?: Recorte): Set<number> {
  const out = new Set<number>();
  if (cubo === "principal" || !cd.cubos.principal || !cd.cubos[cubo]) return out;
  const cabe = (r: Recorte) => dimsDoRecorte(r).every((d) => cd.cubos.principal.dims.includes(d) && cd.cubos[cubo].dims.includes(d));
  const base = cabe(pop) ? pop : fallback && cabe(fallback) ? fallback : null;
  if (!base) return out;
  const ref = agregarPorDist(cd, base, m, "principal"), alvo = agregarPorDist(cd, base, m, cubo);
  if (!ref || !alvo) return out;
  for (const [d, v] of ref) {
    if (v === null) continue;
    const a = alvo.get(d);
    if (a === null) continue;
    if (!iguais(a ?? 0, v)) out.add(d);
  }
  for (const [d, a] of alvo) if (a !== null && !ref.has(d) && a !== 0) out.add(d);
  return out;
}

export interface Resolucao { porDist: Map<number, Celula>; cubo?: string; fora?: string[]; divergentes?: number[] }

/** Valor por DIST do plano. `dists` = DISTs candidatas; no plano de inventário só entram as DISTs donas da seleção. */
export function resolverPlano(plano: Plano, u: FiltroUniversal, dados: {
  dists: number[]; medida: MedidaConceito; cd?: ConceitoData | null; carregandoCd?: boolean; erroCd?: string | null;
  inventarios?: Record<number, InventarioData | undefined>; totais?: TotalAtivoRow[];
  /** cubo territorial mesclado das DISTs do recorte (plano "territorial") e as DISTs que o recorte alcança */
  cdTerr?: ConceitoData | null; erroTerr?: string | null; distsTerr?: Set<number> | null;
}): Resolucao {
  const porDist = new Map<number, Celula>();
  const oficial = new Map((dados.totais ?? []).map((r) => [r[0], r]));
  if (plano.tipo === "indisponivel") {
    for (const d of dados.dists) porDist.set(d, { v: null, st: "b", motivo: plano.motivo });
    return { porDist };
  }
  if (plano.tipo === "territorial") {
    const alcance = dados.distsTerr ?? null;
    // o cubo territorial é carregado por DIST: sem município ou infraestrutura não há DISTs delimitadas para carregar
    if (!alcance) {
      for (const d of dados.dists) porDist.set(d, { v: null, st: "b", motivo: MOTIVO_SEM_ALCANCE });
      return { porDist };
    }
    if (!dados.cdTerr) {
      for (const d of dados.dists) porDist.set(d, !alcance.has(d) ? { v: null, st: "x", motivo: FORA_RECORTE }
        : { v: null, st: "e", motivo: dados.erroTerr ? "falha ao carregar o cubo territorial" : "carregando o cubo territorial" });
      return { porDist };
    }
    const cd = dados.cdTerr;
    const pd = agregarPorDist(cd, plano.recorte, dados.medida, CUBO_TERRITORIAL);
    if (!pd) { for (const d of dados.dists) porDist.set(d, { v: null, st: "b", motivo: "combinação sem cubo calculado" }); return { porDist, cubo: CUBO_TERRITORIAL }; }
    const lac = lacunasVinculo(cd, CUBO_TERRITORIAL, plano.populacao, plano.geo, dados.medida);
    const temTotais = dados.totais !== undefined;
    for (const d of dados.dists) {
      // DIST fora do recorte: nenhum registro atribuído aos códigos/municípios escolhidos (os de infraestrutura são próprios de cada DIST)
      if (!alcance.has(d)) { porDist.set(d, { v: null, st: "x", motivo: FORA_RECORTE }); continue; }
      const of = oficial.get(d);
      if (temTotais && (!of || of[2] === "n")) { porDist.set(d, { v: null, st: "x", motivo: INEXISTENTE }); continue; }
      if (of && (of[1] === null || of[2] === "b")) { porDist.set(d, { v: null, st: "b", motivo: of[3] || "sem valor homologado nesta medida" }); continue; }
      const v = pd.get(d);
      if (v === undefined) { porDist.set(d, of && of[1] ? { v: null, st: "b", motivo: "distribuidora ausente do cubo territorial" } : { v: null, st: "x", motivo: INEXISTENTE }); continue; }
      if (v === null) { porDist.set(d, { v: null, st: "b", motivo: "sem valor homologado nesta medida" }); continue; }
      porDist.set(d, aplicarVinculo({ v, st: of?.[2] === "l" ? "l" : "a", motivo: of?.[2] === "l" ? of[3] : "" }, lac.get(d)));
    }
    return { porDist, cubo: CUBO_TERRITORIAL };
  }
  if (plano.tipo === "inventario") {
    const sel = selecaoPorDist(u[plano.nivel]);
    const rotN = ROTULO_UNIVERSAL[plano.nivel].toLowerCase();
    for (const d of dados.dists) {
      const chaves = sel.get(d);
      if (!chaves) continue;
      const of = oficial.get(d);
      if (!of || of[2] === "n") { porDist.set(d, { v: null, st: "x", motivo: INEXISTENTE }); continue; }
      if (of[1] === null || of[2] === "b") { porDist.set(d, { v: null, st: "b", motivo: of[3] || "sem valor homologado nesta medida" }); continue; }
      const inv = dados.inventarios?.[d];
      if (inv === undefined) { porDist.set(d, { v: null, st: "e", motivo: "carregando o inventário da distribuidora" }); continue; }
      const tab = inv[plano.nivel];
      const ci = tab?.cols.indexOf(plano.coluna) ?? -1;
      const ck = tab?.cols.indexOf("chave") ?? -1;
      if (!tab || ci < 0 || ck < 0) { porDist.set(d, { v: null, st: "b", motivo: `inventário por ${rotN} sem a coluna ${plano.coluna} nesta distribuidora` }); continue; }
      let soma = 0, v = 0, achou = 0;
      for (const r of tab.rows) {
        const x = Number(r[ci] ?? 0);
        soma += x;
        if (chaves.has(String(r[ck]))) { v += x; achou++; }
      }
      if (!iguais(soma, of[1])) { porDist.set(d, { v: null, st: "b", motivo: `o inventário por ${rotN} soma ${soma.toLocaleString("pt-BR")} e o total oficial é ${of[1].toLocaleString("pt-BR")}: atribuição incompleta nesta distribuidora` }); continue; }
      if (!achou) { porDist.set(d, { v: null, st: "b", motivo: `código de ${rotN} não encontrado no inventário publicado` }); continue; }
      porDist.set(d, { v, st: of[2] === "l" ? "l" : "a", motivo: "" });
    }
    return { porDist };
  }
  // cubo
  if (!dados.cd) {
    for (const d of dados.dists) porDist.set(d, { v: null, st: "e", motivo: dados.erroCd ? "falha ao carregar a fonte do recorte" : "carregando" });
    return { porDist };
  }
  const cd = dados.cd;
  const cid = escolherCubo(cd, plano.dims);
  const pd = cid ? agregarPorDist(cd, plano.recorte, dados.medida, cid) : null;
  if (!cid || !pd) {
    for (const d of dados.dists) porDist.set(d, { v: null, st: "b", motivo: "combinação sem cubo calculado" });
    return { porDist };
  }
  const fora = foraDoCubo(cd, cid);
  const div = divergenciasCobertura(cd, plano.populacao, dados.medida, cid, plano.base);
  const nomesDims = plano.dims.filter((d) => d === "area" || d === "municipio").map((d) => ROTULO_UNIVERSAL[d as DimUniversal].toLowerCase());
  const temTotais = dados.totais !== undefined;
  // mesma guarda de vínculo do cubo territorial: registros sem localização/município identificável não entram calados no recorte
  const lac = lacunasVinculo(cd, cid, plano.populacao, dimsUniversaisAtivas(u).filter((k) => k === "area" || k === "municipio"), dados.medida);
  for (const d of dados.dists) {
    const v = pd.get(d);
    const of = oficial.get(d);
    // com total oficial do ativo: DIST sem linha é inexistente e N/D oficial na medida continua N/D no recorte
    if (temTotais && (!of || of[2] === "n")) { porDist.set(d, { v: null, st: "x", motivo: INEXISTENTE }); continue; }
    if (of && (of[1] === null || of[2] === "b")) { porDist.set(d, { v: null, st: "b", motivo: of[3] || "sem valor homologado nesta medida" }); continue; }
    if (div.has(d)) { porDist.set(d, { v: null, st: "b", motivo: `a fonte com ${lst(nomesDims)} não cobre toda a população deste ativo nesta distribuidora${fora.length ? ` (sem ${fora.join(", ")})` : ""}` }); continue; }
    if (v === undefined) { porDist.set(d, of && of[2] !== "n" && of[1] !== null && of[1] !== 0 ? { v: null, st: "b", motivo: "distribuidora ausente do cubo usado no recorte" } : { v: null, st: "x", motivo: INEXISTENTE }); continue; }
    if (v === null) { porDist.set(d, { v: null, st: "b", motivo: "sem valor homologado nesta medida" }); continue; }
    porDist.set(d, aplicarVinculo({ v, st: of?.[2] === "l" ? "l" : "a", motivo: "" }, lac.get(d)));
  }
  return { porDist, cubo: cid, fora, divergentes: [...div] };
}

/** DISTs com algum registro nos municípios selecionados, em qualquer dos cubos municipais carregados. */
export function distsComMunicipio(cds: ConceitoData[], municipios: string[]): Set<number> {
  const out = new Set<number>();
  if (!municipios.length) return out;
  for (const cd of cds) {
    const c = cd.cubos.municipio;
    if (!c) continue;
    const pm = c.dims.indexOf("municipio") + 1;
    const alvo = new Set(municipios.map((m) => cd.valores.municipio?.indexOf(m) ?? -1).filter((i) => i >= 0));
    for (const r of c.rows) if (alvo.has(r[pm] as number)) out.add(r[0] as number);
  }
  return out;
}

/** Texto do recorte universal para chips, CSV e legendas. */
export function descreverUniversal(u: FiltroUniversal, rot: { municipio?: (c: string) => string; infra?: (n: NivelInfra, c: string) => string } = {}): string {
  const partes: string[] = [];
  if (u.area.length) partes.push(`${ROTULO_UNIVERSAL.area}: ${u.area.map((c) => AREAS.find((a) => a.code === c)?.label ?? c).join(" + ")}`);
  if (u.municipio.length) partes.push(`${ROTULO_UNIVERSAL.municipio}: ${u.municipio.length <= 3 ? u.municipio.map((c) => rot.municipio?.(c) ?? c).join(", ") : `${u.municipio.length} municípios`}`);
  for (const n of NIVEIS) if (u[n].length) partes.push(`${ROTULO_UNIVERSAL[n]}: ${u[n].length <= 3 ? u[n].map((c) => rot.infra?.(n, c) ?? c).join(", ") : `${u[n].length} ${ROTULO_NIVEL_PLURAL[n]}`}`);
  return partes.join(" · ");
}

/** Texto técnico estável do recorte universal (CSV): u_area=UB;u_mun=…;u_sub=26:123 */
export function codigoUniversal(u: FiltroUniversal): string {
  return (Object.keys(PARAMS_UNIVERSAIS) as DimUniversal[]).filter((k) => u[k].length).map((k) => `${PARAMS_UNIVERSAIS[k]}=${u[k].join("|")}`).join(";");
}

/** Rótulo da fonte para CSV e legendas. */
export function descreverFonte(p: Plano | null, r?: Resolucao): string {
  if (!p) return "total pré-calculado / cubo do ativo";
  if (p.tipo === "indisponivel") return "indisponível";
  if (p.tipo === "territorial") return `cubo territorial por distribuidora (vínculo de cada registro: ${p.geo.map((g) => CAMPO_UNIVERSAL[g]).join(", ")})`;
  if (p.tipo === "inventario") return `inventário por ${ROTULO_UNIVERSAL[p.nivel].toLowerCase()} (${CAMPO_NIVEL[p.nivel]} do ativo; coluna ${p.coluna})`;
  return `cubo ${r?.cubo ?? "?"} do conceito${r?.fora?.length ? ` (sem ${r.fora.join(", ")})` : ""}`;
}

/* ---------------------------------------------------------------- relações entre filtros (opções coerentes) */

/** Combinações (SUB, CTMT, CONJ, MUN) observadas nos registros de uma DIST (territorial/relacoes/<dist>.json). Só orientam as opções. */
export interface RelacoesDist { dist: number; valores: Record<"sub" | "ctmt" | "conj" | "municipio", string[]>; tuplas: number[][] }
const ORDEM_REL = ["sub", "ctmt", "conj", "municipio"] as const;

/** Para cada dimensão, os códigos compatíveis com as seleções das OUTRAS dimensões (faceta clássica). Códigos técnicos ficam de fora. */
export function opcoesCoerentes(rels: RelacoesDist[], u: FiltroUniversal): Record<(typeof ORDEM_REL)[number], Set<string>> {
  const out = { sub: new Set<string>(), ctmt: new Set<string>(), conj: new Set<string>(), municipio: new Set<string>() };
  for (const r of rels) {
    const sel = ORDEM_REL.map((k) => (u[k].length ? new Set(u[k]) : null));
    for (const t of r.tuplas) {
      const cods = ORDEM_REL.map((k, i) => r.valores[k][t[i]]);
      ORDEM_REL.forEach((k, i) => {
        if (ehTecnico(cods[i])) return;
        if (sel.every((s, j) => j === i || !s || s.has(cods[j]))) out[k].add(cods[i]);
      });
    }
  }
  return out;
}

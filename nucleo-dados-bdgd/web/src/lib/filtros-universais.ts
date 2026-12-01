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
/** limite de distribuidoras para listar elementos de infraestrutura (os códigos são próprios de cada DIST) */
export const MAX_DISTS_INFRA = 12;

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

export type Plano =
  | { tipo: "cubo"; recorte: Recorte; base: Recorte; populacao: Recorte; dims: string[] }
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
export function planoUniversal(u: FiltroUniversal, ctx: { cat: ConceitosCatalogo; conceito: string; base: Recorte; individual: Filtro; medida: MedidaConceito; nomeAtivo: string }): Plano {
  const niveis = niveisAtivos(u);
  const rotN = (n: NivelInfra) => ROTULO_UNIVERSAL[n].toLowerCase();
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

const iguais = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const INEXISTENTE = "tipo de ativo inexistente no GDB desta distribuidora";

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
}): Resolucao {
  const porDist = new Map<number, Celula>();
  const oficial = new Map((dados.totais ?? []).map((r) => [r[0], r]));
  if (plano.tipo === "indisponivel") {
    for (const d of dados.dists) porDist.set(d, { v: null, st: "b", motivo: plano.motivo });
    return { porDist };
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
  for (const d of dados.dists) {
    const v = pd.get(d);
    const of = oficial.get(d);
    // com total oficial do ativo: DIST sem linha é inexistente e N/D oficial na medida continua N/D no recorte
    if (temTotais && (!of || of[2] === "n")) { porDist.set(d, { v: null, st: "x", motivo: INEXISTENTE }); continue; }
    if (of && (of[1] === null || of[2] === "b")) { porDist.set(d, { v: null, st: "b", motivo: of[3] || "sem valor homologado nesta medida" }); continue; }
    if (div.has(d)) { porDist.set(d, { v: null, st: "b", motivo: `a fonte com ${lst(nomesDims)} não cobre toda a população deste ativo nesta distribuidora${fora.length ? ` (sem ${fora.join(", ")})` : ""}` }); continue; }
    if (v === undefined) { porDist.set(d, of && of[2] !== "n" && of[1] !== null && of[1] !== 0 ? { v: null, st: "b", motivo: "distribuidora ausente do cubo usado no recorte" } : { v: null, st: "x", motivo: INEXISTENTE }); continue; }
    if (v === null) { porDist.set(d, { v: null, st: "b", motivo: "sem valor homologado nesta medida" }); continue; }
    porDist.set(d, { v, st: of?.[2] === "l" ? "l" : "a", motivo: "" });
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
  if (p.tipo === "inventario") return `inventário por ${ROTULO_UNIVERSAL[p.nivel].toLowerCase()} (${CAMPO_NIVEL[p.nivel]} do ativo; coluna ${p.coluna})`;
  return `cubo ${r?.cubo ?? "?"} do conceito${r?.fora?.length ? ` (sem ${r.fora.join(", ")})` : ""}`;
}

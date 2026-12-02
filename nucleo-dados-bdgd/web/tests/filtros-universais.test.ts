// Filtros universais (NUC-25/26) com fixtures SINTÉTICAS (não são dados BDGD).
import { describe, expect, it } from "vitest";
import { agregarPorDist } from "@/lib/cubo";
import {
  ativoEquivalente, codigoUniversal, descreverUniversal, distsComMunicipio, distsDaInfra, divergenciasCobertura, escreverUniversal,
  lerUniversal, LIMPAR_UNIVERSAL, planoUniversal, podarInfra, resolverPlano, UNIVERSAL_VAZIO, universalAtivo, type FiltroUniversal,
} from "@/lib/filtros-universais";
import type { ConceitoData, ConceitosCatalogo, InventarioData, TotalAtivoRow } from "@/lib/types";

const U = (p: Partial<FiltroUniversal>): FiltroUniversal => ({ ...UNIVERSAL_VAZIO, ...p });

// transformadores: tipo 565 (distribuição) e 575 (medida, entidade EQTRM fora do cubo municipal)
const cd: ConceitoData = {
  id: "transformadores", medidas: ["quantidade", "potencia_kva"],
  valores: { tipo: ["565", "575"], fases: ["ABC", "A"], area: ["UB", "NU"], municipio: ["100", "200", "300"] },
  rotulos: { area: { UB: "Urbano", NU: "Não urbano" }, municipio: { "100": "Alfa (XX)", "200": "Beta (XX)", "300": "Gama (YY)" } },
  cubos: {
    principal: { dims: ["tipo", "fases", "area"], entidades: ["EQTRMT", "EQTRM"], rows: [
      // dist, tipo, fases, area, quantidade, potencia
      [1, 0, 0, 0, 100, 1000], [1, 0, 1, 1, 50, 250], [1, 1, 0, 0, 7, -1],
      [2, 0, 0, 0, 300, 3000], [2, 0, 1, 1, 10, null],
    ] },
    municipio: { dims: ["municipio", "tipo"], entidades: ["EQTRMT"], rows: [
      // EQTRM (575) não tem o campo MUN: o cubo municipal não o contém
      [1, 0, 0, 120, 900], [1, 1, 0, 30, 350], [2, 2, 0, 310, null],
    ] },
  },
};
const cat = {
  versao: "t", medidas: { quantidade: { rotulo: "Quantidade", unidade: "itens" }, extensao_km: { rotulo: "Extensão", unidade: "km" }, potencia_kva: { rotulo: "Potência", unidade: "kVA" } },
  dimensoes: { tipo: { rotulo: "Tipo patrimonial (TUC)" }, fases: { rotulo: "Fases de conexão" }, area: { rotulo: "Localização" }, municipio: { rotulo: "Município" }, situacao: { rotulo: "Situação" } },
  conceitos: {
    transformadores: { nome: "Transformadores", descricao: "", entidades: ["EQTRMT", "EQTRM"], medidas: ["quantidade", "potencia_kva"], categoria: "tipo", cubos: { principal: ["tipo", "fases", "area"], municipio: ["municipio", "tipo"] } },
    geradores: { nome: "Geradores", descricao: "", entidades: ["UGBT"], medidas: ["quantidade"], categoria: null, cubos: { principal: ["situacao"], municipio: ["municipio", "situacao"] } },
  },
  ativos: [
    { id: "trafo_dist", nome: "Transformadores de distribuição", conceito: "transformadores", filtro: { tipo: ["565"] }, medida: "quantidade", medidas_extra: ["potencia_kva"], familia: "T", resumo: "", explicacao: "", tecnico: "" },
    { id: "trafo_medida", nome: "Transformadores de medida", conceito: "transformadores", filtro: { tipo: ["575"] }, medida: "quantidade", familia: "M", resumo: "", explicacao: "", tecnico: "" },
    { id: "geradores", nome: "Geradores", conceito: "geradores", filtro: { situacao: ["AT"] }, medida: "quantidade", familia: "C", resumo: "", explicacao: "", tecnico: "" },
  ],
  kpis_padrao: [], menu: [],
} as unknown as ConceitosCatalogo;
const trafo = cat.ativos[0], medida = cat.ativos[1];
const base = (a = trafo) => ({ filtro: { ...a.filtro } });
const plano = (u: FiltroUniversal, individual = {}, a = trafo, m: "quantidade" | "potencia_kva" = "quantidade") =>
  planoUniversal(u, { cat, conceito: a.conceito, base: base(a), individual, medida: m, nomeAtivo: a.nome });

describe("URL dos filtros universais", () => {
  it("ida e volta preserva a seleção e descarta valores inválidos", () => {
    const u = U({ area: ["UB"], municipio: ["100", "200"], sub: ["26:100535423"], ctmt: ["26:FLO-01C8"] });
    const q = escreverUniversal(u);
    expect(q).toEqual({ u_area: "UB", u_mun: "100,200", u_sub: "26:100535423", u_ctmt: "26:FLO-01C8", u_conj: null });
    expect(lerUniversal((k) => q[k] ?? null)).toEqual(u);
    const sujo: Record<string, string> = { u_area: "UB,XX,UB", u_mun: "100,<script>", u_sub: "sem-dist,0:1,27:ok" };
    expect(lerUniversal((k) => sujo[k] ?? null)).toEqual(U({ area: ["UB"], municipio: ["100"], sub: ["27:ok"] }));
  });
  it("limpar zera só os parâmetros universais e o estado vazio não é ativo", () => {
    expect(Object.keys(LIMPAR_UNIVERSAL).sort()).toEqual(["u_area", "u_conj", "u_ctmt", "u_mun", "u_sub"]);
    expect(universalAtivo(UNIVERSAL_VAZIO)).toBe(false);
    expect(universalAtivo(U({ conj: ["5:9"] }))).toBe(true);
  });
  it("descrição e código técnico do recorte", () => {
    const u = U({ area: ["NU"], municipio: ["100"], sub: ["1:A", "1:B"] });
    expect(descreverUniversal(u, { municipio: (c) => cd.rotulos.municipio[c] })).toBe("Localização: Não urbana · Município: Alfa (XX) · Subestação: 1:A, 1:B");
    expect(codigoUniversal(u)).toBe("u_area=NU;u_mun=100;u_sub=1:A|1:B");
  });
});

describe("infraestrutura: DISTs donas e poda", () => {
  it("interseção de DISTs entre níveis e poda fora do escopo", () => {
    expect(distsDaInfra(U({}))).toBeNull();
    expect([...distsDaInfra(U({ sub: ["1:A", "2:B"], conj: ["2:X"] }))!]).toEqual([2]);
    expect(podarInfra(U({ sub: ["1:A", "2:B"] }), new Set([2]))).toEqual({ sub: ["2:B"] });
    expect(podarInfra(U({ sub: ["2:B"] }), new Set([2]))).toBeNull();
  });
});

describe("plano: decisão da fonte sem carregar dados", () => {
  it("localização usa o cubo do conceito; município + característica sem cubo conjunto fica indisponível", () => {
    expect(plano(U({ area: ["UB"] }))).toMatchObject({ tipo: "cubo", dims: ["tipo", "area"] });
    const p = plano(U({ municipio: ["100"] }), { fases: ["ABC"] });
    expect(p.tipo).toBe("indisponivel");
    if (p.tipo === "indisponivel") expect(p.motivo).toMatch(/nenhum cubo publicado combina/);
  });
  it("filtro universal e filtro do ativo contraditórios não viram zero nem total", () => {
    const p = plano(U({ area: ["UB"] }), { area: ["NU"] });
    expect(p).toMatchObject({ tipo: "indisponivel" });
    if (p.tipo === "indisponivel") expect(p.motivo).toMatch(/contraditórios/);
    expect(plano(U({ area: ["UB"] }), { area: ["UB", "NU"] })).toMatchObject({ tipo: "cubo" });
  });
  it("ativo sem a dimensão no catálogo declara a limitação", () => {
    const p = plano(U({ area: ["UB"] }), {}, cat.ativos[2]);
    expect(p).toMatchObject({ tipo: "indisponivel" });
    if (p.tipo === "indisponivel") expect(p.motivo).toBe("Geradores: nenhum cubo publicado tem localização.");
  });
  it("um nível de infraestrutura sem característica usa o inventário com a coluna da medida", () => {
    expect(plano(U({ sub: ["1:A"] }))).toMatchObject({ tipo: "inventario", nivel: "sub", coluna: "trafo_dist" });
    expect(plano(U({ ctmt: ["1:A"] }), {}, trafo, "potencia_kva")).toMatchObject({ tipo: "inventario", coluna: "trafo_dist_kva" });
  });
  it("infraestrutura + característica, + território ou + outro nível: sem fonte exata", () => {
    for (const [u, ind, re] of [
      [U({ sub: ["1:A"] }), { fases: ["ABC"] }, /só o total do ativo/],
      [U({ sub: ["1:A"], municipio: ["100"] }), {}, /cubo territorial/],
      [U({ sub: ["1:A"], ctmt: ["1:C"] }), {}, /Cruzamento subestação e alimentador sem fonte exata/],
    ] as const) {
      const p = plano(u, ind);
      expect(p.tipo).toBe("indisponivel");
      if (p.tipo === "indisponivel") expect(p.motivo).toMatch(re);
    }
  });
  it("item de conceito sem ativo equivalente não usa o inventário", () => {
    const p = planoUniversal(U({ sub: ["1:A"] }), { cat, conceito: "transformadores", base: { filtro: {} }, individual: {}, medida: "quantidade", nomeAtivo: "Transformadores" });
    expect(p.tipo).toBe("indisponivel");
    if (p.tipo === "indisponivel") expect(p.motivo).toMatch(/Transformadores de distribuição/);
    expect(ativoEquivalente(cat, "transformadores", { filtro: { tipo: ["565"] } })?.id).toBe("trafo_dist");
    // Explorar: item de conceito + cartão do tipo = o próprio ativo -> inventário disponível
    const comCartao = planoUniversal(U({ sub: ["1:A"] }), { cat, conceito: "transformadores", base: { filtro: {} }, individual: { tipo: ["565"] }, medida: "quantidade", nomeAtivo: "Transformadores" });
    expect(comCartao).toMatchObject({ tipo: "inventario", coluna: "trafo_dist" });
    expect(ativoEquivalente(cat, "transformadores", { filtro: { tipo: ["565"] }, excluir: { fases: ["A"] } })).toBeUndefined();
    expect(ativoEquivalente(cat, "transformadores", { filtro: { tipo: ["565", "575"] } })).toBeUndefined();
  });
});

describe("resolução por cubo com guarda de cobertura", () => {
  const totais565: TotalAtivoRow[] = [[1, 150, "a", ""], [2, 310, "l", "alerta"]];
  it("município de trafo_dist: soma exata do cubo municipal e status do total oficial", () => {
    const p = plano(U({ municipio: ["100"] }));
    const r = resolverPlano(p, U({ municipio: ["100"] }), { dists: [1, 2, 3], medida: "quantidade", cd, totais: totais565 });
    expect(r.cubo).toBe("municipio");
    expect(r.porDist.get(1)).toEqual({ v: 120, st: "a", motivo: "" });
    expect(r.porDist.get(2)).toEqual({ v: 0, st: "l", motivo: "" });
    expect(r.porDist.get(3)?.st).toBe("x");
  });
  it("o cubo municipal não cobre EQTRM: transformador de medida fica N/D, nunca zero", () => {
    expect([...divergenciasCobertura(cd, { filtro: { tipo: ["575"] } }, "quantidade", "municipio")]).toEqual([1]);
    // população do item inteiro inclui EQTRM (divergente); escolhido o TUC 565, o cubo municipal cobre tudo
    expect([...divergenciasCobertura(cd, { filtro: {} }, "quantidade", "municipio")]).toEqual([1]);
    expect([...divergenciasCobertura(cd, { filtro: { tipo: ["565"] } }, "quantidade", "municipio")]).toEqual([]);
    // dimensão fora do principal: recua para a população-base informada
    expect([...divergenciasCobertura(cd, { filtro: { municipio: ["100"] } }, "quantidade", "municipio", { filtro: { tipo: ["575"] } })]).toEqual([1]);
    const u = U({ municipio: ["100", "200"] });
    const r = resolverPlano(plano(u, {}, medida), u, { dists: [1, 2], medida: "quantidade", cd, totais: [[1, 7, "a", ""]] });
    expect(r.porDist.get(1)).toMatchObject({ v: null, st: "b" });
    expect(r.porDist.get(1)!.motivo).toMatch(/não cobre toda a população.*sem EQTRM/);
    expect(r.porDist.get(2)?.st).toBe("x");
  });
  it("potência N/D numa DIST continua N/D no recorte", () => {
    const u = U({ area: ["UB"] });
    const r = resolverPlano(plano(u, {}, trafo, "potencia_kva"), u, { dists: [1, 2], medida: "potencia_kva", cd, totais: [[1, 1250, "a", ""], [2, null, "b", "N/D"]] });
    expect(r.porDist.get(1)).toEqual({ v: 1000, st: "a", motivo: "" });
    expect(r.porDist.get(2)).toMatchObject({ v: null, st: "b" });
  });
  it("localização ∩ filtro do ativo = interseção exata no cubo principal", () => {
    const u = U({ area: ["UB", "NU"] });
    const r = resolverPlano(plano(u, { fases: ["A"] }), u, { dists: [1, 2], medida: "quantidade", cd, totais: totais565 });
    expect([r.porDist.get(1)?.v, r.porDist.get(2)?.v]).toEqual([50, 10]);
    expect(agregarPorDist(cd, { filtro: { tipo: ["565"], fases: ["A"], area: ["UB", "NU"] } }, "quantidade")?.get(1)).toBe(50);
  });
  it("sem o conceito carregado: carregando, não zero", () => {
    const u = U({ area: ["UB"] });
    const r = resolverPlano(plano(u), u, { dists: [1], medida: "quantidade", cd: null });
    expect(r.porDist.get(1)).toMatchObject({ v: null, st: "e" });
  });
  it("presença por município vem dos cubos municipais carregados", () => {
    expect([...distsComMunicipio([cd], ["200"])]).toEqual([1]);
    expect([...distsComMunicipio([cd], ["300", "100"])].sort()).toEqual([1, 2]);
    expect([...distsComMunicipio([cd], ["999"])]).toEqual([]);
  });
});

describe("resolução pelo inventário com guarda de reconciliação", () => {
  const inv = (rows: Array<[string, number | null]>): InventarioData => ({ sub: { cols: ["chave", "nome", "trafo_dist"], rows: rows.map(([k, v]) => [k, `SE ${k}`, v]) } });
  const inventarios = { 1: inv([["A", 60], ["B", 80], ["SEM_VINCULO", 10]]), 2: inv([["C", 100], ["D", 100]]) };
  const totais: TotalAtivoRow[] = [[1, 150, "a", ""], [2, 310, "a", ""], [3, 5, "a", ""]];
  const u = U({ sub: ["1:A", "1:B", "2:C", "4:Z"] });
  const r = resolverPlano(plano(u), u, { dists: [1, 2, 3, 4], medida: "quantidade", inventarios: { ...inventarios, 4: undefined }, totais });
  it("soma só os elementos escolhidos; DIST fora da seleção não entra no recorte", () => {
    expect(r.porDist.get(1)).toEqual({ v: 140, st: "a", motivo: "" });
    expect(r.porDist.has(3)).toBe(false);
  });
  it("inventário que não fecha com o total oficial deixa a DIST N/D", () => {
    expect(r.porDist.get(2)).toMatchObject({ v: null, st: "b" });
    expect(r.porDist.get(2)!.motivo).toMatch(/soma 200 e o total oficial é 310/);
  });
  it("DIST sem o ativo é inexistente; inventário ainda não carregado é 'carregando'", () => {
    expect(r.porDist.get(4)?.st).toBe("x");
    const r2 = resolverPlano(plano(u), u, { dists: [1], medida: "quantidade", inventarios: {}, totais });
    expect(r2.porDist.get(1)).toMatchObject({ v: null, st: "e" });
  });
  it("total oficial N/D permanece N/D e código desconhecido não vira zero", () => {
    const r3 = resolverPlano(plano(U({ sub: ["1:A"] })), U({ sub: ["1:A"] }), { dists: [1], medida: "quantidade", inventarios, totais: [[1, null, "b", "UC sem valor"]] });
    expect(r3.porDist.get(1)).toEqual({ v: null, st: "b", motivo: "UC sem valor" });
    const r4 = resolverPlano(plano(U({ sub: ["1:NAO"] })), U({ sub: ["1:NAO"] }), { dists: [1], medida: "quantidade", inventarios, totais });
    expect(r4.porDist.get(1)).toMatchObject({ v: null, st: "b" });
  });
  it("plano indisponível marca todas as DISTs com o motivo, sem número", () => {
    const p = plano(U({ sub: ["1:A"], ctmt: ["1:C"] }));
    const r5 = resolverPlano(p, U({}), { dists: [1, 2], medida: "quantidade" });
    expect([...r5.porDist.values()].every((c) => c.v === null && c.st === "b" && c.motivo.length > 10)).toBe(true);
  });
});

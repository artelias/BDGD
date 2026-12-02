// Cubo territorial (NUC-25/26, base local) com fixtures SINTÉTICAS (não são dados BDGD).
import { describe, expect, it } from "vitest";
import {
  distsTerritoriais, ehTecnico, lacunasVinculo, mesclarTerritorial, opcoesCoerentes, planoUniversal, resolverPlano, UNIVERSAL_VAZIO,
  type ConceitoTerritorialArquivo, type FiltroUniversal, type IndiceTerritorial, type RelacoesDist,
} from "@/lib/filtros-universais";
import type { ConceitoData, ConceitosCatalogo, TotalAtivoRow } from "@/lib/types";

const U = (p: Partial<FiltroUniversal>): FiltroUniversal => ({ ...UNIVERSAL_VAZIO, ...p });
const DIMS = ["sub", "ctmt", "conj", "municipio", "area", "tipo", "fases"];

// DIST 1: alimentador C2 aparece em registros com SUB S1 e S2 (o vínculo é o de cada registro, não o cadastro CTMT.SUB);
// o transformador de medida (575, EQTRM) não tem SUB/CTMT/CONJ/MUN/ARE_LOC: tudo "NA"
const d1: ConceitoTerritorialArquivo = {
  id: "transformadores", dist: 1, medidas: ["quantidade", "potencia_kva"],
  valores: { sub: ["1:S1", "1:S2", "1:NA"], ctmt: ["1:C1", "1:C2", "1:NA"], conj: ["1:J1", "1:NA"], municipio: ["100", "200", "NA"], area: ["UB", "NU", "NA"], tipo: ["565", "575"], fases: ["ABC", "A"] },
  rotulos: { sub: { "1:S1": "SE UM", "1:S2": "SE DOIS" } },
  cubos: { territorial: { dims: DIMS, entidades: ["EQTRMT", "EQTRM"], rows: [
    // sub, ctmt, conj, mun, area, tipo, fases, quantidade, potência
    [0, 0, 0, 0, 0, 0, 0, 60, 600],
    [0, 0, 0, 0, 1, 0, 1, 40, 200],
    [1, 1, 0, 1, 0, 0, 0, 30, 300],
    [0, 1, 0, 0, 0, 0, 0, 5, 50],
    [2, 2, 1, 2, 2, 1, 0, 7, -1],
  ] } },
};
// DIST 2: 10 de 100 transformadores sem alimentador informado
const d2: ConceitoTerritorialArquivo = {
  id: "transformadores", dist: 2, medidas: ["quantidade", "potencia_kva"],
  valores: { sub: ["2:S9"], ctmt: ["2:SEM_CODIGO", "2:C9"], conj: ["2:J9"], municipio: ["100"], area: ["UB"], tipo: ["565"], fases: ["ABC"] },
  rotulos: {},
  cubos: { territorial: { dims: DIMS, entidades: ["EQTRMT"], rows: [[0, 1, 0, 0, 0, 0, 0, 90, 900], [0, 0, 0, 0, 0, 0, 0, 10, 100]] } },
};
const cdT = mesclarTerritorial([d1, d2])!;

const indice: IndiceTerritorial = {
  versao: "t", data_base: "2025-12-31", fonte: "t", bytes: 0,
  conceitos: { transformadores: { dims: DIMS, dists: [1, 2] } },
  municipios: { "100": [1, 2], "200": [1] }, rotulos_municipio: {},
};
// cubos nacionais do mesmo conceito (município sozinho continua nacional)
const cat = {
  versao: "t", medidas: { quantidade: { rotulo: "Quantidade", unidade: "itens" }, potencia_kva: { rotulo: "Potência", unidade: "kVA" } },
  dimensoes: { tipo: { rotulo: "Tipo patrimonial (TUC)" }, fases: { rotulo: "Fases de conexão" }, area: { rotulo: "Localização" }, municipio: { rotulo: "Município" }, classe_tensao: { rotulo: "Classe de tensão" } },
  conceitos: { transformadores: { nome: "Transformadores", descricao: "", entidades: ["EQTRMT", "EQTRM"], medidas: ["quantidade", "potencia_kva"], categoria: "tipo",
    cubos: { principal: ["tipo", "fases", "area", "classe_tensao"], municipio: ["municipio", "tipo"] } } },
  ativos: [
    { id: "trafo_dist", nome: "Transformadores de distribuição", conceito: "transformadores", filtro: { tipo: ["565"] }, medida: "quantidade", medidas_extra: ["potencia_kva"], familia: "T", resumo: "", explicacao: "", tecnico: "" },
    { id: "trafo_medida", nome: "Transformadores de medida", conceito: "transformadores", filtro: { tipo: ["575"] }, medida: "quantidade", familia: "M", resumo: "", explicacao: "", tecnico: "" },
  ],
  kpis_padrao: [], menu: [],
} as unknown as ConceitosCatalogo;
const [trafo, medida] = cat.ativos;
const plano = (u: FiltroUniversal, individual = {}, a = trafo, m: "quantidade" | "potencia_kva" = "quantidade", territorial: IndiceTerritorial | null = indice) =>
  planoUniversal(u, { cat, conceito: a.conceito, base: { filtro: { ...a.filtro } }, individual, medida: m, nomeAtivo: a.nome, territorial });
const ok = (dist: number, v: number): TotalAtivoRow => [dist, v, "a", ""];
const tot565: TotalAtivoRow[] = [ok(1, 135), ok(2, 100)];
const resolver = (u: FiltroUniversal, individual = {}, a = trafo, totais = tot565, m: "quantidade" | "potencia_kva" = "quantidade") =>
  resolverPlano(plano(u, individual, a, m), u, { dists: [1, 2], medida: m, cdTerr: cdT, distsTerr: distsTerritoriais(u, indice), totais });

describe("mesclagem dos arquivos por DIST", () => {
  it("recoloca a DIST, reindexa valores e preserva somas", () => {
    expect(cdT.cubos.territorial.rows).toHaveLength(7);
    expect(cdT.cubos.territorial.rows.every((r) => r[0] === 1 || r[0] === 2)).toBe(true);
    expect(cdT.valores.municipio).toEqual(["100", "200", "NA"]);
    expect(cdT.valores.ctmt).toContain("2:C9");
    const soma = cdT.cubos.territorial.rows.reduce((x, r) => x + (r[DIMS.length + 1] as number), 0);
    expect(soma).toBe(60 + 40 + 30 + 5 + 7 + 90 + 10);
    expect(cdT.rotulos.sub["1:S1"]).toBe("SE UM");
  });
  it("recusa arquivos com dimensões diferentes e devolve null sem arquivos", () => {
    expect(mesclarTerritorial([])).toBeNull();
    const torto = { ...d2, cubos: { territorial: { ...d2.cubos.territorial, dims: [...DIMS].reverse() } } };
    expect(() => mesclarTerritorial([d1, torto])).toThrow(/dimensões divergentes/);
  });
  it("códigos técnicos também na forma <dist>:<chave>", () => {
    expect(ehTecnico("2:SEM_CODIGO")).toBe(true);
    expect(ehTecnico("NA")).toBe(true);
    expect(ehTecnico("1:S1")).toBe(false);
    expect(ehTecnico("100")).toBe(false);
  });
});

describe("plano com o cubo territorial", () => {
  it("infraestrutura cruzada, município + localização e característica do ativo usam o cubo territorial", () => {
    expect(plano(U({ sub: ["1:S1"], ctmt: ["1:C2"] })).tipo).toBe("territorial");
    expect(plano(U({ municipio: ["100"], area: ["UB"] })).tipo).toBe("territorial");
    expect(plano(U({ sub: ["1:S1"] }), { fases: ["ABC"] }).tipo).toBe("territorial");
  });
  it("município ou localização sozinhos continuam nos cubos nacionais (mesma fonte de antes)", () => {
    expect(plano(U({ municipio: ["100"] })).tipo).toBe("cubo");
    expect(plano(U({ area: ["UB"] }), { classe_tensao: ["X"] }).tipo).toBe("cubo");
  });
  it("característica fora do cubo territorial fica indisponível com motivo", () => {
    const p = plano(U({ sub: ["1:S1"] }), { classe_tensao: ["X"] });
    expect(p.tipo).toBe("indisponivel");
    expect(p.tipo === "indisponivel" && p.motivo).toMatch(/classe de tensão fica sem fonte exata/);
  });
  it("filtros contraditórios não viram número", () => {
    expect(plano(U({ sub: ["1:S1"], area: ["UB"] }), { area: ["NU"] }).tipo).toBe("indisponivel");
  });
  it("sem índice territorial, volta às regras anteriores (inventário/indisponível)", () => {
    expect(plano(U({ sub: ["1:S1"], ctmt: ["1:C2"] }), {}, trafo, "quantidade", null).tipo).toBe("indisponivel");
  });
});

describe("resolução no cubo territorial", () => {
  it("subestação × alimentador pelo vínculo de cada registro", () => {
    const r = resolver(U({ sub: ["1:S1"], ctmt: ["1:C2"] }));
    expect(r.porDist.get(1)).toMatchObject({ v: 5, st: "a" });
    expect(r.porDist.get(2)).toMatchObject({ v: null, st: "x" });   // fora do recorte, não é zero nem N/D
  });
  it("município + subestação + localização + filtro do ativo = interseção exata", () => {
    const r = resolver(U({ municipio: ["100"], area: ["UB"], sub: ["1:S1"] }), { fases: ["ABC"] });
    expect(r.porDist.get(1)).toMatchObject({ v: 65, st: "a" });
    const pot = resolver(U({ municipio: ["100"], area: ["UB"], sub: ["1:S1"] }), { fases: ["ABC"] }, trafo, tot565, "potencia_kva");
    expect(pot.porDist.get(1)).toMatchObject({ v: 650, st: "a" });
  });
  it("recorte válido sem itens é zero (ativo existe na DIST, nenhum no elemento)", () => {
    const r = resolver(U({ municipio: ["200"], area: ["NU"] }));
    expect(r.porDist.get(1)).toMatchObject({ v: 0, st: "a" });
  });
  it("ativo sem o campo de vínculo fica indisponível, nunca zero", () => {
    const r = resolver(U({ sub: ["1:S1"] }), {}, medida, [ok(1, 7)]);
    expect(r.porDist.get(1)?.v).toBeNull();
    expect(r.porDist.get(1)?.st).toBe("b");
    expect(r.porDist.get(1)?.motivo).toMatch(/não identifica subestação \(SUB\)/);
  });
  it("registros sem código entram como alerta com a fração excluída", () => {
    const r = resolver(U({ ctmt: ["2:C9"] }));
    expect(r.porDist.get(2)).toMatchObject({ v: 90, st: "l" });
    expect(r.porDist.get(2)?.motivo).toMatch(/10% sem alimentador identificável \(CTMT\)/);
  });
  it("N/D oficial da medida continua N/D no recorte", () => {
    const r = resolver(U({ sub: ["1:S1"] }), {}, trafo, [[1, null, "b", "potência bloqueada"], ok(2, 1000)], "potencia_kva");
    expect(r.porDist.get(1)).toMatchObject({ v: null, st: "b", motivo: "potência bloqueada" });
  });
  it("localização + característica fora dos cubos nacionais, sem DISTs delimitadas: indisponível, nunca carregando", () => {
    const u = U({ area: ["UB"] });
    expect(plano(u, { fases: ["ABC"] }).tipo).toBe("cubo");   // aqui o cubo nacional tem localização + fases
    const pop = { filtro: { tipo: ["565"], fases: ["ABC"] } };
    const p = { tipo: "territorial" as const, recorte: { filtro: { ...pop.filtro, area: ["UB"] } }, base: { filtro: { tipo: ["565"] } }, populacao: pop, dims: ["tipo", "fases", "area"], geo: ["area" as const] };
    const r = resolverPlano(p, u, { dists: [1, 2], medida: "quantidade", cdTerr: null, distsTerr: distsTerritoriais(u, indice), totais: tot565 });
    expect(r.porDist.get(1)).toMatchObject({ v: null, st: "b" });
    expect(r.porDist.get(1)?.motivo).toMatch(/escolha também um município/);
  });
  it("cubo ainda não carregado não mostra número", () => {
    const u = U({ sub: ["1:S1"], ctmt: ["1:C1"] });
    const r = resolverPlano(plano(u), u, { dists: [1, 2], medida: "quantidade", cdTerr: null, distsTerr: distsTerritoriais(u, indice), totais: tot565 });
    expect(r.porDist.get(1)).toMatchObject({ v: null, st: "e" });
  });
});

describe("guarda de vínculo também nos cubos nacionais", () => {
  const nac: ConceitoData = {
    id: "transformadores", medidas: ["quantidade"],
    valores: { tipo: ["565", "575"], fases: ["ABC"], area: ["UB", "NU", "NA"], classe_tensao: ["X"] },
    rotulos: {},
    cubos: { principal: { dims: ["tipo", "fases", "area", "classe_tensao"], entidades: ["EQTRMT", "EQTRM"], rows: [[1, 0, 0, 0, 0, 80], [1, 0, 0, 1, 0, 20], [1, 1, 0, 2, 0, 7]] } },
  };
  it("localização inexistente para o ativo (EQTRM) deixa de virar zero", () => {
    const u = U({ area: ["UB"] });
    const r = resolverPlano(plano(u, {}, medida, "quantidade", null), u, { dists: [1], medida: "quantidade", cd: nac, totais: [ok(1, 7)] });
    expect(r.porDist.get(1)).toMatchObject({ v: null, st: "b" });
  });
  it("lacunas por DIST medem a fração sem código na população", () => {
    const l = lacunasVinculo(nac, "principal", { filtro: {} }, ["area"], "quantidade");
    expect(l.get(1)).toEqual([{ dim: "area", sem: 7, total: 107 }]);
  });
});

describe("relações entre filtros e alcance por DIST", () => {
  const rel: RelacoesDist = {
    dist: 1, valores: { sub: ["1:NA", "1:S1", "1:S2"], ctmt: ["1:C1", "1:C2", "1:NA"], conj: ["1:J1", "1:NA"], municipio: ["100", "200", "NA"] },
    tuplas: [[1, 0, 0, 0], [2, 1, 0, 1], [1, 1, 0, 0], [0, 2, 1, 2]],
  };
  it("opções compatíveis com as demais seleções, sem códigos técnicos", () => {
    const livre = opcoesCoerentes([rel], UNIVERSAL_VAZIO);
    expect([...livre.sub].sort()).toEqual(["1:S1", "1:S2"]);
    const m200 = opcoesCoerentes([rel], U({ municipio: ["200"] }));
    expect([...m200.sub]).toEqual(["1:S2"]);
    expect([...m200.ctmt]).toEqual(["1:C2"]);
    const s1 = opcoesCoerentes([rel], U({ sub: ["1:S1"] }));
    expect([...s1.ctmt].sort()).toEqual(["1:C1", "1:C2"]);
    expect([...s1.municipio]).toEqual(["100"]);
    // a própria dimensão não se restringe: continua mostrando as alternativas
    expect([...s1.sub].sort()).toEqual(["1:S1", "1:S2"]);
  });
  it("DISTs do recorte: interseção entre infraestrutura e município", () => {
    expect(distsTerritoriais(U({ municipio: ["100"] }), indice)).toEqual(new Set([1, 2]));
    expect(distsTerritoriais(U({ municipio: ["200"], sub: ["2:S9"] }), indice)).toEqual(new Set());
    expect(distsTerritoriais(U({ area: ["UB"] }), indice)).toBeNull();
  });
});

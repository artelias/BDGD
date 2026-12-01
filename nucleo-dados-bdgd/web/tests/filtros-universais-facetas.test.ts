// A1/A2 com recorte universal (NUC-26): facetas DDA com vários códigos por dimensão.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { distribution, distributionMulti, facetValue, facetValueMulti } from "@/lib/facets";
import type { FacetData } from "@/lib/types";

// fixture SINTÉTICA: quantidade = contagem distinta (não aditiva); quantidade_registros = aditiva
const spec = { quantidade: { unidade: "itens", rollup: false, disjunta: false, cobertura: "", status: "a" as const }, quantidade_registros: { unidade: "itens", rollup: true, disjunta: true, cobertura: "", status: "a" as const } };
const data: FacetData = {
  entidade: "UCBT", descricoes: { ARE_LOC: { UB: "Urbano", NU: "Não Urbano" }, CLAS: { RE: "Residencial", CO: "Comercial" }, MUN: { "1": "Alfa", "2": "Beta" } }, atributos: {}, motivos: {},
  facets: [
    { id: "ARE_LOC", dims: ["ARE_LOC"], metricas: spec }, { id: "CLAS", dims: ["CLAS"], metricas: spec }, { id: "MUN", dims: ["MUN"], metricas: spec },
    { id: "ARE_LOC+CLAS", dims: ["ARE_LOC", "CLAS"], metricas: spec },
  ],
  rows: {
    ARE_LOC: [[1, ["UB"], { quantidade: 90, quantidade_registros: 100 }, { quantidade: "a", quantidade_registros: "a" }], [1, ["NU"], { quantidade: 40, quantidade_registros: 41 }, { quantidade: "a", quantidade_registros: "a" }],
      [2, ["UB"], { quantidade: null, quantidade_registros: 7 }, { quantidade: "b", quantidade_registros: "a" }]],
    "ARE_LOC+CLAS": [
      [1, ["UB", "RE"], { quantidade: 70, quantidade_registros: 75 }, { quantidade: "a", quantidade_registros: "a" }], [1, ["UB", "CO"], { quantidade: 20, quantidade_registros: 25 }, { quantidade: "a", quantidade_registros: "a" }],
      [1, ["NU", "RE"], { quantidade: 40, quantidade_registros: 41 }, { quantidade: "a", quantidade_registros: "a" }],
      [2, ["UB", "RE"], { quantidade: null, quantidade_registros: 7 }, { quantidade: "b", quantidade_registros: "a" }]],
    MUN: [[1, ["1"], { quantidade: 60, quantidade_registros: 61 }, { quantidade: "l", quantidade_registros: "a" }], [1, ["2"], { quantidade: 70, quantidade_registros: 80 }, { quantidade: "a", quantidade_registros: "a" }]],
    CLAS: [],
  },
};
const D = new Set([1, 2]);

describe("distribuição com recorte universal nas facetas", () => {
  it("um código por dimensão: igual à distribuição condicionada existente", () => {
    const a = distributionMulti(data, "CLAS", "quantidade", D, { ARE_LOC: ["UB"] });
    const b = distribution(data, "CLAS", "quantidade", D, { ARE_LOC: "UB" });
    expect(a.status).toBe("ok");
    expect(a.categories.map((c) => [c.code, c.v, c.n, c.nd])).toEqual([["RE", 70, 1, 1], ["CO", 20, 1, 0]]);
    expect(b.categories.map((c) => [c.code, c.v])).toEqual([["RE", 70], ["CO", 20]]);
  });
  it("vários códigos só somam em medida aditiva; contagem distinta fica 'não aditiva'", () => {
    expect(distributionMulti(data, "CLAS", "quantidade", D, { ARE_LOC: ["UB", "NU"] }).status).toBe("metrica_nao_aditiva");
    const r = distributionMulti(data, "CLAS", "quantidade_registros", D, { ARE_LOC: ["UB", "NU"] });
    expect(r.categories.find((c) => c.code === "RE")!.v).toBe(75 + 41 + 7);
  });
  it("atributo analisado igual à dimensão universal: só as categorias escolhidas", () => {
    const r = distributionMulti(data, "ARE_LOC", "quantidade", D, { ARE_LOC: ["NU"] });
    expect(r.categories.map((c) => c.code)).toEqual(["NU"]);
  });
  it("sem cubo com todas as dimensões: combinação não suportada (nenhuma estimativa)", () => {
    expect(distributionMulti(data, "CLAS", "quantidade", D, { MUN: ["1"] }).status).toBe("combinacao_nao_suportada");
  });
  it("valor do recorte: um município com alerta; dois municípios na contagem distinta é recusado", () => {
    const um = facetValueMulti(data, { MUN: ["1"] }, "quantidade", D);
    expect(um).toMatchObject({ status: "ok", v: 60, n: 1, alerta: 1 });
    expect(facetValueMulti(data, { MUN: ["1", "2"] }, "quantidade", D).status).toBe("metrica_nao_aditiva");
    expect(facetValueMulti(data, { MUN: ["1", "2"] }, "quantidade_registros", D)).toMatchObject({ status: "ok", v: 141 });
    expect(facetValueMulti(data, { ARE_LOC: ["UB"] }, "quantidade", D)).toMatchObject({ v: 90, n: 1, nd: 1 });
    expect(facetValue(data, { ARE_LOC: "UB" }, "quantidade", D)).toMatchObject({ v: 90, n: 1, nd: 1 });
  });
});

describe("facetas versionadas (UCBT): localização e município", () => {
  const ucbt = JSON.parse(readFileSync(resolve(__dirname, "../public/data/2025-12-31/facetas/UCBT.json"), "utf8")) as FacetData;
  const dists = new Set(ucbt.rows["UCBT.ARE_LOC"].map((r) => r[0]));
  it("ARE_LOC × CLAS_SUB com UB reproduz a linha UB do cubo ARE_LOC (medida aditiva de registros)", () => {
    const porClasse = distributionMulti(ucbt, "CLAS_SUB", "quantidade_registros", dists, { ARE_LOC: ["UB"] });
    expect(porClasse.status).toBe("ok");
    const soma = porClasse.categories.reduce((x, c) => x + (c.v ?? 0), 0);
    const ub = facetValueMulti(ucbt, { ARE_LOC: ["UB"] }, "quantidade_registros", dists);
    expect(ub.status).toBe("ok");
    expect(soma).toBe(ub.v);
  });
  it("A1 sem cubo com MUN (ex.: CLAS_SUB × MUN) não gera número", () => {
    expect(distributionMulti(ucbt, "CLAS_SUB", "quantidade", dists, { MUN: ["1200401"] }).status).toBe("combinacao_nao_suportada");
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANO_DESTAQUES, linhasDestaques, ordemNoGrupo } from "@/components/confiabilidade/DestaquesEmpresa";
import { indexar, razao, type ClustersProduto, type ConjuntosCluster } from "@/lib/confiabilidade/clusters";

/** NUC-41: a tela de destaques por empresa × grupo apresenta o produto publicado (clusters.json → destaques) sem recalcular a escolha. */
const dir = new URL("../public/data/confiabilidade/clusters/", import.meta.url);
const ler = <T>(nome: string): T => JSON.parse(readFileSync(new URL(nome, dir), "utf8")) as T;
const P = ler<ClustersProduto>("clusters.json");
const idx = indexar(ler<ConjuntosCluster>("conjuntos.json"));
const elegiveis = [...idx.values()].filter((l) => l.ano === ANO_DESTAQUES && typeof l.cl === "number" && l.cl > 0 && l.des);

describe("Destaques por empresa × grupo (NUC-41)", () => {
  it("cada par empresa × grupo tem um destaque de DEC e um de FEC, sem perder registros do produto", () => {
    const linhas = linhasDestaques(P.destaques);
    expect(linhas.length * 2).toBe(P.destaques.length);
    expect(new Set(linhas.map((l) => `${l.cl}:${l.dist}`)).size).toBe(linhas.length);
  });

  it("valor, limite e contagem exibidos batem com conjuntos.json, e o destaque é o mínimo da empresa no grupo", () => {
    for (const d of P.destaques) {
      const k = d.medida === "dec_lim" ? "dec" : "fec", lim = k === "dec" ? "ld" : "lf";
      const l = idx.get(`${d.dist}:${d.c}:${ANO_DESTAQUES}`);
      expect(l, `${d.cl}/${d.dist}/${d.c}`).toBeDefined();
      expect(l!.cl).toBe(d.cl);
      expect(l!.des).toBe(true);
      expect(razao(l![k], l![lim])).toBeCloseTo(d.valor, 4);
      const daEmpresa = elegiveis.filter((x) => x.cl === d.cl && x.dist === d.dist);
      expect(daEmpresa.length).toBe(d.conjuntos_da_empresa_no_grupo);
      expect(Math.min(...daEmpresa.map((x) => razao(x[k], x[lim])!))).toBeCloseTo(d.valor, 4);
    }
  });

  it("posição no grupo: 1º = menor razão, empates na melhor posição", () => {
    expect(ordemNoGrupo([0.5, 0.2, 0.9], 0.2)).toBe(1);
    expect(ordemNoGrupo([0.5, 0.2, 0.9, 0.2], 0.5)).toBe(3);
    expect(ordemNoGrupo([0.5, 0.2, 0.2], 0.2)).toBe(1);
    const g = P.destaques[0], k = g.medida === "dec_lim" ? "dec" : "fec";
    const rz = elegiveis.filter((x) => x.cl === g.cl).map((x) => razao(x[k], x[k === "dec" ? "ld" : "lf"])!);
    const ord = ordemNoGrupo(rz, g.valor);
    expect(ord).toBeGreaterThanOrEqual(1);
    expect(ord).toBeLessThanOrEqual(rz.length);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { lerPrecosDistribuicao } from "../src/lib/precos-distribuicao";

const arquivo = resolve(__dirname, "../public/data/2025-12-31/inteligencia-patrimonial/precos-seop-pa-2024.csv");
const carregar = () => lerPrecosDistribuicao(readFileSync(arquivo, "utf8"));

describe("NUC-55 — planilha oficial SEOP/PA, outubro 2024 (sem BDI)", () => {
  it("contém 11 referências não monetizadas na BDGD, com fonte documental e escopo orçamentário", () => {
    const rows = carregar();
    expect(rows).toHaveLength(18);
    expect(rows.filter(x => x.categoria === "postes")).toHaveLength(7);
    expect(rows.filter(x => x.categoria === "trafo_dist")).toHaveLength(5);
    expect(rows.filter(x => x.categoria === "protecoes")).toHaveLength(1);
    expect(rows.filter(x => x.categoria === "conjuntos_aereos")).toHaveLength(5);
    for (const x of rows) {
      expect(x.mesBase).toBe("2024-10");
      expect(x.unidade).toBe("un");
      expect(x.fonte).toContain("SEOP/PA");
      expect(x.escopo).toContain("sem BDI");
      expect(x.url).toContain("seop.pa.gov.br");
      expect(x.url).toContain("#page=23");
      expect(x.origem).toMatch(/item 001\.19\.07\.\d+/);
      expect(x.limitacoes).toContain("BDGD");
      expect(x.preco).toBeGreaterThan(0);
    }
  });

  it("mantém o preço da fonte por item e não soma preço unitário de composição com peças isoladas", () => {
    const rows = carregar();
    const fonte = (id: string) => rows.find(x => x.origem.includes("código " + id));
    expect(fonte("171029")?.preco).toBe(1781.10);
    expect(fonte("171033")?.preco).toBe(2134.86);
    expect(fonte("170356")?.preco).toBe(25403.57);
    expect(fonte("170693")?.preco).toBe(52356.24);
    expect(fonte("170693")?.categoria).toBe("conjuntos_aereos");
    expect(fonte("170693")?.limitacoes).toContain("não somar");
  });

  it("não altera o catálogo legado, que continua com 22 compras e propostas", () => {
    const antigo = resolve(__dirname, "../public/data/2025-12-31/inteligencia-patrimonial/precos-distribuicao.csv");
    expect(lerPrecosDistribuicao(readFileSync(antigo, "utf8"))).toHaveLength(22);
    expect(carregar().length + 22).toBe(40);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { lerPrecosDistribuicao } from "../src/lib/precos-distribuicao";

const arquivo = resolve(__dirname, "../public/data/2025-12-31/inteligencia-patrimonial/precos-distribuicao.csv");
const precos = () => lerPrecosDistribuicao(readFileSync(arquivo, "utf8"));

describe("NUC-61 — consulta documental de preços de distribuição", () => {
  it("preserva as 22 referências, sem imputação de preços nem equivalência automática", () => {
    const items = precos();
    expect(items).toHaveLength(22);
    expect(items.filter(x=>x.categoria === "postes")).toHaveLength(7);
    expect(items.filter(x=>x.categoria === "trafo_dist")).toHaveLength(14);
    expect(items.filter(x=>x.categoria === "condutores")).toHaveLength(1);
    expect(items.every(x=>x.preco>0 && Number.isFinite(x.preco))).toBe(true);
    expect(items.every(x=>x.url.startsWith("https://") && x.limitacoes.length>10)).toBe(true);
  });

  it("não mistura fornecimento, instalado, metro e unidade", () => {
    const items = precos();
    expect(items.some(x => x.unidade === "m" && x.categoria === "condutores")).toBe(true);
    expect(items.some(x => x.unidade === "un" && x.escopo.includes("fornecimento"))).toBe(true);
    expect(items.some(x => x.escopo === "poste instalado")).toBe(true);
    const preco = items.find(x => x.categoria === "trafo_dist" && x.preco === 15525);
    expect(preco?.descricao).toContain("75 kVA");
  });

  it("lê campos entre aspas, inclusive separadores internos e aspas escapadas", () => {
    const header = "fonte;regiao;categoria;descricao;escopo;mes_base;unidade;preco_unitario_brl;origem;url;limitacoes";
    const dado = 'Origem;PB;postes;"Poste; ""modelo A""";fornecimento;2025-03;un;1300,25;item 3;https://example.com/doc.pdf;"Não extrapolar; verificar fonte"';
    const v = lerPrecosDistribuicao(header+"\n"+dado);
    expect(v).toHaveLength(1);
    expect(v[0].descricao).toBe('Poste; "modelo A"');
    expect(v[0].preco).toBe(1300.25);
    expect(v[0].limitacoes).toBe("Não extrapolar; verificar fonte");
  });

  it("rejeita registro sem documento, preço e unidade válida", () => {
    const csv = readFileSync(arquivo, "utf8");
    expect(()=>lerPrecosDistribuicao(csv.replace("3350,00", "0,00"))).toThrow();
    expect(()=>lerPrecosDistribuicao(csv.replace("3350,00", "preço indisponível"))).toThrow();
    expect(()=>lerPrecosDistribuicao(csv.replace("https://www-storage", "javascript://www-storage"))).toThrow();
  });
});

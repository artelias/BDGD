import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = resolve(__dirname, "../public/data/2025-12-31/inteligencia-patrimonial/brr-divulgada.json");
type Reg = {
  dist: number; empresa: string; brr_liquida_milhoes: number; ultima_revisao: string;
  proxima_revisao: string; brr_bruta_milhoes: number | null; brr_bruta_fonte: string | null;
  fonte: string; moeda: string; unidade: string; consultado_em: string;
};
const rows = (): Reg[] => JSON.parse(readFileSync(src, "utf8"));

describe("NUC-57 — BRR líquida divulgada no RI da Energisa", () => {
  it("registra as 9 distribuidoras sem dupla contagem ou imputação", () => {
    const data = rows();
    expect(data).toHaveLength(9);
    expect(new Set(data.map(x=>x.dist)).size).toBe(9);
    expect(data.every(x=>x.brr_liquida_milhoes>0 && Number.isFinite(x.brr_liquida_milhoes))).toBe(true);
    expect(data.map(x=>x.brr_liquida_milhoes)).toEqual([...data.map(x=>x.brr_liquida_milhoes)].sort((a,b)=>b-a));
    expect(data.every(x=>x.moeda==="BRL" && x.unidade==="milhoes_de_reais")).toBe(true);
    expect(data.every(x=>x.fonte==="https://ri.energisa.com.br/a-energisa/areas-de-atuacao-2/")).toBe(true);
  });
  it("exporta o CSV estático da BRR, com nove empresas, fonte e data da revisão, sem cálculos no browser", () => {
    const csv = readFileSync(resolve(__dirname, "../public/data/2025-12-31/inteligencia-patrimonial/brr-divulgada.csv"), "utf8").replace(/^\\uFEFF/, "");
    const linhas = csv.trim().split(/\\r?\\n/).map(s => s.split(";"));
    expect(linhas).toHaveLength(10);
    expect(linhas[0]).toEqual(["empresa","dist","brr_liquida_milhoes_brl","ultima_revisao","proxima_revisao","fonte","consultado_em","brr_bruta_milhoes_brl","fonte_bruta","observacao"]);
    expect(linhas.slice(1).every(c => c.length === 10)).toBe(true);
    const brr = rows();
    for (let i = 0; i < brr.length; i++) {
      const row = linhas[i + 1], item = brr[i];
      expect(row[0]).toBe(item.empresa);
      expect(Number(row[1])).toBe(item.dist);
      expect(Number(row[2].replace(",", "."))).toBe(item.brr_liquida_milhoes);
      expect(row[3]).toBe(item.ultima_revisao);
      expect(row[5]).toBe(item.fonte);
    }
    const epb = linhas.slice(1).find(x => x[0] === "EPB");
    expect(epb?.[7]).toBe("5023,691");
  });

  it("não confunde valores de data-base heterogênea nem os R$ mil do documento original", () => {
    const data = rows();
    expect(new Set(data.map(x=>x.ultima_revisao.slice(0,4)))).toEqual(new Set(["2023","2025","2026"]));
    const epb = data.find(x=>x.empresa==="EPB");
    expect(epb?.dist).toBe(6600);
    expect(epb?.brr_liquida_milhoes).toBe(3018.9);
    expect(epb?.brr_bruta_milhoes).toBe(5023.691);
    expect(epb?.brr_bruta_fonte).toContain("mziq.com");
    expect(data.filter(x=>x.brr_bruta_milhoes!==null)).toHaveLength(1);
    expect(data.every(x=>x.consultado_em==="2026-12-03")).toBe(true);
    expect(data.every(x=>!Object.keys(x).some(k=>k==="subtotal_bdgd" || k==="preco_unitario"))).toBe(true);
  });
});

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

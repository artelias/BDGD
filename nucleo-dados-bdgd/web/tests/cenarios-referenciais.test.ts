import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { lerPrecosDistribuicao } from "../src/lib/precos-distribuicao";
import { lerCenariosReferenciais } from "../src/lib/cenarios-referenciais";

const base = resolve(__dirname, "../public/data/2025-12-31/inteligencia-patrimonial");
const raw = () => JSON.parse(readFileSync(resolve(base, "cenarios-referenciais.json"),"utf8"));
const produto = () => lerCenariosReferenciais(raw());

describe("NUC-61 — cenários de referência calculados OFFLINE, sem misturar escopos", () => {
  it("mantém 40 fontes e 240 subtotais, com quantidades fixas e IDs únicos", () => {
    const doc = produto();
    expect(doc.quantidades).toEqual([1,5,10,25,50,100]);
    expect(doc.referencias).toHaveLength(40);
    expect(new Set(doc.referencias.map(r=>r.id)).size).toBe(40);
    expect(doc.referencias.filter(r=>r.classe_fonte==="compras")).toHaveLength(22);
    expect(doc.referencias.filter(r=>r.classe_fonte==="orcamento")).toHaveLength(18);
    expect(doc.referencias.reduce((a,x)=>a+Object.keys(x.subtotais_centavos).length,0)).toBe(240);
    expect(doc.nota).toContain("Não são investimento efetivo");
  });
  it("compara cada preço e seu subtotal com os CSVs originais, em centavos exatos", () => {
    const fontes = [
      ["compras","precos-distribuicao.csv"],
      ["orcamento","precos-seop-pa-2024.csv"]
    ] as const;
    const doc = produto();
    for (const [classe, file] of fontes) {
      const rows = lerPrecosDistribuicao(readFileSync(resolve(base,file),"utf8"));
      const precos = doc.referencias.filter(x=>x.classe_fonte===classe);
      expect(precos).toHaveLength(rows.length);
      rows.forEach((x,i)=>{
        const r=precos[i];
        expect(r.id).toBe(classe+"-"+String(i+1).padStart(3,"0"));
        expect(r.categoria).toBe(x.categoria);
        expect(r.escopo).toBe(x.escopo);
        expect(r.mes_base).toBe(x.mesBase);
        expect(r.descricao).toBe(x.descricao);
        expect(r.url).toBe(x.url);
        expect(r.unidade).toBe(x.unidade);
        expect(r.preco_unitario_centavos).toBe(Math.round(x.preco * 100));
        for (const q of doc.quantidades) {
          expect(r.subtotais_centavos[String(q)], r.id+" q="+q).toBe(Math.round(x.preco*100)*q);
          expect(Number.isSafeInteger(r.subtotais_centavos[String(q)])).toBe(true);
        }
      });
    }
  });
  it("reproduz o exemplo de 75 kVA do orçamento SEOP sem imposto ou desconto presumido", () => {
    const r=produto().referencias.find(x=>x.classe_fonte==="orcamento" && x.descricao.startsWith("Transformador · 75 kVA"));
    expect(r?.preco_unitario_centavos).toBe(2540357);
    expect(r?.subtotais_centavos["10"]).toBe(25403570);
    expect(r?.subtotais_centavos["25"]).toBe(63508925);
    expect(r?.url).toContain("seop.pa.gov.br");
    expect(r?.escopo).toContain("sem BDI");
  });
  it("recusa contrato inválido e valores monetários inseguros", () => {
    const data=raw();
    data.referencias[0].subtotais_centavos["25"]=Number.POSITIVE_INFINITY;
    expect(()=>lerCenariosReferenciais(data)).toThrow(/Subtotal documental inválido/);
    const d=raw();
    d.referencias[1].id=d.referencias[0].id;
    expect(()=>lerCenariosReferenciais(d)).toThrow(/Cenário documental inválido/);
    expect(()=>lerCenariosReferenciais({versao:"x"})).toThrow(/Contrato de cenários incompleto/);
  });
});

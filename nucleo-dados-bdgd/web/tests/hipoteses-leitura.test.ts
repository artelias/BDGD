import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatarPBruto, interpretarHipotese, ROTULOS_VEREDITO } from "@/lib/confiabilidade/hipoteses-leitura";
import type { Fatores, Hipotese } from "@/lib/confiabilidade/tipos";

const dados = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "confiabilidade", "fatores.json"), "utf8")) as Fatores;

describe("NUC-31: comunicação das hipóteses DEC/FEC", () => {
  it("apresenta todas as nove hipóteses do produto, sem alterar os vereditos", () => {
    expect(dados.hipoteses.map((h) => h.id)).toEqual(["H1", "H2", "H3", "H4", "H5", "H5b", "H6a", "H6b", "H7"]);
    for (const h of dados.hipoteses) {
      const l = interpretarHipotese(h, dados);
      expect(l.conclusao.length).toBeGreaterThan(65);
      expect(l.conclusao).not.toMatch(/IC 95%|bruta [+-]\d|p\s*[=<]/i);
      expect(l.rotulo).toBe(ROTULOS_VEREDITO[h.veredito]);
    }
  });
  it("H2 é compatível; p da correlação bruta não vira o p da hipótese composta", () => {
    const h = dados.hipoteses.find((h) => h.id === "H2")!;
    const l = interpretarHipotese(h, dados);
    expect(h.veredito).toBe("COMPATIVEL");
    expect(l.conclusao).toMatch(/maior duração/);
    expect(l.conclusao).toMatch(/não prova/);
    expect(l.alvo).toBe("dec");
    expect(l.associacao?.parcial).toBeCloseTo(0.1663);
    expect(l.associacao?.p).toBe(0);
    expect(l.decisaoH0).toMatch(/não disponível/);
  });
  it("H3, H5 e H7 continuam inconclusivas; H7 não recebe um valor-p alheio", () => {
    for (const id of ["H3", "H5", "H7"]) {
      const h = dados.hipoteses.find((h) => h.id === id)!;
      expect(h.veredito).toBe("INCONCLUSIVA");
      expect(interpretarHipotese(h, dados).conclusao).toMatch(/não|inconclusiv/i);
    }
    const h7 = interpretarHipotese(dados.hipoteses.find((h) => h.id === "H7")!, dados);
    expect(h7.associacao).toBeNull();
    expect(h7.metodo).toMatch(/2022 a 2023/);
  });
  it("p bruto com underflow não é apresentado como probabilidade zero", () => {
    expect(formatarPBruto(0)).toMatch(/limite de precisão/);
    expect(formatarPBruto(null)).toBe("Não disponível");
    expect(formatarPBruto(0.001)).toBe("0,001");
    expect(formatarPBruto(-1)).toBe("Não disponível");
  });
  it("nunca reaproveita uma conclusão fixa depois que o veredito muda", () => {
    const h = dados.hipoteses.find((h) => h.id === "H2")!;
    const modificado: Hipotese = { ...h, veredito: "INCONCLUSIVA" };
    const l = interpretarHipotese(modificado, dados);
    expect(l.rotulo).toBe("Resultado inconclusivo");
    expect(l.conclusao).toMatch(/não são suficientemente consistentes/);
    expect(l.conclusao).not.toMatch(/tenderam a registrar/);
  });
  it("fornece cópia segura para os quatro vereditos mesmo com hipótese nova", () => {
    for (const veredito of ["COMPATIVEL", "NAO_SUSTENTADA", "INCONCLUSIVA", "SEM_DADOS"] as const) {
      const l = interpretarHipotese({ ...dados.hipoteses[0], id: "OUTRA", veredito }, dados);
      expect(l.conclusao).toBeTruthy();
      expect(l.rotulo).toBeTruthy();
      expect(l.associacao).toBeNull();
    }
  });
});

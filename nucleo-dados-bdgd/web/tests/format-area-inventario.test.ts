import { describe, expect, it } from "vitest";
import { fmt, fmtAreaObjeto } from "../src/lib/format";

describe("NUC-65 — formatação independente para áreas de infraestrutura", () => {
  it("mantém a fração geodésica da área da SUB em metros quadrados", () => {
    expect(fmtAreaObjeto(36403.4, "m²")).toBe("36.403,4");
    expect(fmtAreaObjeto(396.3, "m²")).toBe("396,3");
  });

  it("mostra área de CONJ em km² sem arredondar valores positivos pequenos para zero", () => {
    expect(fmtAreaObjeto(6383.51, "km²")).toBe("6.383,51");
    expect(fmtAreaObjeto(0.000001, "km²")).toBe("0,000001");
  });

  it("distingue área realmente zero de ausência ou número inválido", () => {
    expect(fmtAreaObjeto(0, "m²")).toBe("0");
    expect(fmtAreaObjeto(null, "m²")).toBe("N/D");
    expect(fmtAreaObjeto(undefined, "km²")).toBe("N/D");
    expect(fmtAreaObjeto(Number.NaN, "km²")).toBe("N/D");
    expect(fmtAreaObjeto(Number.POSITIVE_INFINITY, "m²")).toBe("N/D");
  });

  it("não modifica a regra de contagem física inteira", () => {
    expect(fmt(12, "quantidade")).toBe("12");
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { percentil } from "@/lib/confiabilidade/clusters";

/** NUC-41: coerência da posição no grupo mostrada no Comparador (função `percentil` do front) com o produto Python. */
const dir = new URL("../public/data/confiabilidade/clusters/", import.meta.url);
const ler = <T>(nome: string): T => JSON.parse(readFileSync(new URL(nome, dir), "utf8")) as T;
type Linha = Array<number | string | boolean | null | string[]>;
interface Conjuntos { campos: string[]; linhas: Linha[] }
interface Ref { validada: boolean; dist?: number; c?: string; pct_dec_lim?: number; pct_fec_lim?: number; pct_dec_lim_2024?: number; pct_fec_lim_2024?: number }
const t = ler<Conjuntos>("conjuntos.json");
const p = ler<{ excelencia: Record<string, Ref> }>("clusters.json");
const ix = Object.fromEntries(t.campos.map((c, i) => [c, i]));
const get = (r: Linha, k: string) => r[ix[k]];
const razao = (r: Linha, k: "dec" | "fec") => Number(get(r, k)) / Number(get(r, k === "dec" ? "ld" : "lf"));

describe("DEC/FEC — percentil no grupo (front) coerente com o produto", () => {
  it("usa a distribuição empírica com empates na posição superior, como o pct_rank do Python", () => {
    for (const [v, esperado] of [[-1, 0], [0, 0.25], [1, 0.75], [2, 0.75], [3, 1], [4, 1]] as const) expect(percentil([0, 1, 1, 3], v)).toBe(esperado);
    expect(percentil([], 1)).toBe(0);
  });

  it("não depende da ordem de entrada nem altera o vetor recebido", () => {
    const vs = [3, 1, 0, 1];
    expect(percentil(vs, 1)).toBe(percentil([0, 1, 1, 3], 1));
    expect(vs).toEqual([3, 1, 0, 1]);
  });

  it("reproduz os percentis publicados da excelência de cada grupo a partir dos pares elegíveis", () => {
    const validadas = Object.entries(p.excelencia).filter(([, e]) => e.validada);
    expect(validadas.length).toBeGreaterThan(0);
    for (const [g, e] of validadas) {
      for (const [ano, sufixo] of [[2025, ""], [2024, "_2024"]] as const) {
        const pares = t.linhas.filter((r) => get(r, "cl") === Number(g) && get(r, "ano") === ano && get(r, "des") === true);
        const alvo = pares.find((r) => get(r, "dist") === e.dist && String(get(r, "c")) === String(e.c));
        expect(alvo, `${g}/${ano}: excelência entre os pares elegíveis`).toBeDefined();
        for (const k of ["dec", "fec"] as const) {
          const publicado = e[`pct_${k}_lim${sufixo}` as keyof Ref] as number;
          expect(percentil(pares.map((r) => razao(r, k)), razao(alvo!, k)), `${g}/${ano}/${k}`).toBeCloseTo(publicado, 4);
        }
      }
    }
  });
});

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agregar, agregarPorDist, distribuicao, type Recorte } from "../src/lib/cubo";
import { mesclarTerritorial, reduzirTerritorial, type ConceitoTerritorialArquivo } from "../src/lib/filtros-universais";

/* NUC-38: o cubo territorial reduzido (escopos grandes) responde EXATAMENTE como o completo para qualquer filtro/agrupamento
 * sobre as dimensões mantidas — inclusive nulos (N/D) e "não se aplica" (-1). Dados reais publicados. */
const T = resolve(__dirname, "../public/data/2025-12-31/territorial");
const ler = (c: string, d: number) => JSON.parse(readFileSync(resolve(T, c, `${d}.json`), "utf8")) as ConceitoTerritorialArquivo;
const real = existsSync(resolve(T, "transformadores", "7019.json"));
const DISTS = [7019, 26, 6600].filter((d) => existsSync(resolve(T, "transformadores", `${d}.json`)));

describe("reduzirTerritorial", () => {
  it("sintético: nulo contamina o grupo, -1 não soma nem gera N/D, grupo só com -1 continua -1", () => {
    const x = { id: "x", dist: 1, medidas: ["quantidade", "potencia_kva"], valores: { a: ["A", "B"], b: ["p", "q"] }, rotulos: {},
      cubos: { territorial: { dims: ["a", "b"], entidades: ["E"], rows: [[0, 0, 2, 10], [0, 1, 3, null], [1, 0, 4, -1], [1, 1, 1, -1]] } } } as unknown as ConceitoTerritorialArquivo;
    const r = reduzirTerritorial(x, ["a"]);
    const rows = Object.fromEntries(r.cubos.territorial.rows.map((row) => [r.valores.a[row[0] as number], row.slice(1)]));
    expect(rows.A).toEqual([5, null]);
    expect(rows.B).toEqual([5, -1]);
  });

  it.skipIf(!real)("dados reais: mesmos totais, por DIST e por categoria, que o cubo completo", () => {
    const completo = mesclarTerritorial(DISTS.map((d) => ler("transformadores", d)))!;
    const reduzido = mesclarTerritorial(DISTS.map((d) => reduzirTerritorial(ler("transformadores", d), ["sub", "tipo"])))!;
    expect(reduzido.cubos.territorial.dims).toEqual(["sub", "tipo"]);
    expect(reduzido.cubos.territorial.rows.length).toBeLessThan(completo.cubos.territorial.rows.length);
    for (const m of ["quantidade", "potencia_kva"] as const) {
      for (const r of [{ filtro: {} }, { filtro: { tipo: ["565"] } }] as Recorte[]) {
        expect(agregar(reduzido, r, m, null)?.v).toBeCloseTo(agregar(completo, r, m, null)!.v!, 6);
        const a = agregarPorDist(reduzido, r, m)!, b = agregarPorDist(completo, r, m)!;
        for (const [d, v] of b) { if (v === null) expect(a.get(d)).toBeNull(); else expect(a.get(d)).toBeCloseTo(v, 6); }
        const ca = distribuicao(reduzido, "sub", r, m, null)!.categorias, cb = distribuicao(completo, "sub", r, m, null)!.categorias;
        expect(ca.length).toBe(cb.length);
        const mb = new Map(cb.map((c) => [c.code, c.v]));
        for (const c of ca) { const v = mb.get(c.code); if (v === null || v === undefined) expect(c.v).toBe(v ?? null); else expect(c.v).toBeCloseTo(v, 6); }
      }
    }
  });
});

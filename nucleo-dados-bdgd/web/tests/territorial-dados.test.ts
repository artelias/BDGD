// Cubo territorial publicado (NUC-25/26): integridade e reconciliação com os cubos nacionais do MESMO pacote, em todas as DISTs.
// A reconciliação com o Parquet (SQL independente) roda na base local: docs/NUC-25-26-27/scripts-locais.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agregarPorDist } from "@/lib/cubo";
import { mesclarTerritorial, type ConceitoTerritorialArquivo, type IndiceTerritorial, type RelacoesDist } from "@/lib/filtros-universais";
import type { ConceitoData } from "@/lib/types";

const BASE = resolve(__dirname, "../public/data/2025-12-31");
const ler = <T,>(p: string): T => JSON.parse(readFileSync(resolve(BASE, p), "utf8")) as T;
const indice = ler<IndiceTerritorial>("territorial/indice.json");
const GEO = ["sub", "ctmt", "conj", "municipio", "area"];

describe("índice territorial", () => {
  it("11 conceitos de ativos com registros, dimensões territoriais primeiro e todas as DISTs do pacote", () => {
    const idx = ler<{ distribuidoras: Array<{ dist: number }> }>("index.json");
    const todas = idx.distribuidoras.map((d) => d.dist).sort((a, b) => a - b);
    expect(Object.keys(indice.conceitos).sort()).toEqual(["compensacao", "consumidores", "estruturas", "geradores", "iluminacao", "medidores", "ramais", "redes", "reguladores", "seccionamento", "transformadores"]);
    for (const [c, x] of Object.entries(indice.conceitos)) {
      expect(x.dims.slice(0, 5), c).toEqual(GEO);
      expect(x.dists.every((d) => todas.includes(d)), c).toBe(true);
    }
    expect(Object.keys(indice.municipios).length).toBeGreaterThan(5000);
    // códigos fora da tabela IBGE (ex.: "0", "TABOCAO") existem na BDGD: ficam, com rótulo explícito, como nos cubos nacionais
    for (const [m, ds] of Object.entries(indice.municipios)) { expect(m.length).toBeGreaterThan(0); expect(ds.length).toBeGreaterThan(0); expect(indice.rotulos_municipio[m]).toBeTruthy(); }
  });
});

describe.each(Object.entries(indice.conceitos))("cubo territorial %s", (cid, meta) => {
  const nac = ler<ConceitoData>(`conceitos/${cid}.json`);
  it(`${meta.dists.length} DISTs: soma de cada medida = cubo nacional principal (mesma regra de N/D e "não se aplica")`, () => {
    const partes = meta.dists.map((d) => ler<ConceitoTerritorialArquivo>(`territorial/${cid}/${d}.json`));
    for (const p of partes) {
      expect(p.cubos.territorial.dims).toEqual(meta.dims);
      expect(p.medidas).toEqual(nac.medidas);
      expect(p.cubos.territorial.rows.every((r) => r.length === meta.dims.length + nac.medidas.length)).toBe(true);
    }
    const cdT = mesclarTerritorial(partes)!;
    for (const m of nac.medidas) {
      const ref = agregarPorDist(nac, { filtro: {} }, m, "principal")!;
      const alvo = agregarPorDist(cdT, { filtro: {} }, m, "territorial")!;
      for (const d of meta.dists) {
        const a = alvo.get(d), b = ref.get(d);
        if (b === null || b === undefined) { expect(a ?? null, `${cid} ${m} DIST ${d}`).toBe(b ?? null); continue; }
        expect(a, `${cid} ${m} DIST ${d}`).not.toBeNull();
        expect(Math.abs((a as number) - b), `${cid} ${m} DIST ${d}`).toBeLessThanOrEqual(1e-6 * Math.max(1, b));
      }
      // DIST com o conceito no cubo nacional e sem arquivo territorial: proibido (recorte ficaria sem fonte calado)
      for (const [d, v] of ref) if (v) expect(meta.dists, `${cid} DIST ${d}`).toContain(d);
    }
  }, 120_000);
});

describe("relações observadas (opções coerentes)", () => {
  it("existem para todas as DISTs com cubo e só referenciam códigos válidos", () => {
    const dists = [...new Set(Object.values(indice.conceitos).flatMap((x) => x.dists))];
    for (const d of dists) {
      expect(existsSync(resolve(BASE, `territorial/relacoes/${d}.json`)), `DIST ${d}`).toBe(true);
      const r = ler<RelacoesDist>(`territorial/relacoes/${d}.json`);
      expect(r.dist).toBe(d);
      for (const t of r.tuplas) (["sub", "ctmt", "conj", "municipio"] as const).forEach((k, i) => expect(r.valores[k][t[i]]).toBeDefined());
      for (const k of ["sub", "ctmt", "conj"] as const) expect(r.valores[k].every((c) => c.startsWith(`${d}:`))).toBe(true);
    }
  }, 120_000);
});

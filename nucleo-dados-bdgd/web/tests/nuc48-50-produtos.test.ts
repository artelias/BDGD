import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agregarPorDist } from "../src/lib/cubo";
import type { ConceitoData } from "../src/lib/types";

/* NUC-48/50 — produtos calculados offline: áreas de SUB/CONJ e cubo de bitola de Redes. */
const BASE = resolve(__dirname, "../public/data/2025-12-31");
const ler = <T,>(p: string): T => JSON.parse(readFileSync(resolve(BASE, p), "utf8")) as T;
type Attr = { campos: string[]; rows: Array<[number, string, number | null, string | null, string | null]>; cobertura: Record<string, number> };

describe("NUC-48 — áreas da geometria original", () => {
  it.skipIf(!existsSync(resolve(BASE, "inventario/atributos/sub.json")))("SUB: área > 0 em m² para cada polígono; sem área -> null com motivo (nunca zero)", () => {
    const a = ler<Attr>("inventario/atributos/sub.json");
    expect(a.campos[2]).toBe("area_m2");
    for (const [, , v, motivo] of a.rows) {
      if (v === null) expect(motivo).toBeTruthy();
      else { expect(v).toBeGreaterThanOrEqual(20); expect(motivo).toBeNull(); }
    }
    expect(a.cobertura.com_area + a.cobertura.sem_geometria + a.cobertura.invalida + a.cobertura.simbolica).toBe(a.cobertura.objetos);
    // as SUB com área são exatamente as do índice nacional de busca (identidade DIST + código)
    const busca = ler<{ rows: Array<[number, string]> }>("territorial/busca/sub.json");
    const chaves = new Set(a.rows.map((r) => `${r[0]}:${r[1]}`));
    for (const r of busca.rows) expect(chaves.has(`${r[0]}:${r[1]}`)).toBe(true);
  });
  it.skipIf(!existsSync(resolve(BASE, "inventario/atributos/conj.json")))("CONJ: área em km² do módulo de confiabilidade (polígonos originais)", () => {
    const a = ler<Attr>("inventario/atributos/conj.json");
    for (const [, , v, motivo] of a.rows) if (v === null) expect(motivo).toBeTruthy(); else expect(v).toBeGreaterThan(0);
  });
});

describe("NUC-50 — bitola do condutor de fase (cubo de Redes)", () => {
  const redes = ler<ConceitoData>("conceitos/redes.json");
  it.skipIf(!redes.cubos.bitola)("extensão por DIST e nível no cubo bitola = cubo principal (sem multiplicar por fases)", () => {
    for (const nivel of ["BT", "MT", "AT"]) {
      const a = agregarPorDist(redes, { filtro: { nivel: [nivel] } }, "extensao_km", "principal")!;
      const b = agregarPorDist(redes, { filtro: { nivel: [nivel] } }, "extensao_km", "bitola")!;
      for (const [d, v] of a) {
        if (v === null) continue;
        expect(b.get(d) ?? 0).toBeCloseTo(v, 3);
      }
    }
  });
  it.skipIf(!redes.cubos.bitola)("rótulos da bitola vêm do domínio TCABOBIT ou do texto técnico; dimensão no catálogo", () => {
    const ix = ler<{ conceitos: { dimensoes: Record<string, { rotulo: string; dda?: string }>; conceitos: Record<string, { cubos: Record<string, string[]> }> } }>("index.json");
    expect(ix.conceitos.dimensoes.bitola.dda).toBe("TCABOBIT");
    expect(ix.conceitos.conceitos.redes.cubos.bitola).toEqual(["nivel", "bitola", "material_condutor", "area"]);
    for (const c of redes.valores.bitola) expect(redes.rotulos.bitola[c]).toBeTruthy();
  });
});

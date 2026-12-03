import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agregarPorDist } from "../src/lib/cubo";
import type { ConceitoData } from "../src/lib/types";

/* NUC-49 — município calculado espacialmente (malha IBGE 2025, geometria original). Conferências contra os outros produtos
 * publicados, nunca contra números fixos:
 *  - CTMT/CTAT: o km rateado por município, somado por DIST, é o km de Redes MT/AT do cubo principal (nenhum trecho perdido ou duplicado);
 *  - SUB: uma linha por subestação do índice nacional, município da instalação sempre identificado por código IBGE;
 *  - SUB atendido: km MT = soma do km dos alimentadores cujo CTMT.SUB é a subestação (métrica separada da instalação);
 *  - inventário nacional: as colunas de município são as dos produtos por objeto (mesma chave DIST + código). */
const BASE = resolve(__dirname, "../public/data/2025-12-31");
const A = resolve(BASE, "inventario/atributos");
const ler = <T,>(p: string): T => JSON.parse(readFileSync(resolve(BASE, p), "utf8")) as T;
type Mun = { campos: string[]; rows: Array<Array<string | number | boolean | null>>; nomes: Record<string, string>; fonte: { municipios: number; malha: string } };
const tem = existsSync(resolve(A, "ctmt_municipio.json")) && existsSync(resolve(A, "sub_municipio_atendido.json"));

describe.skipIf(!tem)("NUC-49 — município espacial", () => {
  const redes = ler<ConceitoData>("conceitos/redes.json");
  const perto = (a: number, b: number) => Math.abs(a - b) <= 1e-3 + 1e-9 * Math.abs(b);

  for (const [t, nivel] of [["ctmt", "MT"], ["ctat", "AT"]] as const) {
    it(`${t.toUpperCase()}: km por DIST = Redes ${nivel} do cubo principal; frações, códigos IBGE e empates`, () => {
      const m = ler<Mun>(`inventario/atributos/${t}_municipio.json`);
      expect(m.campos).toEqual(["dist", "chave", "municipio", "fracao_km", "n_municipios", "km", "km_sem_municipio", "empate"]);
      expect(Object.keys(m.nomes).length).toBe(m.fonte.municipios);
      const porDist = new Map<number, number>();
      const vistos = new Set<string>();
      for (const [d, ch, mun, fr, n, km, , empate] of m.rows as Array<[number, string, string | null, number | null, number, number, number, boolean]>) {
        const id = `${d}:${ch}`;
        expect(vistos.has(id)).toBe(false);                            // um registro por circuito
        vistos.add(id);
        porDist.set(d, (porDist.get(d) ?? 0) + km);
        if (mun === null) { expect(n).toBe(0); continue; }
        expect(m.nomes[mun]).toBeTruthy();                             // código IBGE conhecido, nunca texto livre
        expect(fr).toBeGreaterThan(0);
        expect(fr).toBeLessThanOrEqual(1);
        expect(n).toBeGreaterThanOrEqual(1);
        expect(empate).toBe(false);                                    // empate exigiria decisão explícita
      }
      const ref = agregarPorDist(redes, { filtro: { nivel: [nivel] } }, "extensao_km", "principal")!;
      for (const [d, km] of porDist) expect(perto(km, ref.get(d) ?? 0), `DIST ${d}: ${km} × ${ref.get(d)}`).toBe(true);
      const totRef = [...ref.values()].reduce<number>((a, b) => a + (b ?? 0), 0);
      const tot = [...porDist.values()].reduce((a, b) => a + b, 0);
      expect(perto(tot, totRef)).toBe(true);
    });
  }

  it("SUB: uma linha por subestação do índice nacional; município da instalação por código IBGE", () => {
    const m = ler<Mun>("inventario/atributos/sub_municipio.json");
    const busca = ler<{ rows: Array<[number, string]> }>("territorial/busca/sub.json");
    const chaves = new Map(m.rows.map((r) => [`${r[0]}:${r[1]}`, r]));
    expect(chaves.size).toBe(m.rows.length);
    for (const [d, ch] of busca.rows) {
      const r = chaves.get(`${d}:${ch}`);
      expect(r, `${d}:${ch}`).toBeTruthy();
      if (r![2] === null) expect(r![5]).toBeTruthy();                // sem município -> motivo explícito
      else { expect(m.nomes[r![2] as string]).toBeTruthy(); expect(r![3]).toBeGreaterThan(0); }
    }
  });

  it("SUB atendido: km MT = soma dos alimentadores com CTMT.SUB = subestação; fração do predominante ≤ 1", () => {
    const at = ler<Mun>("inventario/atributos/sub_municipio_atendido.json");
    expect(at.campos).toEqual(["dist", "chave", "municipio", "fracao_km", "n_municipios", "km_mt", "km_sem_municipio"]);
    const ct = ler<Mun>("inventario/atributos/ctmt_municipio.json");
    const kmCt = new Map(ct.rows.map((r) => [`${r[0]}:${r[1]}`, r[5] as number]));
    const esperado = new Map<string, number>();
    for (const f of readdirSync(resolve(BASE, "inventario")).filter((x) => /^\d+\.json$/.test(x))) {
      const d = Number(f.slice(0, -5));
      const t = ler<{ ctmt?: { cols: string[]; rows: Array<Array<string | number | null>> } }>(`inventario/${f}`).ctmt;
      if (!t) continue;
      const ic = t.cols.indexOf("chave"), is = t.cols.indexOf("sub");
      for (const r of t.rows) {
        const km = kmCt.get(`${d}:${r[ic]}`);
        if (r[is] === null || r[is] === "" || km === undefined) continue;
        const id = `${d}:${r[is]}`;
        esperado.set(id, (esperado.get(id) ?? 0) + km);
      }
    }
    expect(at.rows.length).toBe(esperado.size);
    for (const [d, ch, mun, fr, n, km, sem] of at.rows as Array<[number, string, string | null, number | null, number, number, number]>) {
      expect(perto(km, esperado.get(`${d}:${ch}`) ?? NaN), `${d}:${ch}`).toBe(true);
      expect(sem).toBeGreaterThanOrEqual(0);
      if (mun !== null) { expect(at.nomes[mun]).toBeTruthy(); expect(fr).toBeGreaterThan(0); expect(fr).toBeLessThanOrEqual(1 + 1e-9); expect(n).toBeGreaterThanOrEqual(1); }
    }
  });

  it("inventário nacional: colunas de município = produtos por objeto (mesma chave DIST + código)", () => {
    for (const [tipo, arqs] of [["sub", [["mun_espacial", "sub_municipio.json"], ["mun_atendido", "sub_municipio_atendido.json"]]], ["ctmt", [["mun_espacial", "ctmt_municipio.json"]]], ["conj", [["mun_espacial", "conj_municipio.json"]]]] as const) {
      const nac = ler<{ cols: string[]; rows: Array<Array<string | number | null>> }>(`inventario/nacional/${tipo}.json`);
      for (const [col, arq] of arqs) {
        const m = ler<Mun>(`inventario/atributos/${arq}`);
        const val = new Map(m.rows.map((r) => [`${r[0]}:${r[1]}`, r[2] === null ? null : m.nomes[r[2] as string]]));
        const ic = nac.cols.indexOf("chave"), iv = nac.cols.indexOf(col);
        expect(iv, `${tipo}.${col}`).toBeGreaterThan(0);
        let n = 0;
        for (const r of nac.rows) {
          const id = `${r[0]}:${r[ic]}`;
          if (!val.has(id)) { expect(r[iv]).toBeNull(); continue; }   // objeto sem produto espacial: nada inferido
          expect(r[iv], `${tipo} ${id}`).toBe(val.get(id));
          n++;
        }
        expect(n).toBeGreaterThan(0);
      }
    }
  });
});

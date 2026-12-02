// NUC-27 — valores Brasil: contrato de cobertura nacional e reconciliação dos subtotais nacionais do portal com o
// PACOTE PUBLICADO (output-publicavel/2025-12-31, conferido pelo SHA-256 do manifesto). A reconciliação contra Parquet/GDB
// fica pendente para a base local (docs/NUC-25-26-27/scripts-locais).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { coberturaNacional, escopoNacional, motivoNacional, rotuloSubtotalNacional } from "@/lib/cobertura-nacional";
import { benchmarkLinhas, type Linha } from "@/lib/comparador";
import { Dataset } from "@/lib/dataset";
import type { IndexData, MedidaConceito } from "@/lib/types";

const WEB = resolve(__dirname, "..");
const PKG = resolve(WEB, "../output-publicavel/2025-12-31");
const raw = JSON.parse(readFileSync(resolve(WEB, "public/data/2025-12-31/index.json"), "utf8")) as IndexData;
const ds = new Dataset(raw);
const todas = ds.dists.map((d) => d.dist);

function csv(nome: string) {
  const [h, ...ls] = readFileSync(resolve(PKG, nome), "utf8").trim().split(/\r?\n/);
  const cols = h.split(",");
  return ls.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}

describe("contrato de cobertura nacional", () => {
  it("universo histórico maior que o processado: Brasil não é apresentado como completo", () => {
    const c = coberturaNacional(ds);
    expect(c.processadas).toBe(99);
    expect(c.historicas).toBe(114);
    expect(c.semPublicacao).toHaveLength(15);
    expect(c.completa).toBe(false);
    // universo do período: 12 dos 15 códigos não têm operação própria em 2022–2025 (10 sem BDGD no período, 2 sucedidas)
    expect(c.lacunas).toEqual(["2904", "5274", "5279"]);
    expect(c.universoPeriodo).toBe(102);
    expect(escopoNacional(ds, todas)).toBe(true);
    expect(escopoNacional(ds, todas.slice(1))).toBe(false);
  });
  it("rótulo e motivo nunca chamam o subtotal de Brasil", () => {
    expect(rotuloSubtotalNacional(ds)).toBe("Subtotal de 99 distribuidoras com BDGD 2025");
    expect(rotuloSubtotalNacional(ds, 98)).toBe("Subtotal de 98 de 99 distribuidoras com BDGD 2025");
    expect(motivoNacional(ds, { nd: 1 })).toBe("Total Brasil indisponível: 3 de 102 distribuidoras em operação no período sem BDGD 2025 no pacote (Cooperaliança, Ceres, Cerci); 1 distribuidora(s) sem valor homologado nesta medida.");
  });
});

describe("Comparador: referência Brasil x subtotal nacional", () => {
  const linha = (id: string, m: MedidaConceito): Linha => ({ id, nome: id, familia: "", medida: m,
    porDist: new Map((raw.ativosTotais![id]![m] ?? []).filter((r) => r[2] !== "n").map((r) => [r[0], r[1] === null || r[2] === "b" ? null : r[1]])) });
  const energisa = ds.groupDists("energisa").map((d) => d.dist);
  it("Brasil fica N/D com o motivo real (cobertura nacional), não 'sem valor homologado'", () => {
    const [e] = benchmarkLinhas(ds, [linha("rede_mt", "extensao_km")], energisa, "brasil", [], "");
    expect(e.ref).toBeNull();
    expect(e.nd).toMatch(/3 de 102 distribuidoras em operação no período sem BDGD 2025/);
    expect(e.nd).toMatch(/Subtotal nacional/);
  });
  it("subtotal nacional = soma das 99 DISTs, rotulado; com DIST N/D na medida, fica N/D com motivo", () => {
    const [e] = benchmarkLinhas(ds, [linha("rede_mt", "extensao_km")], energisa, "subtotal_nacional", [], "");
    const soma = (raw.ativosTotais!.rede_mt!.extensao_km ?? []).reduce((x, r) => x + (r[1] ?? 0), 0);
    expect(e.ref).toBeCloseTo(soma, 6);
    expect(e.refNome).toBe("Subtotal nacional disponível (99 distribuidoras com BDGD 2025)");
    expect(e.pctA).toBeGreaterThan(0);
    const [u] = benchmarkLinhas(ds, [linha("consumidores", "quantidade")], energisa, "subtotal_nacional", [], "");
    expect(u.ref).toBeNull();
    expect(u.nd).toMatch(/1 distribuidora\(s\) sem valor homologado/);
  });
});

describe("subtotal nacional do portal × pacote publicado (agregação independente)", () => {
  it("o arquivo do pacote usado é o do manifesto (SHA-256)", () => {
    const m = JSON.parse(readFileSync(resolve(PKG, "manifest.json"), "utf8"));
    const h = createHash("sha256").update(readFileSync(resolve(PKG, "ativos_totais.csv"))).digest("hex");
    expect(h).toBe(m.checksums["ativos_totais.csv"]);
    expect(m.release_id).toBe(raw.release.release_id);
  });
  it("para todo ativo e medida: soma das DISTs com valor no portal = soma do ativos_totais.csv; N/D contado igual", () => {
    const pk = csv("ativos_totais.csv");
    let casos = 0;
    for (const [ativo, porMed] of Object.entries(raw.ativosTotais!)) for (const [m, rows] of Object.entries(porMed ?? {})) {
      const web = rows!.filter((r) => r[1] !== null && r[2] !== "b" && r[2] !== "n");
      const pkg = pk.filter((r) => r.ativo === ativo && r.medida === m && r.valor !== "" && !["bloqueado", "nao_aplicavel"].includes(r.status));
      const sw = web.reduce((x, r) => x + (r[1] as number), 0), sp = pkg.reduce((x, r) => x + Number(r.valor), 0);
      expect(Math.abs(sw - sp), `${ativo}/${m}`).toBeLessThanOrEqual(1e-6 * Math.max(1, sp));
      expect(web.length, `${ativo}/${m} DISTs com valor`).toBe(pkg.length);
      casos++;
    }
    expect(casos).toBeGreaterThanOrEqual(25);
  });
});

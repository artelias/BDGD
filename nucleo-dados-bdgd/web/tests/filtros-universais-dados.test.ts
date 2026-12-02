// Filtros universais sobre o PACOTE VERSIONADO 2025-12-31 (public/data). Não lê Parquet nem GDB:
// as reconciliações aqui são internas entre artefatos publicados. A reconciliação contra a base canônica
// fica pendente para a máquina local (docs/NUC-25-26-27/scripts-locais).
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agregarPorDist } from "@/lib/cubo";
import {
  CHAVES_TECNICAS, chaveInfra, INVENTARIO_POR_NIVEL, NIVEIS, planoUniversal, resolverPlano, UNIVERSAL_VAZIO, type FiltroUniversal, type NivelInfra,
} from "@/lib/filtros-universais";
import type { ConceitoData, IndexData, InventarioData, MedidaConceito } from "@/lib/types";

const BASE = resolve(__dirname, "../public/data/2025-12-31");
const ler = <T,>(p: string): T => JSON.parse(readFileSync(resolve(BASE, p), "utf8")) as T;
const idx = ler<IndexData>("index.json");
const cat = idx.conceitos!;
const dists = idx.distribuidoras.map((d) => d.dist);
const inventarios: Record<number, InventarioData> = Object.fromEntries(
  readdirSync(resolve(BASE, "inventario")).filter((f) => /^\d+\.json$/.test(f)).map((f) => [Number(f.replace(".json", "")), ler<InventarioData>(`inventario/${f}`)]));
const conceitos = new Map<string, ConceitoData>();
const conceito = (id: string) => { if (!conceitos.has(id)) conceitos.set(id, ler<ConceitoData>(`conceitos/${id}.json`)); return conceitos.get(id)!; };
const U = (p: Partial<FiltroUniversal>): FiltroUniversal => ({ ...UNIVERSAL_VAZIO, ...p });
const ativo = (id: string) => cat.ativos.find((a) => a.id === id)!;
const totais = (id: string, m: MedidaConceito) => idx.ativosTotais![id]![m]!;

/** todos os elementos (inclusive baldes técnicos) de um nível, em todas as DISTs: a soma deve ser o total oficial */
const todos = (n: NivelInfra) => dists.flatMap((d) => (inventarios[d][n]?.rows ?? []).map((r) => chaveInfra(d, String(r[0]))));

describe("inventário por nível × total oficial da Matriz (99 distribuidoras)", () => {
  const casos = NIVEIS.flatMap((n) => Object.entries(INVENTARIO_POR_NIVEL[n]).flatMap(([id, ms]) => Object.keys(ms).map((m) => [n, id, m as MedidaConceito] as const)));
  it.each(casos)("%s · %s · %s: a seleção de todos os elementos reproduz o total oficial", (n, id, m) => {
    const a = ativo(id);
    const u = U({ [n]: todos(n) });
    const p = planoUniversal(u, { cat, conceito: a.conceito, base: { filtro: { ...a.filtro } }, individual: {}, medida: m, nomeAtivo: a.nome });
    expect(p.tipo).toBe("inventario");
    const r = resolverPlano(p, u, { dists, medida: m, inventarios, totais: totais(id, m) });
    const of = new Map(totais(id, m).map((t) => [t[0], t]));
    let iguais = 0;
    const guardadas: number[] = [];
    for (const [d, c] of r.porDist) {
      const t = of.get(d);
      if (!t || t[2] === "n") { expect(c.st).toBe("x"); continue; }
      if (t[1] === null || t[2] === "b") { expect(c.v).toBeNull(); continue; }
      if (c.v === null) { guardadas.push(d); expect(c.motivo).toMatch(/total oficial/); continue; }
      expect(Math.abs(c.v - t[1])).toBeLessThanOrEqual(1e-6 * Math.max(1, t[1]));
      iguais++;
    }
    // única exceção conhecida: UGAT sem o campo CTMT em parte das distribuidoras -> a guarda deixa essas DISTs N/D
    expect(guardadas.length).toBe(n === "ctmt" && id === "geradores" ? 31 : 0);
    expect(iguais).toBeGreaterThan(0);
  });

  it("equivalências recusadas de propósito não reconciliam (regra de contagem diferente)", () => {
    const naoFecha = (n: NivelInfra, col: string, id: string) => dists.filter((d) => {
      const tab = inventarios[d][n]!; const ci = tab.cols.indexOf(col);
      const t = totais(id, "quantidade").find((x) => x[0] === d);
      return ci >= 0 && t && t[1] !== null && tab.rows.reduce((s, r) => s + Number(r[ci] ?? 0), 0) !== t[1];
    }).length;
    expect(naoFecha("conj", "alimentadores", "alimentadores")).toBeGreaterThan(50);
    expect(naoFecha("conj", "subestacoes", "subestacoes")).toBeGreaterThan(40);
    expect(INVENTARIO_POR_NIVEL.conj.alimentadores).toBeUndefined();
    expect(INVENTARIO_POR_NIVEL.conj.subestacoes).toBeUndefined();
  });

  it("evidência: o cadastro CTMT.SUB diverge da atribuição SUB dos ativos (por isso não há cruzamento subestação × alimentador)", () => {
    let divergentes = 0, total = 0;
    for (const d of dists) {
      const { sub, ctmt } = inventarios[d];
      const cs = sub!.cols.indexOf("chaves"), cc = ctmt!.cols.indexOf("chaves"), csub = ctmt!.cols.indexOf("sub");
      const porSub = new Map<string, number>();
      for (const r of ctmt!.rows) porSub.set(String(r[csub]), (porSub.get(String(r[csub])) ?? 0) + Number(r[cc] ?? 0));
      for (const r of sub!.rows) {
        if (CHAVES_TECNICAS.has(String(r[0]))) continue;
        total++;
        if (Number(r[cs] ?? 0) !== (porSub.get(String(r[0])) ?? 0)) divergentes++;
      }
    }
    expect(total).toBeGreaterThan(7000);
    expect(divergentes / total).toBeGreaterThan(0.3);
    const p = planoUniversal(U({ sub: ["26:100535423"], ctmt: ["26:100535550"] }), { cat, conceito: "seccionamento", base: { filtro: { tipo: ["160"] } }, individual: {}, medida: "quantidade", nomeAtivo: "Chaves" });
    expect(p.tipo).toBe("indisponivel");
  });
});

describe("caso representativo recalculado de forma independente (Energisa AC, DIST 26)", () => {
  it("subestação SE FLORESTA: transformadores de distribuição e potência = linha do inventário publicado", () => {
    const tab = inventarios[26].sub!;
    const linha = tab.rows.find((r) => r[1] === "SE FLORESTA")!;
    const u = U({ sub: [chaveInfra(26, String(linha[0]))] });
    for (const [m, col] of [["quantidade", "trafo_dist"], ["potencia_kva", "trafo_dist_kva"]] as const) {
      const a = ativo("trafo_dist");
      const p = planoUniversal(u, { cat, conceito: a.conceito, base: { filtro: { ...a.filtro } }, individual: {}, medida: m, nomeAtivo: a.nome });
      const r = resolverPlano(p, u, { dists, medida: m, inventarios, totais: totais("trafo_dist", m) });
      expect([...r.porDist.keys()]).toEqual([26]);
      expect(r.porDist.get(26)!.v).toBe(Number(linha[tab.cols.indexOf(col)]));
    }
  });
  it("município de Rio Branco (1200401): trafo_dist = soma direta das linhas do cubo municipal", () => {
    const cd = conceito("transformadores");
    const c = cd.cubos.municipio, im = c.dims.indexOf("municipio") + 1, it_ = c.dims.indexOf("tipo") + 1, iq = 1 + c.dims.length + cd.medidas.indexOf("quantidade");
    const mi = cd.valores.municipio.indexOf("1200401"), ti = cd.valores.tipo.indexOf("565");
    const direto = new Map<number, number>();
    for (const r of c.rows) if (r[im] === mi && r[it_] === ti) direto.set(r[0] as number, (direto.get(r[0] as number) ?? 0) + Number(r[iq]));
    const u = U({ municipio: ["1200401"] });
    const a = ativo("trafo_dist");
    const p = planoUniversal(u, { cat, conceito: a.conceito, base: { filtro: { ...a.filtro } }, individual: {}, medida: "quantidade", nomeAtivo: a.nome });
    const r = resolverPlano(p, u, { dists, medida: "quantidade", cd, totais: totais("trafo_dist", "quantidade") });
    expect(direto.get(26)).toBeGreaterThan(0);
    for (const [d, v] of direto) expect(r.porDist.get(d)!.v).toBe(v);
  });
});

describe("guardas de cobertura dos cubos territoriais (todos os ativos do catálogo)", () => {
  const casosMun = cat.ativos.filter((a) => (cat.conceitos[a.conceito].cubos.municipio ?? []).length);
  it.each(casosMun.map((a) => [a.id]))("%s · todos os municípios: reproduz o total oficial ou fica N/D com motivo", (id) => {
    const a = ativo(id), cd = conceito(a.conceito);
    const u = U({ municipio: [...cd.valores.municipio] });
    const p = planoUniversal(u, { cat, conceito: a.conceito, base: { filtro: { ...a.filtro } }, individual: {}, medida: a.medida, nomeAtivo: a.nome });
    if (p.tipo === "indisponivel") { expect(p.motivo).toMatch(/cubo/); return; }
    const r = resolverPlano(p, u, { dists, medida: a.medida, cd, totais: totais(id, a.medida) });
    for (const t of totais(id, a.medida)) {
      const c = r.porDist.get(t[0])!;
      if (t[2] === "n") continue;
      if (t[1] === null || t[2] === "b") { expect(c.v).toBeNull(); continue; }
      if (c.v === null) { expect(c.motivo).toMatch(/não cobre toda a população|homologado|ausente|não identifica/); continue; }
      expect(Math.abs(c.v - t[1])).toBeLessThanOrEqual(1e-6 * Math.max(1, t[1]));
    }
  });
  it("transformador de medida (EQTRM sem MUN) nunca recebe valor municipal; transformador de distribuição recebe em todas", () => {
    const cd = conceito("transformadores");
    const u = U({ municipio: [...cd.valores.municipio] });
    const plan = (id: string) => { const a = ativo(id); return planoUniversal(u, { cat, conceito: a.conceito, base: { filtro: { ...a.filtro } }, individual: {}, medida: "quantidade", nomeAtivo: a.nome }); };
    const med = resolverPlano(plan("trafo_medida"), u, { dists, medida: "quantidade", cd, totais: totais("trafo_medida", "quantidade") });
    const comValor = totais("trafo_medida", "quantidade").filter((t) => (t[1] ?? 0) > 0);
    expect(comValor.length).toBeGreaterThan(80);
    for (const t of comValor) expect(med.porDist.get(t[0])!.v).toBeNull();
    const dist = resolverPlano(plan("trafo_dist"), u, { dists, medida: "quantidade", cd, totais: totais("trafo_dist", "quantidade") });
    expect([...dist.porDist.values()].filter((c) => c.v !== null).length).toBe(99);
  });
  it("localização: urbana + não urbana + demais códigos do cubo = total oficial de trafo_dist", () => {
    const cd = conceito("transformadores");
    const soma = (codes: string[]) => agregarPorDist(cd, { filtro: { tipo: ["565"], area: codes } }, "quantidade")!;
    const ub = soma(["UB"]), nu = soma(["NU"]), resto = soma(cd.valores.area.filter((c) => c !== "UB" && c !== "NU"));
    for (const t of totais("trafo_dist", "quantidade")) {
      if (t[1] === null) continue;
      expect((ub.get(t[0]) ?? 0) + (nu.get(t[0]) ?? 0) + (resto.get(t[0]) ?? 0)).toBe(t[1]);
    }
  });
});

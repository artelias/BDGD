import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Auditoria de invariantes do produto materializado: independente do parser React e sem recalcular DEC/FEC. */
const dir = new URL("../public/data/confiabilidade/clusters/", import.meta.url);
const lerBytes = (nome: string) => readFileSync(new URL(nome, dir));
const ler = <T>(nome: string): T => JSON.parse(lerBytes(nome).toString("utf8")) as T;
type Linha = Array<number | string | boolean | null | string[]>;
interface Conjuntos { campos: string[]; linhas: Linha[]; nomes: Record<string, string> }
interface Ref { validada: boolean; dist?: number; c?: string; n?: string; alerta?: string | null }
interface Clusters {
  anos: number[]; ano_referencia: number;
  cobertura: Record<string, { conjuntos: number; contexto: number; desfecho: number; ambos: number }>;
  metodo: { features: string[]; k: number; ari_min: number; ari_p10_min: number; selecao_k: Array<{ k: number; aprovado: boolean; ari_mediano: number; ari_p10: number }> };
  grupos: Array<{ id: number; conjuntos_2024: number; distribuidoras_2024: number; perfil: Record<string, Record<string, { n: number; p25: number; mediana: number; p75: number } | null>> }>;
  excelencia: Record<string, Ref>;
}
interface Evolucao { candidatos: Record<string, Array<{ dist: number; c: string }>> }
const t = ler<Conjuntos>("conjuntos.json"), p = ler<Clusters>("clusters.json"), ev = ler<Evolucao>("evolucao.json");
const ix = Object.fromEntries(t.campos.map((c, i) => [c, i]));
const get = (r: Linha, k: string) => r[ix[k]];
const chave = (r: Linha) => `${get(r, "dist")}:${get(r, "c")}:${get(r, "ano")}`;
const linhas = new Map(t.linhas.map((r) => [chave(r), r]));
const n = (r: Linha, k: string) => Number(get(r, k));

describe("DEC/FEC — auditoria independente de integridade do produto de clusters", () => {
  it("fixa a origem dos JSONs por tamanho e SHA-256 (proveniência)", () => {
    const manifesto = ler<{ arquivos: Array<{ caminho: string; bytes: number; sha256: string }> }>("manifesto.json");
    for (const a of manifesto.arquivos) {
      const arquivo = lerBytes(a.caminho);
      expect(arquivo.length, a.caminho).toBe(a.bytes);
      expect(createHash("sha256").update(arquivo).digest("hex"), a.caminho).toBe(a.sha256);
    }
  });

  it("mantém identidade DIST:CONJ:ANO única e reconcilia cobertura por competência", () => {
    expect(linhas.size).toBe(t.linhas.length);
    expect(t.linhas.length).toBe(12502);
    for (const ano of p.anos) {
      const rs = t.linhas.filter((r) => get(r, "ano") === ano);
      const cobertura = p.cobertura[String(ano)];
      expect(rs.length).toBe(cobertura.conjuntos);
      expect(rs.filter((r) => get(r, "ctx") === true).length).toBe(cobertura.contexto);
      expect(rs.filter((r) => get(r, "des") === true).length).toBe(cobertura.desfecho);
      expect(rs.filter((r) => get(r, "ctx") === true && get(r, "des") === true).length).toBe(cobertura.ambos);
      for (const r of rs) {
        const cl = get(r, "cl");
        expect(cl === null || (Number.isInteger(cl) && Number(cl) >= 0 && Number(cl) <= p.metodo.k)).toBe(true);
        if (get(r, "ctx") === false) expect(cl).toBeNull();
        if (get(r, "ctx") === true) expect(cl).not.toBeNull();
        if (get(r, "des") === true) {
          for (const indicador of ["dec", "fec"]) expect(Number.isFinite(n(r, indicador))).toBe(true);
          for (const limite of ["ld", "lf"]) expect(n(r, limite)).toBeGreaterThan(0);
        }
      }
    }
  });

  it("forma os grupos sem DEC/FEC, com referência fixa de 2024 e requisitos de estabilidade publicados", () => {
    expect(p.ano_referencia).toBe(2024);
    expect(p.metodo.features).toEqual(["uc", "km_mt", "uc_por_km2", "pct_uc_rural"]);
    expect(p.metodo.features).not.toContain("dec");
    expect(p.metodo.features).not.toContain("fec");
    const escolha = p.metodo.selecao_k.find((m) => m.k === p.metodo.k);
    expect(escolha?.aprovado).toBe(true);
    expect(escolha!.ari_mediano).toBeGreaterThanOrEqual(p.metodo.ari_min);
    expect(escolha!.ari_p10).toBeGreaterThanOrEqual(p.metodo.ari_p10_min);
    for (const grupo of p.grupos) {
      const rs = t.linhas.filter((r) => get(r, "ano") === 2024 && get(r, "cl") === grupo.id);
      expect(rs.length).toBe(grupo.conjuntos_2024);
      expect(new Set(rs.map((r) => get(r, "dist"))).size).toBe(grupo.distribuidoras_2024);
    }
  });

  it("exclui apuração parcial dos pares elegíveis e mantém zero real distinto de ausência", () => {
    const incompletos = t.linhas.filter((r) => get(r, "ano") === 2025 && get(r, "des") === false);
    expect(incompletos.length).toBe(p.cobertura["2025"].conjuntos - p.cobertura["2025"].desfecho);
    expect(incompletos.length).toBe(134);
    const elektro = t.linhas.filter((r) => get(r, "ano") === 2025 && get(r, "dist") === 385);
    expect(elektro.length).toBeGreaterThan(0);
    expect(elektro.every((r) => get(r, "des") === false)).toBe(true);
    expect(t.linhas.some((r) => get(r, "des") === true && get(r, "fec") === 0)).toBe(true);
  });

  it("medianas e quartis de desempenho excluem desfechos não comparáveis", () => {
    for (const g of p.grupos) for (const ano of p.anos) {
      const membros = t.linhas.filter(r => get(r, "cl") === g.id && get(r, "ano") === ano);
      const elegiveis = membros.filter(r => get(r, "des") === true);
      expect(g.perfil[String(ano)].uc?.n).toBe(membros.length);
      for (const metrica of ["dec", "fec", "ld", "lf"]) {
        const vs = elegiveis.map(r => n(r, metrica)).sort((a,b) => a-b);
        const resumo = g.perfil[String(ano)][metrica];
        if (!vs.length) { expect(resumo).toBeNull(); continue; }
        expect(resumo?.n).toBe(vs.length);
        for (const [q, campo] of [[0.25,"p25"],[0.5,"mediana"],[0.75,"p75"]] as const) {
          const i = (vs.length-1)*q, k = Math.floor(i);
          const esperado = vs[k] + (vs[Math.min(k+1,vs.length-1)]-vs[k])*(i-k);
          expect(resumo?.[campo]).toBeCloseTo(esperado, 4);
        }
      }
    }
  });

  it("as referências de excelência são conjuntos reais com ambos os anos e limites válidos", () => {
    for (const [g, ref] of Object.entries(p.excelencia)) {
      if (!ref.validada) continue;
      expect(ref.dist).toBeDefined(); expect(ref.c).toBeDefined();
      for (const ano of [2024, 2025]) {
        const r = linhas.get(`${ref.dist}:${ref.c}:${ano}`);
        expect(r, `referência grupo ${g}, ano ${ano}`).toBeDefined();
        expect(get(r!, "cl")).toBe(Number(g));
        expect(get(r!, "des")).toBe(true);
        expect(n(r!, "dec") / n(r!, "ld")).toBeLessThanOrEqual(1);
        expect(n(r!, "fec") / n(r!, "lf")).toBeLessThanOrEqual(1);
      }
    }
    // Grupo 5: zero oficial é preservado e ALERTADO, não convertido em N/D nem tomado como causalidade.
    expect(p.excelencia["5"].alerta).toMatch(/zero/i);
  });

  it("cada referência de evolução B é real, tem 2024/2025 válidos e compartilha o cluster de A em 2024", () => {
    let total = 0;
    for (const [a, candidatos] of Object.entries(ev.candidatos)) {
      const A = linhas.get(`${a}:2024`);
      expect(A, a).toBeDefined();
      for (const c of candidatos) {
        const B24 = linhas.get(`${c.dist}:${c.c}:2024`);
        const B25 = linhas.get(`${c.dist}:${c.c}:2025`);
        expect(B24).toBeDefined(); expect(B25).toBeDefined();
        expect(get(B24!, "cl")).toBe(get(A!, "cl"));
        expect(get(B24!, "des")).toBe(true);
        expect(get(B25!, "des")).toBe(true);
        total++;
      }
    }
    expect(total).toBeGreaterThan(0);
  });
});

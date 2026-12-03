import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agregarPorDist, distribuicao } from "../src/lib/cubo";
import {
  escolherProjecao, mesclarTerritorial, partesDaProjecao, reduzirTerritorial, type ConceitoTerritorialArquivo, type IndiceProjecoes, type IndiceTerritorial, type ProjecaoArquivo,
} from "../src/lib/filtros-universais";

/* NUC-46/47 — reconciliação das projeções nacionais materializadas (etl/bdgd2025/97_projecoes_territoriais.py) contra os 99
 * arquivos territoriais por DIST publicados:
 *  1. o índice lido pelo navegador está na versão do cubo territorial vigente e cada arquivo existe com o tamanho declarado;
 *  2. as projeções foram geradas dos arquivos ATUAIS (sha256 de cada DIST no manifesto) — projeção defasada reprova;
 *  3. cada bloco é IDÊNTICO (linhas, códigos, ordem, rótulos, entidades) a reduzirTerritorial(<arquivo da DIST>, dims) — o que o
 *     navegador calculava antes — e a junção de todas as DISTs é idêntica à junção antiga;
 *  4. quando a projeção tem dimensões a mais, a redução no navegador dá os mesmos códigos e totais (soma por categoria e DIST).
 * BDGD_PROJ_AMOSTRA=n limita o item 3 às n primeiras DISTs de cada projeção (o padrão verifica todas). */
const DATA = resolve(__dirname, "../public/data/2025-12-31");
const P = resolve(DATA, "territorial/projecoes");
const real = existsSync(resolve(P, "indice.json"));
const json = <T,>(p: string) => JSON.parse(readFileSync(p, "utf8")) as T;
const AMOSTRA = Number(process.env.BDGD_PROJ_AMOSTRA ?? 0) || Infinity;
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");

describe.skipIf(!real)("projeções territoriais nacionais (NUC-46)", () => {
  const ix = real ? json<IndiceProjecoes>(resolve(P, "indice.json")) : ({ conceitos: {} } as unknown as IndiceProjecoes);
  const man = real ? json<{ versao: string; conceitos: Record<string, { projecoes: Array<{ arquivo: string; bytes: number; sha256: string; dims: string[] }>; fontes_sha256: Record<string, string> }> }>(resolve(P, "manifesto.json")) : null;
  const it_ = real ? json<IndiceTerritorial>(resolve(DATA, "territorial/indice.json")) : ({ conceitos: {} } as unknown as IndiceTerritorial);

  it("índice na versão do cubo territorial, arquivos presentes com tamanho e sha256 declarados", { timeout: 120_000 }, () => {
    expect(ix.versao).toBe(it_.versao);
    expect(man!.versao).toBe(it_.versao);
    for (const [c, v] of Object.entries(man!.conceitos)) {
      expect(Object.keys(it_.conceitos)).toContain(c);
      for (const p of v.projecoes) {
        const f = resolve(P, p.arquivo);
        expect(existsSync(f), p.arquivo).toBe(true);
        expect(readFileSync(f).length, p.arquivo).toBe(p.bytes);
        expect(sha(f), p.arquivo).toBe(p.sha256);
      }
      expect(ix.conceitos[c].projecoes.map((p) => p.arquivo)).toEqual(v.projecoes.map((p) => p.arquivo));
    }
  });

  it("projeções geradas dos arquivos por DIST atuais (sha256 da origem)", { timeout: 180_000 }, () => {
    for (const [c, v] of Object.entries(man!.conceitos)) {
      expect(Object.keys(v.fontes_sha256).map(Number).sort((a, b) => a - b)).toEqual([...it_.conceitos[c].dists].sort((a, b) => a - b));
      for (const [d, h] of Object.entries(v.fontes_sha256)) expect(sha(resolve(DATA, "territorial", c, `${d}.json`)), `${c}/${d}`).toBe(h);
    }
  });

  it("cada bloco é idêntico ao que o navegador reduzia de cada DIST, e a junção nacional é idêntica", { timeout: 600_000 }, () => {
    for (const [c, v] of Object.entries(ix.conceitos)) {
      const brutos = new Map<number, ConceitoTerritorialArquivo>();
      const bruto = (d: number) => {
        if (!brutos.has(d)) brutos.set(d, json<ConceitoTerritorialArquivo>(resolve(DATA, "territorial", c, `${d}.json`)));
        return brutos.get(d)!;
      };
      for (const pi of v.projecoes) {
        const p = json<ProjecaoArquivo>(resolve(P, pi.arquivo));
        expect(p.dims).toEqual(pi.dims);
        const ds = p.partes.map((b) => b.dist).slice(0, AMOSTRA);
        const novo = partesDaProjecao(p, new Set(ds), p.dims);
        const antigo = ds.map((d) => reduzirTerritorial(bruto(d), p.dims));
        expect(novo.length).toBe(antigo.length);
        novo.forEach((x, i) => {
          const y = antigo[i];
          expect(x.dist, `${pi.arquivo} DIST ${y.dist}`).toBe(y.dist);
          expect(x.cubos.territorial, `${pi.arquivo} DIST ${y.dist}`).toEqual(y.cubos.territorial);
          expect(x.valores, `${pi.arquivo} DIST ${y.dist}`).toEqual(y.valores);
          expect(x.rotulos, `${pi.arquivo} DIST ${y.dist}`).toEqual(y.rotulos);
          expect(x.a1PorTuc ?? null).toEqual(y.a1PorTuc ?? null);
          expect(x.cobertura_incompleta ?? null).toEqual(y.cobertura_incompleta ?? null);
        });
        expect(mesclarTerritorial(novo)).toEqual(mesclarTerritorial(antigo));
      }
      brutos.clear();
    }
  });

  it("redução no navegador a partir de projeção com dimensões a mais: mesmos códigos e totais por categoria e por DIST", { timeout: 300_000 }, () => {
    const casos: Array<[string, string[]]> = [["transformadores", ["sub", "tipo"]], ["seccionamento", ["ctmt", "tipo"]], ["transformadores", ["municipio", "area", "tipo"]]];
    for (const [c, manter] of casos) {
      const pi = escolherProjecao(ix, it_.versao, c, manter);
      expect(pi, `${c} ${manter}`).not.toBeNull();
      const p = json<ProjecaoArquivo>(resolve(P, pi!.arquivo));
      const ds = p.partes.map((b) => b.dist).slice(0, Math.min(AMOSTRA, 30));
      const novo = mesclarTerritorial(partesDaProjecao(p, new Set(ds), manter))!;
      const antigo = mesclarTerritorial(ds.map((d) => reduzirTerritorial(json<ConceitoTerritorialArquivo>(resolve(DATA, "territorial", c, `${d}.json`)), manter)))!;
      expect(novo.valores).toEqual(antigo.valores);
      expect(novo.cubos.territorial.dims).toEqual(antigo.cubos.territorial.dims);
      expect(novo.cubos.territorial.rows.length).toBe(antigo.cubos.territorial.rows.length);
      for (const m of novo.medidas) {
        const a = agregarPorDist(novo, { filtro: {} }, m)!, b = agregarPorDist(antigo, { filtro: {} }, m)!;
        for (const [d, x] of b) { if (x === null) expect(a.get(d)).toBeNull(); else expect(a.get(d)).toBeCloseTo(x, 6); }
        const ca = distribuicao(novo, manter[0], { filtro: {} }, m, null)!.categorias, cb = distribuicao(antigo, manter[0], { filtro: {} }, m, null)!.categorias;
        expect(ca.map((x) => x.code)).toEqual(cb.map((x) => x.code));
        ca.forEach((x, i) => { if (cb[i].v === null) expect(x.v).toBeNull(); else expect(x.v).toBeCloseTo(cb[i].v!, 6); });
      }
    }
  });

  it("escolha: menor projeção que contém as dimensões; versão diferente ou combinação fora do plano -> caminho por DIST", () => {
    expect(escolherProjecao(ix, it_.versao, "transformadores", ["sub", "tipo"])?.dims).toEqual(expect.arrayContaining(["sub", "tipo"]));
    expect(escolherProjecao(ix, "outra-versao", "transformadores", ["sub", "tipo"])).toBeNull();
    expect(escolherProjecao(ix, it_.versao, "transformadores", ["sub", "fases"])).toBeNull();
    expect(escolherProjecao(ix, it_.versao, "transformadores", ["ctmt", "area", "tipo"])).toBeNull();
  });
});

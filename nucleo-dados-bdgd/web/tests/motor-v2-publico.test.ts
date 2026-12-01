/** Prova de que o perfil público do Motor V2 (termo 08) não expõe o que foi excluído.
 *
 * Gera o perfil com o MESMO código da build (scripts/motor-v2-publico.mjs → gerarProdutoPublico) a partir do produto interno
 * completo (114 DIST × 30 combinações) e varre cada arquivo que seria servido em /data/motor-v2/. */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CENARIOS_V2, PERFIL_PUBLICO_V2, projetada, validarDist, validarIndice, type DistV2, type SerieV2 } from "../src/lib/motor-v2";
// @ts-expect-error -- módulo .mjs da build, sem declaração de tipos
import { INCLUIDAS, RE_TAXA, filtrarDist, filtrarIndice, gerarProdutoPublico, limparMotivo } from "../scripts/motor-v2-publico.mjs";
// @ts-expect-error -- módulo .mjs da build, sem declaração de tipos
import { AUTORIZACAO_PUBLICACAO, modoMotorV2 } from "../scripts/motor-v2-modo.mjs";

const origem = resolve(__dirname, "../data-motor-v2");
const destino = mkdtempSync(join(tmpdir(), "motor-v2-publico-"));
const manifesto = gerarProdutoPublico(origem, destino);
afterAll(() => rmSync(destino, { recursive: true, force: true }));

const ler = (rel: string) => readFileSync(join(destino, rel), "utf8");
const servidos = ["indice.json", ...readdirSync(join(destino, "distribuidoras")).map((f) => `distribuidoras/${f}`)];
const ixPub = JSON.parse(ler("indice.json"));
const pub: DistV2[] = readdirSync(join(destino, "distribuidoras")).map((f) => JSON.parse(ler(`distribuidoras/${f}`)));
const ixInt = JSON.parse(readFileSync(join(origem, "indice.json"), "utf8"));
const internos: DistV2[] = readdirSync(join(origem, "distribuidoras")).map((f) => JSON.parse(readFileSync(join(origem, "distribuidoras", f), "utf8")));
const interno = (dist: number, o: string, m: string) => internos.find((d) => d.dist === dist)!.series.find((s) => s.objetivo === o && s.metrica === m)!;
// número com precisão total, inteiro e com o sinal: −0,51 (transição histórica observada) não é a taxa 0,51 de um cenário bloqueado
const contemNumero = (texto: string, v: number) => new RegExp(`(?<![-\\d.])${String(v).replace(/[.+-]/g, (c) => `\\${c}`)}(?![\\d])`).test(texto);
const json = (x: unknown) => JSON.parse(JSON.stringify(x));          // o JSON público grava -0 como 0
const EXCLUIDAS = ["consumidores|quantidade", "reguladores|potencia_kva", "trafo_dist|potencia_kva", "trafo_forca|potencia_kva", "trafo_medida|potencia_kva"];

describe("perfil público do Motor V2: o excluído não é servido", () => {
  it("serve exatamente índice + 114 distribuidoras, todos no perfil público e aceitos pela validação da interface", () => {
    expect(servidos).toHaveLength(115);
    expect(Object.keys(manifesto.arquivos).sort()).toEqual([...servidos].sort());
    expect(validarIndice(ixPub).perfil).toBe(PERFIL_PUBLICO_V2);
    for (const d of pub) expect(validarDist(d).perfil).toBe(PERFIL_PUBLICO_V2);
  });

  it("25 combinações por distribuidora; nenhuma série de consumidores reconciliados nem de kVA em arquivo algum", () => {
    expect(ixPub.objetivos).toHaveLength(25);
    for (const d of pub) {
      expect(d.series).toHaveLength(25);
      for (const s of d.series) expect(EXCLUIDAS).not.toContain(`${s.objetivo}|${s.metrica}`);
    }
    expect(ixPub.objetivos.map((o: SerieV2) => `${o.objetivo}|${o.metrica}`).filter((k: string) => EXCLUIDAS.includes(k))).toEqual([]);
    // as únicas menções às excluídas são a declaração do escopo no índice
    for (const f of servidos) {
      const t = ler(f);
      expect(t, f).not.toContain("consumidores_reconciliado");
      expect(t, f).not.toMatch(/"fonte":"nivel_B_potencia"/);
      const semDeclaracao = f === "indice.json" ? JSON.stringify({ ...ixPub, escopo_publico: null }) : t;
      expect(semDeclaracao, f).not.toContain("potencia_kva");
      expect(semDeclaracao, f).not.toMatch(/"objetivo":"consumidores"/);
    }
    expect(ixPub.escopo_publico.excluidas.map((o: { objetivo: string; metrica: string }) => `${o.objetivo}|${o.metrica}`).sort()).toEqual([...EXCLUIDAS].sort());
  });

  it("nenhum total de cenário extremo: agregados só do Moderado", () => {
    const t = ler("indice.json");
    expect(t).not.toMatch(/"total_2030"\s*:/);
    expect(t).not.toContain("n_series_total");
    expect(t).not.toContain("agregado_extremos");
    for (const o of ixPub.objetivos) expect(Object.keys(o).filter((k) => /total/.test(k)).sort()).toEqual(["rotulo_total", "total_2030_moderado_todas"]);
  });

  it("cenário bloqueado não é reconstruível: sem valores, sem taxa original, sem crescimento e sem taxa citada no texto", () => {
    let bloqueados = 0, corrigidos = 0;
    for (const d of pub) for (const s of d.series) {
      const orig = interno(d.dist, s.objetivo, s.metrica);
      const texto = JSON.stringify(s);
      expect(texto, `${d.dist} ${s.objetivo}`).not.toMatch(RE_TAXA);
      for (const c of ["Conservador", "Agressivo"] as const) {
        const x = s.plausibilidade?.cenarios?.[c];
        const ox = orig.plausibilidade?.cenarios?.[c];
        const naoPublicado = !projetada(s) || s.cenarios_status?.[c] === "BLOQUEADO";
        if (naoPublicado && x) {
          bloqueados += 1;
          expect(x.g).toBeNull(); expect(x.g_pub).toBeNull();
          expect(s.cenarios_meta?.crescimento_log1p?.[c.toLowerCase()] ?? null).toBeNull();
          if (s.cenarios) expect(s.cenarios[c]).toBeNull();
          // a taxa original (precisão total) não aparece em lugar nenhum do arquivo servido
          if (ox?.g != null && ox.g !== 0) expect(contemNumero(texto, ox.g), `${d.dist} ${s.objetivo} ${c} g=${ox.g}`).toBe(false);
        }
        if (x?.estado === "CORRIGIDO" && projetada(s)) {
          corrigidos += 1;
          expect(x.g).toBe(x.g_pub);
          expect(s.cenarios_meta!.crescimento_log1p[c.toLowerCase()]).toBe(x.g_pub);
          if (ox?.g != null && ox.g !== ox.g_pub) expect(contemNumero(texto, ox.g), `${d.dist} ${s.objetivo} ${c} g=${ox.g}`).toBe(false);
        }
      }
      if (s.estado === "BLOQUEIO_PLAUSIBILIDADE") { expect(s.cenarios).toBeNull(); expect(s.modelo).toBeNull(); expect(s.cenarios_meta).toBeNull(); }
    }
    expect(bloqueados).toBeGreaterThan(200);
    expect(corrigidos).toBe(ixPub.resumo.cobertura_previsao.cenarios_extremos_corrigidos);
    expect(corrigidos).toBeGreaterThan(0);
  });

  it("achados do Codex (revisão 1): nada de evidência quantitativa do portão, transição atípica ou covariável na âncora", () => {
    let termos = 0;
    for (const d of pub) for (const s of d.series) {
      for (const c of ["Conservador", "Agressivo"] as const) expect(s.plausibilidade?.cenarios?.[c]?.evidencias ?? null, `${d.dist} ${s.objetivo}`).toBeNull();
      expect(s.cenarios_meta?.transicoes_atipicas_excluidas ?? []).toEqual([]);
      for (const x of s.modelo?.coeficientes?.termos ?? []) { termos += 1; expect(x.valor_na_ancora).toBeNull(); }
    }
    expect(termos).toBeGreaterThan(0);
    // reprodução do revisor: DIST 2381 alimentadores (log_consumidores na âncora) e DIST 11825 geradores (transição 44 → 86)
    const al = pub.find((d) => d.dist === 2381)!.series.find((s) => s.objetivo === "alimentadores")!;
    expect(JSON.stringify(al)).not.toContain("10.274982");
    const ge = pub.find((d) => d.dist === 11825)!.series.find((s) => s.objetivo === "geradores")!;
    expect(ge.plausibilidade?.cenarios?.Agressivo?.evidencias ?? null).toBeNull();
    for (const f of servidos) expect(ler(f), f).not.toMatch(/"transicao"|"valor_na_ancora":-?\d|"janela_recente"|"passo_relevante"/);
  });

  it("listas de permissão: campo novo do exportador e combinação não autorizada não atravessam o filtro", () => {
    const d = internos.find((x) => x.dist === 6600)!;
    const s0 = d.series.find((s) => INCLUIDAS.has(`${s.objetivo}|${s.metrica}`) && s.plausibilidade?.cenarios?.Agressivo && s.cenarios_meta && s.erros)!;
    const novo = { ...s0, auditoria: { valor_original: 999 }, modelo: { ...s0.modelo, auditoria_interna: { valor_original: 999 } },
      plausibilidade: { ...s0.plausibilidade, extra: 999, cenarios: { ...s0.plausibilidade!.cenarios, Agressivo: { ...s0.plausibilidade!.cenarios.Agressivo, segredo: 999 } } },
      cenarios_meta: { ...s0.cenarios_meta, extra: 999 }, erros: { ...s0.erros, extra: 999 } };
    const desconhecida = { ...s0, objetivo: "baterias", metrica: "quantidade" };
    const f = filtrarDist({ ...d, extra: 999, series: [novo, desconhecida] });
    expect(f.series).toHaveLength(1);
    expect(JSON.stringify(f)).not.toContain("999");
    // objetos aninhados do índice (estados do contrato, estados e completude de cada objetivo, grupos)
    const ix2 = { ...ixInt, extra: "SENTINELA_INTERNA", estados: { ...ixInt.estados, PROJETADA_BASELINE: { ...ixInt.estados.PROJETADA_BASELINE, auditoria_interna: "SENTINELA_INTERNA" } },
      objetivos: ixInt.objetivos.map((o: Record<string, unknown>) => ({ ...o, estados: { ...(o.estados as object), extra: { v: "SENTINELA_INTERNA" }, EXTRA_NUMERICO: 987654321 }, completude_cenarios: { ...(o.completude_cenarios as object), extra: "SENTINELA_INTERNA", EXTRA_NUMERICO: 987654321 } })),
      estados_extra: { NOVO_ESTADO: { rotulo: "SENTINELA_INTERNA" } } };
    ix2.estados = { ...ix2.estados, NOVO_ESTADO: { rotulo: "SENTINELA_INTERNA", descricao: "", com_valores: true } };
    const f2 = JSON.stringify(filtrarIndice(ix2, pub));
    expect(f2).not.toContain("SENTINELA_INTERNA");
    expect(f2).not.toContain("EXTRA_NUMERICO");
    expect(f2).not.toContain("NOVO_ESTADO");
    expect(INCLUIDAS.size).toBe(25);
  });

  it("integridade: histórico, cenários publicados, estado, modelo e erros idênticos ao produto interno", () => {
    for (const d of pub) for (const s of d.series) {
      const o = interno(d.dist, s.objetivo, s.metrica);
      expect(s.historico).toEqual(o.historico);
      expect(s.estado).toBe(o.estado);
      expect(s.entra_em_totais).toBe(o.entra_em_totais);
      // modelo: mesma escolha, mecanismo e coeficientes; só os valores das covariáveis na âncora saem
      expect(s.modelo?.id ?? null).toBe(o.modelo?.id ?? null);
      expect(s.modelo?.mecanismo ?? null).toBe(o.modelo?.mecanismo ?? null);
      expect(s.modelo?.coeficientes?.termos?.map((x) => x.coeficiente) ?? null).toEqual(json(o.modelo?.coeficientes?.termos?.map((x) => x.coeficiente) ?? null));
      expect(s.erros).toEqual(json(o.erros));
      expect(s.completude_cenarios.estado).toBe(o.completude_cenarios.estado);
      for (const c of CENARIOS_V2) expect(s.cenarios?.[c] ?? null).toEqual(o.cenarios?.[c] ?? null);
    }
    for (const o of ixPub.objetivos) {
      const i = ixInt.objetivos.find((x: SerieV2) => x.objetivo === o.objetivo && x.metrica === o.metrica);
      expect(o.total_2030_moderado_todas).toBe(i.total_2030_moderado_todas);
      expect(o.estados).toEqual(i.estados);
    }
  });

  it("cobertura e exclusões declaradas batem com o que é servido", () => {
    const r = ixPub.resumo;
    const todas = pub.flatMap((d) => d.series);
    expect(r.universo).toMatchObject({ dist: 114, objetivos_metricas_catalogo: 25, combinacoes: 2850 });
    expect(r.cobertura_previsao.com_15_valores).toBe(todas.filter((s) => projetada(s) && CENARIOS_V2.every((c) => s.cenarios?.[c])).length);
    const semProj = pub.filter((d) => !d.series.some(projetada)).map((d) => d.dist).sort((a, b) => a - b);
    expect(ixPub.escopo_publico.distribuidoras_sem_projecao.map((x: { dist: number }) => x.dist).sort((a: number, b: number) => a - b)).toEqual(semProj);
    expect(r.dist_com_alguma_projecao).toBe(114 - semProj.length);
    for (const d of ixPub.dists) expect(d.series).toBe(25);
    expect(ixPub.escopo_publico.motor_publicado).toMatch(/não constituem homologação do Motor V2/);
    expect(ixPub.limitacoes.join(" ")).not.toMatch(/reguladores/i);
    expect(ixPub.status_publicacao).toMatch(/NAO_HOMOLOGADO/);
  });

  it("determinístico: duas gerações produzem os mesmos arquivos", () => {
    const outro = mkdtempSync(join(tmpdir(), "motor-v2-publico-"));
    try { expect(gerarProdutoPublico(origem, outro).arquivos).toEqual(manifesto.arquivos); } finally { rmSync(outro, { recursive: true, force: true }); }
  });
});

describe("regra do portão (scripts/motor-v2-modo.mjs)", () => {
  it("publicação só na produção e com a autorização literal do termo 08; preview é homologação; o resto fica fechado", () => {
    expect(modoMotorV2({})).toBe("");
    expect(modoMotorV2({ VERCEL_ENV: "production" })).toBe("");
    expect(modoMotorV2({ VERCEL_ENV: "production", MOTOR_V2_PUBLICACAO: "true" })).toBe("");
    expect(modoMotorV2({ VERCEL_ENV: "development", MOTOR_V2_PUBLICACAO: AUTORIZACAO_PUBLICACAO })).toBe("");
    expect(modoMotorV2({ VERCEL_ENV: "production", MOTOR_V2_PUBLICACAO: AUTORIZACAO_PUBLICACAO })).toBe("publicacao");
    expect(modoMotorV2({ VERCEL_ENV: "preview" })).toBe("homologacao");
    // achado 1 do Codex: na produção, NEXT_PUBLIC_MOTOR_V2 não abre nada sem a autorização literal
    expect(modoMotorV2({ VERCEL_ENV: "production", NEXT_PUBLIC_MOTOR_V2: "homologacao" })).toBe("");
    expect(modoMotorV2({ VERCEL_ENV: "production", NEXT_PUBLIC_MOTOR_V2: "publicacao" })).toBe("");
    expect(modoMotorV2({ VERCEL_ENV: "production", NEXT_PUBLIC_MOTOR_V2: "homologacao", MOTOR_V2_PUBLICACAO: AUTORIZACAO_PUBLICACAO })).toBe("publicacao");
    expect(modoMotorV2({ NEXT_PUBLIC_MOTOR_V2: "publicacao" })).toBe("");
    expect(modoMotorV2({ NEXT_PUBLIC_MOTOR_V2: "publicacao", MOTOR_V2_PUBLICACAO: AUTORIZACAO_PUBLICACAO })).toBe("publicacao");
    expect(modoMotorV2({ NEXT_PUBLIC_MOTOR_V2: "homologacao" })).toBe("homologacao");
    expect(AUTORIZACAO_PUBLICACAO).toBe("experimental-termo-08");
  });

  it("limpeza de motivos: corrigido e bloqueado perdem as taxas, o resto do texto fica", () => {
    expect(limparMotivo("taxa extrema -0.005 a.a. substituida por -0.002 a.a., o que a propria serie demonstrou")).toBe("taxa extrema substituida pela taxa publicada, o que a propria serie demonstrou");
    expect(limparMotivo("trajetoria moderada (1.806 a.a.) fora do suporte")).toBe("trajetoria moderada fora do suporte");
    expect(limparMotivo("cresce 0,5 a.a.")).not.toMatch(RE_TAXA);
    expect(limparMotivo("dentro do suporte empirico")).toBe("dentro do suporte empirico");
  });
});

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AVISO_PUBLICO_CENARIOS, CENARIOS_V2, ESTADOS_PROJETADOS, SCHEMA_MOTOR_V2, csvGrupoV2, csvSerieV2, escHtml, foraDoEscopoProposto, motorV2Habilitado, notasDecisoesV2, projetada, somaGrupo, validarDist, validarIndice,
  type DistV2, type SerieV2,
} from "../src/lib/motor-v2";

const raiz = resolve(__dirname, "../data-motor-v2");
const indice = validarIndice(JSON.parse(readFileSync(join(raiz, "indice.json"), "utf8")));
const arquivos = readdirSync(join(raiz, "distribuidoras")).filter((f) => f.endsWith(".json"));
const dists: DistV2[] = arquivos.map((f) => validarDist(JSON.parse(readFileSync(join(raiz, "distribuidoras", f), "utf8"))));
const ESTADOS = ["PROJETADA_EXPERIMENTAL", "PROJETADA_BASELINE", "SEM_ANCORA_2025", "HISTORICO_INSUFICIENTE", "DADO_NAO_HOMOLOGADO",
  "SEM_PUBLICACAO", "SUCESSAO_SOCIETARIA", "NAO_APLICAVEL", "SEM_SEMANTICA_FISICA_HOMOGENEA", "BLOQUEIO_PLAUSIBILIDADE", "BLOQUEIO_TECNICO"];

describe("produto do Motor V2 (data-motor-v2, homologação)", () => {
  it("cobre o universo do contrato: 114 DIST, catálogo inteiro, todo registro com estado documentado", () => {
    expect(indice.schema).toBe(SCHEMA_MOTOR_V2);
    expect(indice.status_publicacao).toMatch(/NAO_PUBLICAVEL_EM_PRODUCAO/);
    expect(dists).toHaveLength(114);
    expect(indice.resumo.universo.objetivos_metricas_catalogo).toBe(29);
    expect(indice.resumo.cobertura_processamento.fracao).toBe(1);
    expect(indice.resumo.bloqueio_tecnico).toBe(0);
    const n = indice.objetivos.length;
    for (const d of dists) {
      expect(d.series).toHaveLength(n);
      for (const s of d.series) {
        expect(ESTADOS).toContain(s.estado);
        expect(s.motivo.length > 0 || projetada(s)).toBe(true);
      }
    }
  });

  it("série com os 15 valores só quando nenhum cenário foi bloqueado; valores não negativos, inteiros nas contagens e ordenados", () => {
    let n = 0, parciais = 0;
    for (const d of dists) for (const s of d.series.filter(projetada)) {
      const bloqueados = CENARIOS_V2.filter((c) => s.cenarios_status![c] === "BLOQUEADO");
      if (bloqueados.length) parciais += 1; else n += 1;
      for (const c of CENARIOS_V2) expect(s.cenarios![c] === null).toBe(s.cenarios_status![c] === "BLOQUEADO");
      for (let i = 0; i < 5; i += 1) {
        const [c0, m0, a0] = CENARIOS_V2.map((c) => s.cenarios![c]?.[i] ?? null);
        if (c0 != null) expect(c0).toBeLessThanOrEqual(m0! + 1e-6);
        if (a0 != null) expect(m0!).toBeLessThanOrEqual(a0 + 1e-6);
      }
      expect(s.modelo?.homologado).toBe(false);
    }
    expect(n).toBe(indice.resumo.cobertura_previsao.com_15_valores);
    expect(parciais).toBe(indice.resumo.cobertura_previsao.com_moderado_e_extremo_bloqueado);
  });

  it("série sem projeção nunca traz números; ausência histórica fica null, nunca zero inventado", () => {
    for (const d of dists) for (const s of d.series) {
      if (!projetada(s)) { expect(s.cenarios).toBeNull(); expect(s.modelo).toBeNull(); }
      for (const [, v, est] of s.historico) if (v === 0) expect(est).toMatch(/zero_verificado|observado|extraido|utilizavel/);
    }
  });

  it("Consumidores contém UCBT em toda célula com as duas séries ancoradas em 2025", () => {
    let celulas = 0;
    for (const d of dists) {
      const c = d.series.find((s) => s.objetivo === "consumidores");
      const u = d.series.find((s) => s.objetivo === "ucbt");
      if (!c?.cenarios || !u?.cenarios || c.ancora !== 2025 || u.ancora !== 2025) continue;
      for (const k of CENARIOS_V2) {
        expect(c.cenarios_status![k] === "BLOQUEADO").toBe(u.cenarios_status![k] === "BLOQUEADO");   // a block on one blocks both (Consumidores = UCBT + complemento)
        c.cenarios[k]?.forEach((v, i) => { celulas += 1; expect(v!).toBeGreaterThanOrEqual(u.cenarios![k]![i]!); });
      }
    }
    expect(celulas).toBeGreaterThan(1000);
  });

  it("incorporadas e códigos de sucessão não aparecem como empresa ativa", () => {
    for (const dist of [6611, 6612, 70, 397]) {
      const d = dists.find((x) => x.dist === dist)!;
      expect(d.series.every((s) => s.estado === "SUCESSAO_SOCIETARIA")).toBe(true);
    }
  });

  it("totais nacionais: PARCIAL quando falta DIST aplicável; potência de reguladores sem total", () => {
    const reg = indice.objetivos.find((o) => o.objetivo === "reguladores" && o.metrica === "potencia_kva")!;
    expect(reg.total_2030).toBeNull();
    expect(indice.objetivos.find((o) => o.objetivo === "trafo_medida" && o.metrica === "potencia_kva")!.estados.NAO_APLICAVEL).toBeGreaterThan(0);
    for (const o of indice.objetivos.filter((x) => x.total_2030)) {
      const faltam = (o.estados.SEM_ANCORA_2025 ?? 0) + (o.estados.DADO_NAO_HOMOLOGADO ?? 0) + (o.estados.HISTORICO_INSUFICIENTE ?? 0) + (o.estados.SEM_PUBLICACAO ?? 0);
      if (faltam) expect(o.rotulo_total).toBe("PARCIAL");
    }
  });

  it("outliers auditados: torres, seccionalizadores e transformadores de medida não publicam extremos sem evidência", () => {
    const get = (dist: number, o: string, m = "quantidade") => dists.find((d) => d.dist === dist)!.series.find((x) => x.objetivo === o && x.metrica === m)!;
    for (const [dist, o] of [[86, "torres"], [5356, "torres"], [405, "seccionalizadores"], [5697, "seccionalizadores"], [370, "trafo_medida"], [5707, "trafo_medida"]] as [number, string][]) {
      const x = get(dist, o);
      expect(x.cenarios_status!.Agressivo, `${dist} ${o}`).toBe("BLOQUEADO");
      expect(x.cenarios!.Agressivo).toBeNull();
      expect(x.plausibilidade!.cenarios.Agressivo.motivo).toBeTruthy();
    }
    for (const o of ["torres", "seccionalizadores", "trafo_medida"]) {
      for (const d of dists) {
        const x = d.series.find((s) => s.objetivo === o && s.metrica === "quantidade")!;
        const a = x.cenarios?.Agressivo?.[4];
        if (a != null && x.valor_ancora) expect(a / x.valor_ancora, `${d.dist} ${o}`).toBeLessThan(30);
      }
    }
  });

  it("todo cenário corrigido traz método e proveniência; todo bloqueado traz classe e motivo", () => {
    let corr = 0, bloq = 0;
    for (const d of dists) for (const s of d.series.filter(projetada)) for (const c of ["Conservador", "Agressivo"] as const) {
      const p = s.plausibilidade?.cenarios?.[c];
      if (s.cenarios_status![c] === "CORRIGIDO") { corr += 1; expect(p?.g_pub).not.toBeNull(); expect(p?.motivo).toMatch(/serie demonstrou|propria serie/); expect(p?.classe).toBe("PLAUSIVEL_COM_EVIDENCIA"); }
      if (s.cenarios_status![c] === "BLOQUEADO") { bloq += 1; expect(p?.classe).toBeTruthy(); expect(p?.motivo).toBeTruthy(); }
    }
    expect(corr).toBe(indice.resumo.cobertura_previsao.cenarios_extremos_corrigidos);
    expect(bloq).toBeGreaterThan(0);
  });

  it("série bloqueada inteira não tem cenários e tem motivo; totais nunca somam bloqueados", () => {
    for (const d of dists) for (const s of d.series.filter((x) => x.estado === "BLOQUEIO_PLAUSIBILIDADE")) {
      expect(s.cenarios).toBeNull(); expect(s.motivo.length).toBeGreaterThan(10); expect(s.entra_em_totais).toBe(false);
    }
    for (const o of indice.objetivos.filter((x) => x.total_2030 && x.n_series_total)) {
      const t = o.total_2030!;
      expect(t.Conservador!, o.objetivo).toBeLessThanOrEqual(t.Moderado! + 1e-6); expect(t.Moderado!, o.objetivo).toBeLessThanOrEqual(t.Agressivo! + 1e-6);
      for (const c of CENARIOS_V2) {
        const soma = dists.reduce((t, d) => { const x = d.series.find((s) => s.objetivo === o.objetivo && s.metrica === o.metrica); return t + (x?.entra_em_totais && CENARIOS_V2.every((k) => x.cenarios_status![k] !== "BLOQUEADO") ? x.cenarios?.[c]?.[4] ?? 0 : 0); }, 0);
        if (o.objetivo !== "consumidores") expect(Math.abs(soma - (o.total_2030![c] ?? 0)), `${o.objetivo} ${c}`).toBeLessThanOrEqual(Math.max(1, 1e-6 * soma));
      }
    }
  });

  it("não expõe identificador individual nem credencial; arquivos pequenos para carga sob demanda", () => {
    for (const f of ["indice.json", ...arquivos.map((a) => `distribuidoras/${a}`)]) {
      const t = readFileSync(join(raiz, f), "utf8");
      expect(t).not.toMatch(/COD_ID|PAC_1|\bCPF\b|password|token|secret|BEGIN [A-Z ]*KEY/i);
      expect(statSync(join(raiz, f)).size).toBeLessThan(200_000);
    }
  });
});

describe("regras da interface do Motor V2", () => {
  // completude derivada dos cenários do fixture (o exportador a publica; validarDist confere)
  const comCompletude = (x: Omit<SerieV2, "completude_cenarios"> & Partial<Pick<SerieV2, "completude_cenarios">>): SerieV2 => {
    const pub = CENARIOS_V2.filter((c) => x.cenarios?.[c]);
    return { ...x, completude_cenarios: x.completude_cenarios ?? { estado: pub.length === 3 ? "COMPLETA" : pub.length ? "PARCIAL" : "SEM_PREVISAO", publicados: pub, nao_publicados: {} } };
  };
  const serie = (over: Partial<SerieV2>): SerieV2 => comCompletude({
    objetivo: "postes", metrica: "quantidade", nome: "Postes", familia: "Estruturas", unidade: "itens", natureza: "discrete_count", variante: null,
    estado: "PROJETADA_BASELINE", classe: null, motivo: "", fonte: "nivel_B", historico: [[2024, 10, "observado"], [2025, 11, "observado"]], ancora: 2025,
    horizonte_real: "1..5", valor_ancora: 11, entra_em_totais: true, modelo: null, erros: null, baselines: null, melhor_baseline_medido: null, ganho_vs_melhor_baseline: null,
    cenarios: { Conservador: [11, 11, 11, 11, 11], Moderado: [12, 13, 14, 15, 16], Agressivo: [13, 15, 17, 19, 21] }, cenarios_status: { Conservador: "ACEITO", Moderado: "ACEITO", Agressivo: "ACEITO" },
    plausibilidade: null, cenarios_meta: null, ...over,
  } as SerieV2);

  it("portão fechado por padrão e aberto só com NEXT_PUBLIC_MOTOR_V2=homologacao", () => {
    expect(motorV2Habilitado(undefined)).toBe(false);
    expect(motorV2Habilitado("")).toBe(false);
    expect(motorV2Habilitado("producao")).toBe(false);
    expect(motorV2Habilitado("homologacao")).toBe(true);
  });

  it("soma de grupo: completa só com todas as DIST; ausente nunca vira zero", () => {
    const a = { dist: 1, empresa: "A", serie: serie({}) };
    const b = { dist: 2, empresa: "B", serie: serie({ estado: "SEM_ANCORA_2025", entra_em_totais: false, ancora: 2023 }) };
    expect(somaGrupo([a, { ...a, dist: 3, empresa: "C" }], "Moderado")).toMatchObject({ rotulo: "COMPLETO", incluidas: 2, total: [24, 26, 28, 30, 32] });
    const p = somaGrupo([a, b, { dist: 4, empresa: "D", serie: undefined }], "Moderado");
    expect(p.rotulo).toBe("PARCIAL");
    expect(p.faltam).toEqual(["B", "D"]);
    expect(p.total).toEqual([12, 13, 14, 15, 16]);
    expect(somaGrupo([{ dist: 9, empresa: "Z", serie: undefined }], "Moderado").total).toBeNull();
    const reg = serie({ objetivo: "reguladores", metrica: "potencia_kva", unidade: "kVA", natureza: "continuous_power" });
    expect(somaGrupo([{ dist: 1, empresa: "A", serie: reg }], "Moderado").rotulo).toBe("NAO_SOMAVEL");
  });

  it("histórico com ano ausente não é somado como zero no grupo", () => {
    const a = { dist: 1, empresa: "A", serie: serie({ historico: [[2024, null, "ausente"], [2025, 11, "observado"]] }) };
    const g = somaGrupo([a, { dist: 2, empresa: "B", serie: serie({}) }], "Moderado");
    expect(g.hist.has(2024)).toBe(false);
    expect(g.hist.get(2025)).toBe(22);
  });

  it("CSV respeita o recorte e deixa N/D vazio", () => {
    const csv = csvSerieV2({ dist: 1, empresa: "A; B" }, serie({ historico: [[2024, null, "ausente:PUBLICACAO_NAO_LOCALIZADA"], [2025, 11, "observado"]] }));
    const linhas = csv.trim().split("\n");
    expect(linhas).toHaveLength(1 + 2 + 15);
    expect(linhas[1]).toContain(';2024;observado;;;ausente:PUBLICACAO_NAO_LOCALIZADA;');
    expect(linhas[1]).toContain('"A; B"');
    expect(csv).toContain("experimental_nao_homologado");
  });

  it("CSV: aviso público em toda linha projetada e vazio no histórico; aviso sem separador que quebre o CSV", () => {
    expect(AVISO_PUBLICO_CENARIOS).not.toMatch(/[;"\n]/);
    const linhas = csvSerieV2({ dist: 1, empresa: "A" }, serie({})).trim().split("\n").map((l) => l.split(";"));
    expect(linhas[0].at(-1)).toBe("aviso");
    for (const l of linhas.slice(1)) expect(l.at(-1)).toBe(l[8] === "projecao" ? AVISO_PUBLICO_CENARIOS : "");
  });

  it("CSV de grupo: só a soma Moderada, cobertura e lista do que ficou fora; nenhum extremo agregado", () => {
    const a = { dist: 1, empresa: "A", serie: serie({}) };
    const g = somaGrupo([a, { dist: 2, empresa: "B", serie: undefined }], "Moderado");
    const linhas = csvGrupoV2("Grupo X", serie({}), g, [2026, 2027, 2028, 2029, 2030], 2).trim().split("\n").map((l) => l.split(";"));
    const proj = linhas.filter((l) => l[5] === "projecao_soma");
    expect(proj.map((l) => l[6])).toEqual(Array(5).fill("Moderado"));
    expect(proj.map((l) => Number(l[7]))).toEqual(g.total);
    for (const l of linhas.slice(1)) { expect(l[8]).toBe("PARCIAL"); expect(l[9]).toBe("1"); expect(l[10]).toBe("2"); expect(l[11]).toBe("B (sem registro desta combinação)"); }
    expect(linhas.flat().join(";")).not.toMatch(/Conservador|Agressivo/);
  });

  it("notas das diretrizes técnicas: consumidores reconciliados, TUC 570 por EQ, reguladores e ponte Celesc", () => {
    expect(notasDecisoesV2({ objetivo: "consumidores", metrica: "quantidade", variante: null, fonte: "consumidores_reconciliado" }).join()).toMatch(/não substituem a série pública/);
    expect(notasDecisoesV2({ objetivo: "consumidores", metrica: "quantidade", variante: null, fonte: "contrato" })).toEqual([]);
    expect(notasDecisoesV2({ objetivo: "trafo_forca", metrica: "potencia_kva", variante: "trafo_forca_kva", fonte: "nivel_B_potencia" }).join()).toMatch(/\(EQ\)/);
    expect(notasDecisoesV2({ objetivo: "reguladores", metrica: "potencia_kva", variante: "reguladores_kva_passante", fonte: "nivel_B_potencia" }).join()).toMatch(/passante/);
    expect(notasDecisoesV2({ objetivo: "chaves", metrica: "quantidade", variante: null, fonte: "nivel_B" }, 5697).join()).toMatch(/Celesc 2023/);
    expect(notasDecisoesV2({ objetivo: "chaves", metrica: "quantidade", variante: null, fonte: "nivel_B" }, 6600)).toEqual([]);
  });

  it("escopo proposto do termo 08: exclui consumidores e potências em kVA; mantém contagens e km", () => {
    const fora = indice.objetivos.filter((o) => foraDoEscopoProposto(o)).map((o) => `${o.objetivo}|${o.metrica}`).sort();
    expect(fora).toEqual(["consumidores|quantidade", "reguladores|potencia_kva", "trafo_dist|potencia_kva", "trafo_forca|potencia_kva", "trafo_medida|potencia_kva"]);
    expect(foraDoEscopoProposto({ objetivo: "rede_mt", metrica: "extensao_km" })).toBeNull();
    expect(foraDoEscopoProposto({ objetivo: "ucbt", metrica: "quantidade" })).toBeNull();
  });

  it("a DIST da ponte Celesc existe no produto e é a Celesc", () => {
    expect(dists.find((d) => d.dist === 5697)?.empresa).toMatch(/Celesc/);
  });

  it("soma de grupo: cenário bloqueado deixa a DIST fora daquele cenário e rotula PARCIAL", () => {
    const a = { dist: 1, empresa: "A", serie: serie({}) };
    const b = { dist: 2, empresa: "B", serie: serie({ cenarios: { Conservador: [11, 11, 11, 11, 11], Moderado: [12, 13, 14, 15, 16], Agressivo: null }, cenarios_status: { Conservador: "ACEITO", Moderado: "ACEITO", Agressivo: "BLOQUEADO" } }) };
    // os três totais somam o mesmo conjunto (DIST com os três cenários): a ordem Conservador ≤ Moderado ≤ Agressivo é preservada
    for (const c of CENARIOS_V2) expect(somaGrupo([a, b], c)).toMatchObject({ rotulo: "PARCIAL", incluidas: 1, faltam: ["B"] });
    expect(somaGrupo([a, b], "Agressivo").total).toEqual([13, 15, 17, 19, 21]);
    expect(somaGrupo([a, b], "Moderado").motivos).toEqual({ B: "um cenário extremo bloqueado" });
  });

  it("soma Moderada dos agregados: extremo bloqueado NÃO tira a DIST; ausência e âncora anterior saem com o motivo", () => {
    const a = { dist: 1, empresa: "A", serie: serie({}) };
    const b = { dist: 2, empresa: "B", serie: serie({ cenarios: { Conservador: [11, 11, 11, 11, 11], Moderado: [12, 13, 14, 15, 16], Agressivo: null }, cenarios_status: { Conservador: "ACEITO", Moderado: "ACEITO", Agressivo: "BLOQUEADO" } }) };
    const c = { dist: 3, empresa: "C", serie: serie({ estado: "SEM_ANCORA_2025", entra_em_totais: false }) };
    const g = somaGrupo([a, b, c, { dist: 4, empresa: "D", serie: undefined }], "Moderado", "moderado");
    expect(g).toMatchObject({ incluidas: 2, rotulo: "PARCIAL", faltam: ["C", "D"] });
    expect(g.total).toEqual(a.serie.cenarios!.Moderado!.map((v, i) => v! + b.serie.cenarios!.Moderado![i]!));
    expect(g.motivos).toEqual({ C: "âncora anterior a 2025", D: "sem registro desta combinação" });
  });

  it("CSV lido com parser: campos com ;, aspas, CR, LF e CRLF voltam íntegros e toda linha tem 16 colunas", () => {
    const lerCsv = (txt: string) => {           // parser RFC 4180 com separador ;
      const linhas: string[][] = []; let campo = ""; let linha: string[] = []; let q = false;
      for (let i = 0; i < txt.length; i += 1) {
        const ch = txt[i];
        if (q) { if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i += 1; } else q = false; } else campo += ch; }
        else if (ch === '"') q = true;
        else if (ch === ";") { linha.push(campo); campo = ""; }
        else if (ch === "\r" || ch === "\n") {                // CR, LF ou CRLF fora de aspas encerram o registro
          if (ch === "\r" && txt[i + 1] === "\n") i += 1;
          linha.push(campo); linhas.push(linha); linha = []; campo = "";
        } else campo += ch;
      }
      if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
      return linhas;
    };
    // o parser detecta o defeito antigo: CR sem aspas quebra o registro (2 colunas + resto)
    expect(lerCsv("a;b\rc;d\n")).toEqual([["a", "b"], ["c", "d"]]);
    expect(lerCsv('a;"b\rc"\n')).toEqual([["a", "b\rc"]]);
    for (const nome of ["A; B", 'A "B"', "A\rB", "A\nB", "A\r\nB"]) {
      const linhas = lerCsv(csvSerieV2({ dist: 1, empresa: nome }, serie({})));
      expect(linhas.every((l) => l.length === 16)).toBe(true);
      expect(linhas.slice(1).every((l) => l[1] === nome)).toBe(true);
    }
  });

  it("índice: ano fora do contrato (texto, HTML) é recusado antes de chegar a eixo ou tooltip", () => {
    const base = JSON.parse(readFileSync(join(raiz, "indice.json"), "utf8"));
    expect(() => validarIndice({ ...base, anos_historicos: ["<img src=x onerror=alert(1)>", 2023, 2024, 2025] })).toThrow(/Ano fora do contrato/);
    expect(() => validarIndice({ ...base, anos_projecao: [2026, 2027] })).toThrow(/Horizonte/);
    expect(escHtml('<b a="1">&\'')).toBe("&lt;b a=&quot;1&quot;&gt;&amp;&#39;");
  });

  it("CSV: cenário bloqueado sai com valor vazio e estado BLOQUEADO; corrigido sai marcado", () => {
    const csv = csvSerieV2({ dist: 1, empresa: "A" }, serie({ cenarios: { Conservador: [11, 11, 11, 11, 11], Moderado: [12, 13, 14, 15, 16], Agressivo: null },
      cenarios_status: { Conservador: "CORRIGIDO", Moderado: "ACEITO", Agressivo: "BLOQUEADO" } }));
    const l = csv.trim().split("\n");
    expect(l).toHaveLength(1 + 2 + 15);
    expect(l.filter((x) => x.includes(";Agressivo;;;BLOQUEADO;")).length).toBe(5);
    expect(l.filter((x) => x.includes(";Conservador;11;;CORRIGIDO;")).length).toBe(5);
  });

  it("valida contra contrato: cenário bloqueado que publica valores é rejeitado", () => {
    const d = (x: SerieV2): DistV2 => ({ schema: SCHEMA_MOTOR_V2, dist: 1, empresa: "A", grupo: null, series: [x] });
    expect(() => validarDist(d(serie({ cenarios_status: { Conservador: "ACEITO", Moderado: "ACEITO", Agressivo: "BLOQUEADO" } })))).toThrow(/bloqueado.*valores/i);
  });

  it("valida contra contrato: contagem fracionária ou série sem projeção com valores é rejeitada", () => {
    const d = (s: SerieV2): DistV2 => ({ schema: SCHEMA_MOTOR_V2, dist: 1, empresa: "A", grupo: null, series: [s] });
    expect(() => validarDist(d(serie({ cenarios: { Conservador: [1.5, 1, 1, 1, 1], Moderado: [1, 1, 1, 1, 1], Agressivo: [1, 1, 1, 1, 1] } })))).toThrow(/fracionária/);
    expect(() => validarDist(d(serie({ estado: "NAO_APLICAVEL" })))).toThrow(/sem projeção/);
    expect(ESTADOS_PROJETADOS).toHaveLength(3);
  });
});

describe("portão de publicação (scripts/motor-v2-gate.mjs)", () => {
  const rodar = (env: Record<string, string>) => {
    const tmp = mkdtempSync(join(tmpdir(), "gate-"));
    mkdirSync(join(tmp, "scripts")); mkdirSync(join(tmp, "data-motor-v2")); mkdirSync(join(tmp, "public/data/motor-v2"), { recursive: true });
    cpSync(resolve(__dirname, "../scripts/motor-v2-gate.mjs"), join(tmp, "scripts/motor-v2-gate.mjs"));
    writeFileSync(join(tmp, "data-motor-v2/indice.json"), "{}");
    writeFileSync(join(tmp, "public/data/motor-v2/resto.json"), "{}");
    const base = { NODE_ENV: "test", PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "" };
    execFileSync(process.execPath, [join(tmp, "scripts/motor-v2-gate.mjs")], { env: { ...base, ...env } as NodeJS.ProcessEnv });
    const out = { indice: existsSync(join(tmp, "public/data/motor-v2/indice.json")), resto: existsSync(join(tmp, "public/data/motor-v2/resto.json")) };
    rmSync(tmp, { recursive: true, force: true });
    return out;
  };
  it("produção: remove o produto experimental de public/", () => { expect(rodar({})).toEqual({ indice: false, resto: false }); });
  it("produção na Vercel continua fechada", () => { expect(rodar({ VERCEL_ENV: "production" })).toEqual({ indice: false, resto: false }); });
  it("homologação e preview da Vercel copiam o produto", () => {
    expect(rodar({ NEXT_PUBLIC_MOTOR_V2: "homologacao" }).indice).toBe(true);
    expect(rodar({ VERCEL_ENV: "preview" }).indice).toBe(true);
  });
});

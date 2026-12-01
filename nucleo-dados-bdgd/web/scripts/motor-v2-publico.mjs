/** Filtro público do Motor V2: materializa o escopo do termo 08 nos ARTEFATOS SERVIDOS, não só na tela.
 *
 * Entrada: o produto interno de homologação (data-motor-v2/, esquema motor-v2-homologacao/1, 114 DIST × 30 combinações).
 * Saída: o perfil público experimental (114 DIST × 25 combinações), único conteúdo que o portão copia para public/.
 *
 *  - Inclui só as 25 combinações de contagem e extensão (km) do termo 08.
 *  - Exclui consumidores reconciliados (referência interna, diretriz 2) e TODA métrica de potência em kVA (parecer 10,
 *    diretrizes 3 e 4). Nenhum campo dessas combinações sobra no índice ou nos arquivos por distribuidora.
 *  - Remove o que aponta diretamente um cenário bloqueado ou o valor original de um corrigido: a taxa `g` original, o
 *    `crescimento_log1p` de cenário não publicado, as evidências quantitativas do portão (transição de/para), as transições
 *    atípicas excluídas e as taxas numéricas citadas nos motivos. O valor original fica só no artefato de auditoria interno.
 *    Limite declarado: o histórico observado (dado público da BDGD) e a regra dos extremos continuam públicos, então quem
 *    reaplicar a regra ao histórico recalcula a taxa extrema; o perfil não a SERVE nem a apresenta como cenário.
 *  - Remove os valores das covariáveis na âncora (`valor_na_ancora`): log(1 + consumidores) revelaria a série excluída.
 *  - Lista FECHADA das 25 combinações autorizadas e listas de permissão em todos os objetos aninhados: campo ou combinação
 *    novos do exportador não atravessam o filtro.
 *  - Remove os totais nacionais dos extremos (`total_2030` dos três cenários, `n_series_total`, `agregado_extremos`):
 *    agregados só com o Moderado (diretriz 5).
 *  - Recalcula índice, resumo, cobertura e contagens no escopo público e declara as combinações e as distribuidoras
 *    excluídas, cada uma com o motivo.
 *
 * Funções puras (sem E/S) + `gerarProdutoPublico` para a build. Testes: tests/motor-v2-publico.test.ts. */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const SCHEMA = "motor-v2-homologacao/1";
export const PERFIL_PUBLICO = "publicacao-experimental-termo-08/1";
export const STATUS_PUBLICO = "EXPERIMENTAL_NAO_HOMOLOGADO_ESCOPO_TERMO_08";
export const CENARIOS = ["Conservador", "Moderado", "Agressivo"];
const PROJETADOS = new Set(["PROJETADA_EXPERIMENTAL", "PROJETADA_BASELINE", "SEM_ANCORA_2025"]);
const SEM_PERIMETRO = new Set(["NAO_APLICAVEL", "SUCESSAO_SOCIETARIA"]);

/** Taxas numéricas em texto ("-0.005 a.a.", "(1.806 a.a.)"): reconstruiriam o valor bloqueado ou o original corrigido. */
export const RE_TAXA = /-?\d+(?:[.,]\d+)?\s*a\.a\./;

/** As 25 combinações autorizadas no termo 08 (lista fechada; a mesma de src/lib/motor-v2.ts). */
export const INCLUIDAS = new Set([
  "alimentadores|quantidade", "bancos_capacitores|quantidade", "barramentos|quantidade", "chaves|quantidade", "circuitos_at|quantidade",
  "conjuntos|quantidade", "disjuntores|quantidade", "geradores|quantidade", "iluminacao|quantidade", "medidores|quantidade",
  "postes|quantidade", "ramais|extensao_km", "reatores|quantidade", "rede_at|extensao_km", "rede_bt|extensao_km", "rede_mt|extensao_km",
  "reguladores|quantidade", "religadores|quantidade", "seccionalizadores|quantidade", "subestacoes|quantidade", "torres|quantidade",
  "trafo_dist|quantidade", "trafo_forca|quantidade", "trafo_medida|quantidade", "ucbt|quantidade",
]);

/** Motivo de uma combinação estar fora do escopo público (null = incluída). Mesma regra de src/lib/motor-v2.ts. */
export function foraDoEscopo(o) {
  if (o.objetivo === "consumidores") return "consumidores reconciliados (UCBT + complemento) são referência interna do Motor V2 e não substituem a série pública de consumidores do contrato";
  if (o.metrica === "potencia_kva") return "potência em kVA: não homologável em h=1 no parecer científico 10 e com conceitos distintos (equipamento × instalação, própria × passante)";
  if (!INCLUIDAS.has(`${o.objetivo}|${o.metrica}`)) return "combinação não autorizada no escopo do termo 08";
  return null;
}

/** Campos de série que o perfil público pode servir (lista de permissão: campo novo no exportador não vaza por omissão). */
const CAMPOS_SERIE = ["objetivo", "metrica", "nome", "familia", "unidade", "natureza", "variante", "estado", "classe", "motivo", "fonte",
  "plausibilidade", "historico", "ancora", "horizonte_real", "valor_ancora", "entra_em_totais", "modelo", "erros", "baselines",
  "melhor_baseline_medido", "ganho_vs_melhor_baseline", "cenarios", "cenarios_status", "cenarios_meta", "completude_cenarios"];
const CAMPOS_OBJETIVO = ["objetivo", "metrica", "nome", "familia", "unidade", "natureza", "no_catalogo", "estados", "series_com_15_valores",
  "cobertura_estoque_2025", "rotulo_total", "observacao", "total_2030_moderado_todas", "n_series_moderado_todas",
  "series_com_cenario_bloqueado", "series_com_cenario_corrigido", "completude_cenarios"];

const CAMPOS_ESTADO = ["rotulo", "descricao", "com_valores"];
/** Estados do contrato e classes de completude: chaves fechadas dos mapas de contagem do índice. */
export const ESTADOS_CONTRATO = ["PROJETADA_EXPERIMENTAL", "PROJETADA_BASELINE", "SEM_ANCORA_2025", "HISTORICO_INSUFICIENTE", "DADO_NAO_HOMOLOGADO",
  "SEM_PUBLICACAO", "SUCESSAO_SOCIETARIA", "NAO_APLICAVEL", "SEM_SEMANTICA_FISICA_HOMOGENEA", "BLOQUEIO_PLAUSIBILIDADE", "BLOQUEIO_TECNICO"];
const COMPLETUDES = ["COMPLETA", "PARCIAL", "SEM_PREVISAO"];
const contagens = (o, chaves) => o == null ? undefined : Object.fromEntries(chaves.filter((k) => typeof o[k] === "number").map((k) => [k, o[k]]));
const pegar = (o, campos) => o == null ? o : Object.fromEntries(campos.filter((k) => k in o).map((k) => [k, o[k]]));
const CAMPOS_ERROS = ["mae", "rmse", "wape", "vies", "origens", "previsoes", "mae_por_origem"];
const CAMPOS_MODELO = ["id", "algoritmo", "escopo", "tipo", "base_da_projecao", "mecanismo", "justificativa", "nota", "melhor_baseline", "melhor_ml", "homologado", "motivo_nao_homologado"];
const CAMPOS_COEF = ["status", "motivo", "forma", "intercepto", "parametros", "selecao", "linhas_treino", "dist_no_pool", "crescimento_log1p_um_passo"];
const CAMPOS_PL = ["severidade", "classe", "motivo", "alerta_intensidade"];
const CAMPOS_PL_CEN = ["estado", "classe", "severidade", "motivo"];
const CAMPOS_META = ["degenerados", "piso_zero", "transicoes_historicas", "regra"];
const numeros = (o) => o == null ? o : Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "number"));
const erros = (e) => e == null ? null : { ...pegar(e, CAMPOS_ERROS), mae_por_origem: numeros(e.mae_por_origem) ?? undefined };

/** Modelo sem os valores das covariáveis na âncora (revelariam séries excluídas, como consumidores). */
function filtrarModelo(m) {
  if (m == null) return null;
  const c = m.coeficientes;
  return { ...pegar(m, CAMPOS_MODELO), homologado: false, coeficientes: c == null ? null : {
    ...pegar(c, CAMPOS_COEF), parametros: numeros(c.parametros) ?? undefined,
    termos: c.termos?.map((x) => ({ variavel: String(x.variavel), coeficiente: x.coeficiente, valor_na_ancora: null })),
    padronizados: c.padronizados?.map((x) => ({ variavel: String(x.variavel), coeficiente: x.coeficiente })),
  } };
}

/** Tira taxas numéricas do texto. A troca de um extremo corrigido é descrita sem as taxas. */
export function limparMotivo(t) {
  if (typeof t !== "string") return t;
  return t
    .replace(/taxa extrema\s+-?\d+(?:[.,]\d+)?\s*a\.a\.\s+substituida por\s+-?\d+(?:[.,]\d+)?\s*a\.a\.,?/gi, "taxa extrema substituida pela taxa publicada,")
    .replace(/\s*\(\s*-?\d+(?:[.,]\d+)?\s*a\.a\.\s*\)/g, "")
    .replace(new RegExp(RE_TAXA.source, "g"), "[taxa no artefato de auditoria]");
}

/** Série no perfil público. Pressupõe combinação incluída (o chamador filtra). */
export function filtrarSerie(s) {
  const p = pegar(s, CAMPOS_SERIE);
  const status = s.cenarios_status ?? {};
  const publicado = (c) => PROJETADOS.has(s.estado) && !!s.cenarios?.[c] && status[c] !== "BLOQUEADO";
  p.motivo = limparMotivo(s.motivo);
  p.modelo = filtrarModelo(s.modelo);
  p.erros = erros(s.erros);
  p.baselines = s.baselines == null ? null : Object.fromEntries(Object.entries(s.baselines).map(([b, e]) => [b, erros(e)]));
  p.historico = (s.historico ?? []).map(([a, v, e]) => [a, v, e]);
  if (s.plausibilidade) {
    const pl = { ...pegar(s.plausibilidade, CAMPOS_PL), motivo: limparMotivo(s.plausibilidade.motivo), alerta_intensidade: limparMotivo(s.plausibilidade.alerta_intensidade) };
    pl.cenarios = Object.fromEntries(Object.entries(s.plausibilidade.cenarios ?? {}).filter(([c]) => CENARIOS.includes(c)).map(([c, x]) => {
      // g só sobrevive quando é a taxa efetivamente publicada; bloqueado ou série sem projeção → sem taxa.
      // evidências quantitativas (transição de/para, passos) apontariam o extremo suprimido: não são servidas
      const g = publicado(c) ? (x.estado === "CORRIGIDO" ? x.g_pub : x.g) : null;
      return [c, { ...pegar(x, CAMPOS_PL_CEN), motivo: limparMotivo(x.motivo), g, g_pub: publicado(c) ? x.g_pub : null, evidencias: null }];
    }));
    p.plausibilidade = pl;
  }
  if (s.cenarios_meta) {
    const cr = {};
    for (const c of CENARIOS) {
      const k = c.toLowerCase();
      const x = s.plausibilidade?.cenarios?.[c];
      cr[k] = !publicado(c) ? null : x?.estado === "CORRIGIDO" ? x.g_pub : (s.cenarios_meta.crescimento_log1p?.[k] ?? null);
    }
    p.cenarios_meta = { ...pegar(s.cenarios_meta, CAMPOS_META), crescimento_log1p: cr, transicoes_atipicas_excluidas: [] };
  }
  if (s.completude_cenarios) p.completude_cenarios = { estado: s.completude_cenarios.estado, publicados: s.completude_cenarios.publicados,
    nao_publicados: Object.fromEntries(Object.entries(s.completude_cenarios.nao_publicados ?? {}).filter(([c]) => CENARIOS.includes(c)).map(([c, m]) => [c, limparMotivo(m)])) };
  if (p.cenarios) p.cenarios = Object.fromEntries(CENARIOS.map((c) => [c, s.cenarios[c] ?? null]));
  if (p.cenarios_status) p.cenarios_status = Object.fromEntries(CENARIOS.map((c) => [c, s.cenarios_status[c]]));
  // série sem nenhum cenário publicado: nada de trajetória, modelo ou meta que reconstrua o bloqueado
  if (!CENARIOS.some(publicado)) { p.cenarios = null; p.cenarios_status = PROJETADOS.has(s.estado) ? s.cenarios_status : null; }
  return p;
}

export function filtrarDist(d) {
  if (d?.schema !== SCHEMA || !Array.isArray(d.series)) throw new Error(`DIST ${d?.dist}: fora do contrato ${SCHEMA}`);
  return { schema: SCHEMA, perfil: PERFIL_PUBLICO, dist: d.dist, empresa: d.empresa, grupo: d.grupo,
    series: d.series.filter((s) => !foraDoEscopo(s)).map(filtrarSerie) };
}

const estadoCenarios = (s) => {
  const pub = CENARIOS.filter((c) => PROJETADOS.has(s.estado) && s.cenarios?.[c] && s.cenarios_status?.[c] !== "BLOQUEADO");
  return { pub, bloqueados: CENARIOS.filter((c) => s.cenarios_status?.[c] === "BLOQUEADO").length, corrigidos: CENARIOS.filter((c) => s.cenarios_status?.[c] === "CORRIGIDO").length };
};

/** Índice público recalculado a partir das distribuidoras JÁ filtradas (as contagens descrevem exatamente o que é servido). */
export function filtrarIndice(ix, distsPublicas, origemSha256 = null) {
  if (ix?.schema !== SCHEMA) throw new Error(`índice fora do contrato ${SCHEMA}`);
  const incluidas = ix.objetivos.filter((o) => !foraDoEscopo(o));
  const excluidas = ix.objetivos.filter((o) => foraDoEscopo(o)).map((o) => ({ objetivo: o.objetivo, metrica: o.metrica, nome: o.nome, unidade: o.unidade, motivo: foraDoEscopo(o) }));
  const todas = distsPublicas.flatMap((d) => d.series);
  const estados = {};
  let com15 = 0, comModeradoExtremoBloq = 0, bloqueadasInteiras = 0, cenBloq = 0, cenCorr = 0, anc2025 = 0, ancAnterior = 0, coef = 0;
  for (const s of todas) {
    estados[s.estado] = (estados[s.estado] ?? 0) + 1;
    const e = estadoCenarios(s);
    if (s.estado === "BLOQUEIO_PLAUSIBILIDADE") { bloqueadasInteiras += 1; cenBloq += 3; }
    if (PROJETADOS.has(s.estado)) {
      if (e.pub.length === 3) com15 += 1; else if (e.pub.includes("Moderado")) comModeradoExtremoBloq += 1;
      cenBloq += e.bloqueados; cenCorr += e.corrigidos;
      if (s.estado === "SEM_ANCORA_2025") ancAnterior += 1; else if (s.ancora === 2025) anc2025 += 1;
    }
    if (s.modelo?.coeficientes?.status === "recuperado_e_verificado") coef += 1;
  }
  const combinacoes = distsPublicas.length * incluidas.length;
  const aplicaveis = combinacoes - todas.filter((s) => SEM_PERIMETRO.has(s.estado)).length;
  const dists = distsPublicas.map((d) => ({ dist: d.dist, empresa: d.empresa, grupo: d.grupo, projetadas: d.series.filter((s) => PROJETADOS.has(s.estado)).length, series: d.series.length }));
  const semProjecao = distsPublicas.filter((d) => !d.series.some((s) => PROJETADOS.has(s.estado))).map((d) => {
    const cont = {};
    for (const s of d.series) cont[s.estado] = (cont[s.estado] ?? 0) + 1;
    const [estado] = Object.entries(cont).sort((a, b) => b[1] - a[1])[0] ?? ["SEM_REGISTRO"];
    return { dist: d.dist, empresa: d.empresa, motivo: ix.estados?.[estado]?.descricao ?? estado, estado };
  });
  const comValores = new Set(todas.filter((s) => PROJETADOS.has(s.estado)).map((s) => `${s.objetivo}|${s.metrica}`));
  return {
    schema: SCHEMA, perfil: PERFIL_PUBLICO, status_publicacao: STATUS_PUBLICO, contrato_sha256: ix.contrato_sha256,
    produto_interno_sha256: origemSha256,
    anos_historicos: ix.anos_historicos.filter(Number.isInteger), anos_projecao: ix.anos_projecao.filter(Number.isInteger), cenarios: CENARIOS.filter((c) => ix.cenarios.includes(c)),
    estados: Object.fromEntries(Object.entries(ix.estados ?? {}).filter(([e]) => ESTADOS_CONTRATO.includes(e)).map(([e, x]) => [e, pegar(x, CAMPOS_ESTADO)])),
    objetivos: incluidas.map((o) => ({ ...pegar(o, CAMPOS_OBJETIVO), estados: contagens(o.estados, Object.keys(o.estados ?? {}).filter((e) => ESTADOS_CONTRATO.includes(e))),
      completude_cenarios: contagens(o.completude_cenarios, COMPLETUDES) })),
    grupos: Object.fromEntries(Object.entries(ix.grupos ?? {}).map(([g, n]) => [g, String(n)])), dists,
    resumo: {
      universo: { dist: distsPublicas.length, objetivos_metricas_catalogo: incluidas.length, combinacoes, celulas_ano_cenario: combinacoes * 15 },
      cobertura_processamento: { combinacoes_com_estado: todas.length, sem_estado: combinacoes - todas.length, fracao: combinacoes ? todas.length / combinacoes : 0 },
      cobertura_previsao: { com_15_valores: com15, com_moderado_e_extremo_bloqueado: comModeradoExtremoBloq, series_bloqueadas_inteiras: bloqueadasInteiras,
        cenarios_extremos_bloqueados: cenBloq, cenarios_extremos_corrigidos: cenCorr, ancora_2025: anc2025, ancora_anterior: ancAnterior,
        fracao: combinacoes ? com15 / combinacoes : 0, fracao_aplicavel: aplicaveis ? com15 / aplicaveis : 0 },
      estados, combinacoes_objetivo_metrica_com_previsao: comValores.size,
      dist_com_alguma_projecao: distsPublicas.length - semProjecao.length, bloqueio_tecnico: estados.BLOQUEIO_TECNICO ?? 0,
    },
    coeficientes: { recuperados: coef, tentados: coef },
    limitacoes: [
      ...ix.limitacoes.filter((l) => !/pot[eê]ncia|kVA/i.test(l)),
      "Publicação experimental restrita ao escopo do termo 08: 25 combinações de contagem e extensão. Consumidores reconciliados e todas as métricas de potência (kVA) não são servidos.",
      "Valores e taxas de cenários bloqueados, e os valores e taxas originais dos cenários corrigidos, não são servidos; ficam só no artefato de auditoria interno. A regra dos extremos é pública e aplicada ao histórico observado; um cenário bloqueado não é previsão utilizável.",
      "A validação retrospectiva restrita (h=1) de sete métricas do motor de cenários publicado não se estende ao Motor V2.",
    ],
    escopo_publico: {
      perfil: PERFIL_PUBLICO, termo: "HOMOLOGACAO/ENGENHARIA/08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md",
      incluidas: incluidas.map((o) => ({ objetivo: o.objetivo, metrica: o.metrica, nome: o.nome, unidade: o.unidade })),
      excluidas,
      distribuidoras_sem_projecao: semProjecao,
      cenarios: "experimentais: simulações condicionais, não previsões homologadas nem intervalos de confiança",
      agregados: "somente a trajetória Moderada; extremos apenas por distribuidora",
      horizontes: "2026 (h=1) com erro retrospectivo medido em 2 origens; 2027–2030 não homologáveis com a evidência atual",
      motor_publicado: "Os sete resultados com validação retrospectiva restrita pertencem ao motor de cenários publicado (Previsões) e não constituem homologação do Motor V2.",
    },
  };
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const json = (o) => JSON.stringify(o);

/** Gera o perfil público em `destino` a partir do produto interno em `origem`. Devolve o manifesto (hash de cada arquivo). */
export function gerarProdutoPublico(origem, destino) {
  const bruto = readFileSync(join(origem, "indice.json"));
  const ix = JSON.parse(bruto.toString("utf8"));
  const pastaD = join(origem, "distribuidoras");
  const ids = ix.dists.map((d) => d.dist);
  const presentes = new Set(readdirSync(pastaD).filter((f) => f.endsWith(".json")).map((f) => Number(f.slice(0, -5))));
  for (const id of ids) if (!presentes.has(id)) throw new Error(`DIST ${id} do índice sem arquivo em ${pastaD}`);
  const dists = ids.map((id) => filtrarDist(JSON.parse(readFileSync(join(pastaD, `${id}.json`), "utf8"))));
  const indice = filtrarIndice(ix, dists, sha256(bruto));
  rmSync(destino, { recursive: true, force: true });
  mkdirSync(join(destino, "distribuidoras"), { recursive: true });
  const arquivos = {};
  const gravar = (rel, o) => { const t = json(o); writeFileSync(join(destino, rel), t); arquivos[rel] = sha256(Buffer.from(t)); };
  gravar("indice.json", indice);
  for (const d of dists) gravar(`distribuidoras/${d.dist}.json`, d);
  return { perfil: PERFIL_PUBLICO, arquivos };
}

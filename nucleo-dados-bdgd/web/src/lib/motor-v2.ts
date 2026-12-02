/** Contrato do produto pré-calculado do Motor V2 (motor_v2/nacional/exportar_web.py, esquema motor-v2-homologacao/1).
 *
 * O navegador só recebe o PERFIL PÚBLICO (scripts/motor-v2-publico.mjs, termo 08), gerado pelo portão (scripts/motor-v2-gate.mjs)
 * quando ele está aberto. Nada é treinado no navegador: o índice e um arquivo por distribuidora são carregados sob demanda.
 * Ausência é null e aparece como N/D, nunca como zero. A validação recusa qualquer arquivo fora do escopo público. */

import { estadoCompletude, type Completude, type CompletudeSerie } from "./completude";

export const SCHEMA_MOTOR_V2 = "motor-v2-homologacao/1";
/** Perfil servido: escopo do termo 08 (25 combinações; sem consumidores reconciliados, sem kVA, sem taxas de cenários bloqueados). */
export const PERFIL_PUBLICO_V2 = "publicacao-experimental-termo-08/1";
export const CENARIOS_V2 = ["Conservador", "Moderado", "Agressivo"] as const;
export type CenarioV2 = (typeof CENARIOS_V2)[number];
export const ESTADOS_PROJETADOS = ["PROJETADA_EXPERIMENTAL", "PROJETADA_BASELINE", "SEM_ANCORA_2025"] as const;

export type EstadoCenario = "ACEITO" | "CORRIGIDO" | "BLOQUEADO";
export interface PlausibilidadeCenario { estado: EstadoCenario; classe: string | null; severidade: string | null; motivo: string | null; g: number | null; g_pub: number | null; evidencias: Record<string, unknown> | null }
export interface PlausibilidadeV2 {
  severidade: "ALTA" | "MEDIA" | "BAIXA" | null; classe: string | null; motivo: string | null; alerta_intensidade: string | null;
  cenarios: Record<"Conservador" | "Agressivo", PlausibilidadeCenario>;
}
export interface ErrosV2 { mae: number | null; rmse?: number | null; wape: number | null; vies: number | null; origens: number; previsoes?: number; mae_por_origem?: Record<string, number> }
export interface CoeficientesV2 {
  status: "recuperado_e_verificado" | "N/D"; motivo?: string; forma?: string; intercepto?: number;
  termos?: { variavel: string; coeficiente: number; valor_na_ancora: number | null }[];
  padronizados?: { variavel: string; coeficiente: number }[]; parametros?: Record<string, number>; selecao?: string;
  linhas_treino?: number; dist_no_pool?: number; crescimento_log1p_um_passo?: number;
}
export interface ModeloV2 {
  id: string | null; algoritmo: string | null; escopo: string | null; tipo: "baseline" | "ml" | "reconciliacao"; base_da_projecao: string | null;
  mecanismo: string | null; justificativa: string | null; nota: string | null; melhor_baseline: string | null; melhor_ml: string | null;
  homologado: false; motivo_nao_homologado: string; coeficientes: CoeficientesV2 | null;
}
export interface SerieV2 {
  objetivo: string; metrica: string; nome: string; familia: string; unidade: string; natureza: string; variante: string | null;
  estado: string; classe: string | null; motivo: string; fonte: string;
  historico: [number, number | null, string][]; ancora: number | null; horizonte_real: string | null; valor_ancora: number | null; entra_em_totais: boolean;
  modelo: ModeloV2 | null; erros: ErrosV2 | null; baselines: Record<string, ErrosV2> | null; melhor_baseline_medido: string | null; ganho_vs_melhor_baseline: number | null;
  /** Cenário bloqueado pelo portão de plausibilidade = null (sem valor publicável); o original fica só no artefato de auditoria. */
  cenarios: Record<CenarioV2, (number | null)[] | null> | null;
  cenarios_status: Record<CenarioV2, EstadoCenario> | null;
  plausibilidade: PlausibilidadeV2 | null;
  /** Completude publicada pelo exportador; a interface confere com os cenários e recusa divergência. */
  completude_cenarios: { estado: Completude; publicados: CenarioV2[]; nao_publicados: Partial<Record<CenarioV2, string>> };
  cenarios_meta: { degenerados: boolean; piso_zero: boolean; crescimento_log1p: Record<string, number | null>; transicoes_historicas: number | null; transicoes_atipicas_excluidas: unknown[]; regra: string } | null;
}
export interface DistV2 { schema: string; perfil: string; dist: number; empresa: string; grupo: string | null; series: SerieV2[] }
export interface ObjetivoV2 {
  objetivo: string; metrica: string; nome: string; familia: string; unidade: string; natureza: string; no_catalogo: boolean;
  estados: Record<string, number>; series_com_15_valores: number; cobertura_estoque_2025: number | null; rotulo_total: "PARCIAL" | "COMPLETO" | null;
  observacao: string | null;
  /** Total nacional 2030 só do Moderado (diretriz 5); os totais dos extremos não são servidos. */
  total_2030_moderado_todas?: number | null; n_series_moderado_todas?: number | null; series_com_cenario_bloqueado?: number; series_com_cenario_corrigido?: number;
  completude_cenarios?: Record<Completude, number>;
}
export interface EscopoPublicoV2 {
  perfil: string; termo: string;
  incluidas: { objetivo: string; metrica: string; nome: string; unidade: string }[];
  excluidas: { objetivo: string; metrica: string; nome: string; unidade: string; motivo: string }[];
  distribuidoras_sem_projecao: { dist: number; empresa: string; motivo: string; estado: string }[];
  cenarios: string; agregados: string; horizontes: string; motor_publicado: string;
}
export interface IndiceV2 {
  schema: string; perfil: string; status_publicacao: string; escopo_publico: EscopoPublicoV2; contrato_sha256: string; anos_historicos: number[]; anos_projecao: number[]; cenarios: CenarioV2[];
  estados: Record<string, { rotulo: string; descricao: string; com_valores: boolean }>; objetivos: ObjetivoV2[]; grupos: Record<string, string>;
  dists: { dist: number; empresa: string; grupo: string | null; projetadas: number; series: number }[];
  resumo: {
    universo: { dist: number; objetivos_metricas_catalogo: number; combinacoes: number; celulas_ano_cenario: number };
    cobertura_processamento: { combinacoes_com_estado: number; fracao: number };
    cobertura_previsao: { com_15_valores: number; com_moderado_e_extremo_bloqueado: number; series_bloqueadas_inteiras: number; cenarios_extremos_bloqueados: number; cenarios_extremos_corrigidos: number; ancora_2025: number; ancora_anterior: number; fracao: number; fracao_aplicavel: number };
    estados: Record<string, number>; combinacoes_objetivo_metrica_com_previsao: number; dist_com_alguma_projecao: number; bloqueio_tecnico: number;
  };
  coeficientes: { recuperados: number; tentados: number }; limitacoes: string[];
}

/** Aviso público único dos cenários (termo 08 de publicação experimental): o mesmo texto no laboratório, nos tooltips, na
 * Metodologia e em cada linha projetada dos CSVs. Proposta editorial sujeita a aceite; não declara homologação. */
export const AVISO_PUBLICO_CENARIOS =
  "Os cenários apresentados são simulações condicionais produzidas a partir do histórico disponível. Não representam previsões cientificamente homologadas nem intervalos probabilísticos de confiança. A cobertura, as restrições e os erros retrospectivos são informados por métrica.";
export const AVISO_CURTO = "Simulação condicional experimental · não é previsão homologada nem intervalo de confiança";
export const ROTA_LABORATORIO = "/laboratorio-motor-v2/";

/** Celesc-Dis: o painel derivado do Motor V2 usa a ponte cadastral municipal de 2023, auditada e NÃO homologada (decisão 1a). */
export const DIST_PONTE_CELESC = new Set([5697]);

/** Notas das diretrizes técnicas (matriz de decisões de engenharia, recomendações 1a, 2, 3 e 4) que se aplicam à série.
 * São rótulos de proveniência: nenhuma delas é homologação. */
export function notasDecisoesV2(s: Pick<SerieV2, "objetivo" | "metrica" | "variante" | "fonte">, dist?: number): string[] {
  const n: string[] = [];
  if (s.objetivo === "consumidores" && s.fonte === "consumidores_reconciliado")
    n.push("Consumidores reconciliados (UCBT + complemento) são referência interna do Motor V2 e não substituem a série pública de consumidores do contrato.");
  if (s.objetivo === "trafo_forca" && s.metrica === "potencia_kva")
    n.push("Potência de transformadores de força (TUC 570) pelo código do equipamento (EQ). A potência da instalação vinculada (UN) é outro conceito: não é trocada automaticamente nem somada com esta.");
  if (s.objetivo === "reguladores" && s.metrica === "potencia_kva")
    n.push(s.variante === "reguladores_kva_passante" ? "Potência passante do regulador (conceito distinto da potência própria); não é somada com a própria nem entre distribuidoras."
      : "Potência própria (nominal) do regulador; potência passante é outro conceito. Não há total nacional de potência de reguladores.");
  if (dist != null && DIST_PONTE_CELESC.has(dist))
    n.push("Painel derivado com a ponte cadastral municipal Celesc 2023, auditada e não homologada; usada só nesta camada experimental, sem alterar os arquivos originais.");
  return n;
}

/** Escopo público (termo 08). Fora dele: consumidores reconciliados (decisão 2: referência interna) e todas as métricas de
 * potência em kVA (decisões 3 e 4 e parecer científico 10). A filtragem é feita nos artefatos servidos (scripts/motor-v2-publico.mjs,
 * mesma regra); aqui ela é conferida: um arquivo com combinação fora do escopo é recusado. */
export const COMBINACOES_PUBLICAS = new Set([
  "alimentadores|quantidade", "bancos_capacitores|quantidade", "barramentos|quantidade", "chaves|quantidade", "circuitos_at|quantidade",
  "conjuntos|quantidade", "disjuntores|quantidade", "geradores|quantidade", "iluminacao|quantidade", "medidores|quantidade",
  "postes|quantidade", "ramais|extensao_km", "reatores|quantidade", "rede_at|extensao_km", "rede_bt|extensao_km", "rede_mt|extensao_km",
  "reguladores|quantidade", "religadores|quantidade", "seccionalizadores|quantidade", "subestacoes|quantidade", "torres|quantidade",
  "trafo_dist|quantidade", "trafo_forca|quantidade", "trafo_medida|quantidade", "ucbt|quantidade",
]);
export function foraDoEscopoPublico(o: Pick<SerieV2, "objetivo" | "metrica">): string | null {
  if (o.objetivo === "consumidores") return "consumidores reconciliados são referência interna; a série pública de consumidores do contrato não é substituída";
  if (o.metrica === "potencia_kva") return "potência em kVA: não homologável em h=1 no parecer científico e com conceitos distintos (equipamento × instalação, própria × passante)";
  if (!COMBINACOES_PUBLICAS.has(`${o.objetivo}|${o.metrica}`)) return "combinação não autorizada no escopo do termo 08";
  return null;
}

/** O portão é decidido na build (next.config.mjs embute NEXT_PUBLIC_MOTOR_V2 a partir de scripts/motor-v2-modo.mjs):
 * "homologacao" (preview), "publicacao" (produção, só com a autorização do termo 08) ou vazio (fechado). */
export type ModoMotorV2 = "" | "homologacao" | "publicacao";
export function modoMotorV2(env: string | undefined = process.env.NEXT_PUBLIC_MOTOR_V2): ModoMotorV2 {
  return env === "homologacao" || env === "publicacao" ? env : "";
}
export function motorV2Habilitado(env: string | undefined = process.env.NEXT_PUBLIC_MOTOR_V2): boolean {
  return modoMotorV2(env) !== "";
}
/** Rótulo do ambiente: em homologação, a inspeção; publicado, só "experimental". */
export const rotuloModoV2 = (env: string | undefined = process.env.NEXT_PUBLIC_MOTOR_V2) => modoMotorV2(env) === "publicacao" ? "Experimental" : "Homologação";

export const URL_INDICE = "/data/motor-v2/indice.json";
export const urlDist = (d: number | string) => `/data/motor-v2/distribuidoras/${d}.json`;

/** Variáveis do Motor V2 (motor_v2/nacional/distribuidora.py, FEATURES): todas medidas no ano anterior (t−1), na MESMA
 *  distribuidora; alvo = crescimento log(1+x) do ativo de t−1 para t. Rótulos só para as variáveis que existem no contrato. */
export const ROTULO_VARIAVEL_V2: Record<string, string> = {
  log_estoque: "estoque do próprio ativo no ano anterior (log 1+x)",
  log_consumidores: "unidades consumidoras da distribuidora no ano anterior (log 1+x)",
  log_rede_mt_km: "extensão da rede de média tensão da distribuidora no ano anterior, em km (log 1+x)",
  crescimento_anterior: "crescimento comparável anterior do próprio ativo, de t−2 para t−1 (log 1+x)",
};

export interface VariavelModeloV2 { variavel: string; rotulo: string; coeficiente: number | null; padronizado: number | null }
/** Variáveis EFETIVAMENTE usadas pelo modelo servido, sem inferência:
 *  - ml: lista registrada em `nota` ("features=[...]") e, quando paramétrico, coeficientes de `coeficientes.termos`;
 *  - baseline/reconciliação: nenhuma variável explicativa (a projeção usa só a própria série);
 *  - registro ausente: null (a interface diz que não foi informado). */
export function variaveisModeloV2(m: ModeloV2 | null): VariavelModeloV2[] | null {
  if (!m) return null;
  if (m.tipo !== "ml") return [];
  const lista = /features=\[([^\]]*)\]/.exec(m.nota ?? "")?.[1];
  const nomes = lista !== undefined ? [...lista.matchAll(/'([^']+)'/g)].map((x) => x[1]) : (m.coeficientes?.termos ?? []).map((t) => t.variavel);
  if (!nomes.length) return null;
  const coef = new Map((m.coeficientes?.termos ?? []).map((t) => [t.variavel, t.coeficiente]));
  const pad = new Map((m.coeficientes?.padronizados ?? []).map((t) => [t.variavel, t.coeficiente]));
  return nomes.map((v) => ({ variavel: v, rotulo: ROTULO_VARIAVEL_V2[v] ?? `variável ${v} (sem descrição no contrato)`, coeficiente: coef.get(v) ?? null, padronizado: pad.get(v) ?? null }));
}

/** NUC-35: nome do algoritmo em português, a partir do id servido ("algoritmo:escopo"). Id desconhecido aparece como está. */
const NOME_ALGORITMO_V2: Record<string, string> = {
  persistencia: "Persistência (repete o último valor observado)",
  cagr: "Crescimento geométrico (CAGR) do trecho comparável",
  deriva: "Deriva (tendência linear média do trecho comparável)",
  ols: "Regressão linear (mínimos quadrados)",
  ridge: "Regressão linear regularizada (ridge)",
  elastic_net: "Regressão linear regularizada (elastic net)",
  poisson: "Regressão de Poisson",
  random_forest: "Floresta aleatória (random forest)",
  hist_gradient_boosting: "Árvores de decisão em sequência (gradient boosting)",
};
const TREINO_V2: Record<string, string> = { comparaveis: "treinado com distribuidoras comparáveis", grupo_economico: "treinado com o grupo econômico", individual: "treinado só com a própria distribuidora" };
export function nomeModeloV2(m: ModeloV2 | null): { nome: string; treino: string | null } | null {
  if (!m?.id) return null;
  const [alg, esc] = m.id.split(":");
  return { nome: NOME_ALGORITMO_V2[alg] ?? m.id, treino: esc ? TREINO_V2[esc] ?? esc : null };
}
/** Rótulo curto (leigo) de cada variável; a descrição completa continua em ROTULO_VARIAVEL_V2 nos detalhes técnicos. */
export const ROTULO_CURTO_V2: Record<string, string> = {
  log_estoque: "estoque anterior do próprio ativo",
  crescimento_anterior: "crescimento anterior do próprio ativo",
  log_consumidores: "quantidade de unidades consumidoras da distribuidora",
  log_rede_mt_km: "extensão da rede de média tensão da distribuidora",
};

export function chaveSerie(s: Pick<SerieV2, "objetivo" | "metrica">) { return `${s.objetivo}|${s.metrica}`; }
export function projetada(s: Pick<SerieV2, "estado">) { return (ESTADOS_PROJETADOS as readonly string[]).includes(s.estado); }
export function ehContagemV2(s: Pick<SerieV2, "natureza" | "unidade">) { return s.natureza === "discrete_count" || s.unidade === "itens"; }

/** Valida o que a interface usa; um arquivo fora do contrato é rejeitado em vez de exibido. */
export function validarDist(j: unknown): DistV2 {
  const d = j as DistV2;
  if (!d || d.schema !== SCHEMA_MOTOR_V2 || d.perfil !== PERFIL_PUBLICO_V2 || !Array.isArray(d.series)) throw new Error("Arquivo do Motor V2 fora do contrato.");
  for (const s of d.series) {
    if (foraDoEscopoPublico(s)) throw new Error(`Combinação fora do escopo público servida: ${chaveSerie(s)}`);
    // taxa de cenário não publicado reconstruiria o valor bloqueado: o perfil público não pode trazê-la
    for (const c of ["Conservador", "Agressivo"] as const) {
      const x = s.plausibilidade?.cenarios?.[c];
      if (x && (x.estado === "BLOQUEADO" || !projetada(s)) && (x.g != null || x.g_pub != null)) throw new Error(`Taxa de cenário bloqueado servida: ${chaveSerie(s)}`);
      if ((s.cenarios_status?.[c] === "BLOQUEADO" || !projetada(s)) && s.cenarios_meta?.crescimento_log1p?.[c.toLowerCase()] != null) throw new Error(`Crescimento de cenário bloqueado servido: ${chaveSerie(s)}`);
      if (x?.evidencias != null) throw new Error(`Evidência quantitativa do portão servida: ${chaveSerie(s)}`);
    }
    if (s.modelo?.coeficientes?.termos?.some((x) => x.valor_na_ancora != null)) throw new Error(`Valor de covariável na âncora servido: ${chaveSerie(s)}`);
    if (projetada(s)) {
      if (!s.cenarios || !s.cenarios_status) throw new Error(`Série projetada sem cenários: ${chaveSerie(s)}`);
      if (s.cenarios_status.Moderado === "BLOQUEADO") throw new Error(`Moderado bloqueado deve ter estado próprio: ${chaveSerie(s)}`);
      for (const c of CENARIOS_V2) {
        const v = s.cenarios[c];
        if (s.cenarios_status[c] === "BLOQUEADO") {
          if (v !== null) throw new Error(`Cenário bloqueado ${c} publicou valores: ${chaveSerie(s)}`);
          if (!s.plausibilidade?.cenarios?.[c as "Conservador" | "Agressivo"]?.motivo) throw new Error(`Cenário bloqueado ${c} sem motivo: ${chaveSerie(s)}`);
          continue;
        }
        if (!Array.isArray(v) || v.length !== 5 || v.some((x) => typeof x !== "number" || !Number.isFinite(x) || x < 0)) throw new Error(`Cenário ${c} inválido: ${chaveSerie(s)}`);
        if (ehContagemV2(s) && v.some((x) => !Number.isInteger(x))) throw new Error(`Contagem fracionária: ${chaveSerie(s)}`);
      }
    } else if (s.cenarios) throw new Error(`Série sem projeção com valores: ${chaveSerie(s)}`);
    if (ehContagemV2(s) && s.historico.some(([, v]) => v != null && !Number.isInteger(v))) throw new Error(`Contagem fracionária no histórico: ${chaveSerie(s)}`);
    // a completude declarada precisa ser a dos cenários publicados (cards, gráfico, tabela e CSV leem a mesma)
    const pub = CENARIOS_V2.filter((c) => s.cenarios?.[c]);
    const est = estadoCompletude(CENARIOS_V2, "Moderado", pub, chaveSerie(s));
    if (!s.completude_cenarios || s.completude_cenarios.estado !== est || s.completude_cenarios.publicados.join("|") !== pub.join("|"))
      throw new Error(`Completude dos cenários divergente: ${chaveSerie(s)}`);
  }
  return d;
}

export function validarIndice(j: unknown): IndiceV2 {
  const x = j as IndiceV2;
  if (!x || x.schema !== SCHEMA_MOTOR_V2 || x.perfil !== PERFIL_PUBLICO_V2 || !Array.isArray(x.objetivos) || !Array.isArray(x.dists) || !x.escopo_publico) throw new Error("Índice do Motor V2 fora do contrato.");
  if (x.objetivos.some((o) => foraDoEscopoPublico(o))) throw new Error("Índice do Motor V2 com combinação fora do escopo público.");
  if (x.objetivos.some((o) => "total_2030" in o || "agregado_extremos" in o)) throw new Error("Índice do Motor V2 com total de cenários extremos.");
  // anos só inteiros: entram em rótulos de eixo e tooltip (nunca texto arbitrário do arquivo)
  for (const a of [...(x.anos_historicos ?? []), ...(x.anos_projecao ?? [])]) if (!Number.isInteger(a) || a < 1900 || a > 2100) throw new Error("Ano fora do contrato no índice do Motor V2.");
  if (!Array.isArray(x.anos_projecao) || x.anos_projecao.length !== 5) throw new Error("Horizonte de projeção fora do contrato.");
  return x;
}

/** Soma de um grupo: só completa quando TODAS as DIST do grupo têm a série com âncora 2025 e a métrica é aditiva.
 * Caso contrário devolve os valores parciais e a lista do que falta, rotulada PARCIAL — nunca completa com zero. */
/** Motivo, em linguagem do usuário, de uma DIST ficar fora de uma soma. */
function motivoFora(serie: SerieV2 | undefined, cenario: CenarioV2, exigeTres: boolean): string {
  if (!serie) return "sem registro desta combinação";
  if (!serie.entra_em_totais) return serie.estado === "SEM_ANCORA_2025" ? "âncora anterior a 2025" : `estado ${serie.estado.toLowerCase().replace(/_/g, " ")}`;
  if (!serie.cenarios?.[cenario]) return `${cenario} não publicado`;
  if (exigeTres) return "um cenário extremo bloqueado";
  return "fora da soma";
}

/** modo "tres": os três totais somam o MESMO conjunto (só DIST com os três cenários publicáveis), preservando
 *  Conservador ≤ Moderado ≤ Agressivo. modo "moderado" (agregados da interface, diretriz 5): entra toda DIST com o
 *  Moderado publicado, âncora 2025 e `entra_em_totais` — um extremo bloqueado não tira a DIST da soma Moderada. */
export function somaGrupo(series: { dist: number; empresa: string; serie: SerieV2 | undefined }[], cenario: CenarioV2, modo: "tres" | "moderado" = "tres") {
  const faltam: string[] = [];
  const motivos: Record<string, string> = {};
  const naoAditiva = series.some((x) => x.serie && x.serie.objetivo === "reguladores" && x.serie.metrica === "potencia_kva");
  const anos = 5;
  const total: number[] = Array(anos).fill(0);
  const hist = new Map<number, number>();
  const histFaltam = new Set<number>();
  let n = 0;
  for (const { empresa, serie } of series) {
    const vc = serie?.cenarios?.[cenario];
    const tres = modo === "moderado" || (serie?.cenarios_status && CENARIOS_V2.every((c) => serie.cenarios_status![c] !== "BLOQUEADO"));
    if (!serie || !serie.entra_em_totais || !vc || !tres) { faltam.push(empresa); motivos[empresa] = motivoFora(serie, cenario, modo === "tres"); continue; }
    n += 1;
    vc.forEach((v, i) => { total[i] += v ?? 0; });
    for (const [a, v] of serie.historico) { if (v == null) histFaltam.add(a); else hist.set(a, (hist.get(a) ?? 0) + v); }
  }
  for (const a of histFaltam) hist.delete(a);
  return { total: n ? total : null, hist, faltam, motivos, incluidas: n, rotulo: naoAditiva ? "NAO_SOMAVEL" : faltam.length ? "PARCIAL" : "COMPLETO" } as const;
}

/** Completude da série para a interface: publicados e motivo de cada cenário ausente (do portão de plausibilidade ou do estado). */
export function completudeV2(s: SerieV2): CompletudeSerie<CenarioV2> {
  const c = s.completude_cenarios;
  return { estado: c.estado, publicados: c.publicados, naoPublicados: CENARIOS_V2.filter((x) => !c.publicados.includes(x)).map((x): [CenarioV2, string] => [x, c.nao_publicados[x] ?? s.motivo]) };
}

export function fmtV2(v: number | null | undefined, s: Pick<SerieV2, "natureza" | "unidade">): string {
  if (v == null || !Number.isFinite(v)) return "N/D";
  return v.toLocaleString("pt-BR", { maximumFractionDigits: ehContagemV2(s) ? 0 : 1 });
}

export const pctV2 = (v: number | null | undefined, d = 2) => v == null || !Number.isFinite(v) ? "N/D" : `${(100 * v).toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d })}%`;

const esc = (v: unknown) => { const t = v == null ? "" : String(v); return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** Escapa texto interpolado em HTML (tooltip do ECharts interpreta HTML). */
export const escHtml = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** CSV coerente com o recorte: uma série de uma DIST, histórico com estado do contrato e os 15 valores; N/D fica vazio. */
export function csvSerieV2(d: Pick<DistV2, "dist" | "empresa">, s: SerieV2): string {
  const comp = s.completude_cenarios.estado;
  const linhas = [["DIST", "empresa", "objetivo", "metrica", "unidade", "estado_serie", "completude_cenarios", "ano", "tipo", "cenario", "valor", "estado_celula", "estado_cenario", "modelo", "status_publicacao", "aviso"].join(";")];
  for (const [a, v, est] of s.historico) linhas.push([d.dist, d.empresa, s.objetivo, s.metrica, s.unidade, s.estado, comp, a, "observado", "", v, est, "", "", "experimental_nao_homologado", ""].map(esc).join(";"));
  if (s.cenarios) for (const c of CENARIOS_V2) for (let i = 0; i < 5; i += 1) linhas.push(
    [d.dist, d.empresa, s.objetivo, s.metrica, s.unidade, s.estado, comp, 2026 + i, "projecao", c, s.cenarios[c]?.[i] ?? null, "", s.cenarios_status?.[c] ?? "", s.modelo?.id ?? "", "experimental_nao_homologado", AVISO_PUBLICO_CENARIOS].map(esc).join(";"));
  return linhas.join("\n") + "\n";
}

/** CSV de um agregado (grupo econômico): só a trajetória Moderada somada, com a cobertura do recorte em cada linha (decisão 5).
 * Extremos não são somados num cenário agregado; ficam por distribuidora. */
export function csvGrupoV2(nome: string, s: Pick<SerieV2, "objetivo" | "metrica" | "unidade">, g: ReturnType<typeof somaGrupo>, anosProj: number[], totalMembros: number): string {
  const cab = ["recorte", "objetivo", "metrica", "unidade", "ano", "tipo", "cenario", "valor", "rotulo_total", "distribuidoras_incluidas", "distribuidoras_no_recorte", "fora_da_soma", "status_publicacao", "aviso"];
  const fora = g.faltam.map((e) => g.motivos?.[e] ? `${e} (${g.motivos[e]})` : e).join(" | ");
  const linha = (a: number, tipo: string, c: string, v: number | null | undefined, aviso: string) =>
    [nome, s.objetivo, s.metrica, s.unidade, a, tipo, c, v ?? null, g.rotulo, g.incluidas, totalMembros, fora, "experimental_nao_homologado", aviso].map(esc).join(";");
  const linhas = [cab.join(";")];
  for (const [a, v] of [...g.hist.entries()].sort((x, y) => x[0] - y[0])) linhas.push(linha(a, "observado_soma_incluidas", "", v, ""));
  if (g.total) anosProj.forEach((a, i) => linhas.push(linha(a, "projecao_soma", "Moderado", g.total![i], AVISO_PUBLICO_CENARIOS)));
  return linhas.join("\n") + "\n";
}

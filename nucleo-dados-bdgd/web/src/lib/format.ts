import type { Metric } from "./types";

const LOCALE = "pt-BR";
const nf0 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });

export const ND = "N/D";

export const METRIC_LABEL: Record<Metric, string> = {
  quantidade: "Quantidade",
  quantidade_registros: "Registros",
  quantidade_cod_id_distinto: "COD_ID distintos",
  extensao_km: "Extensão",
  potencia_kva: "Potência",
};

export const METRIC_UNIT: Record<Metric, string> = {
  quantidade: "itens",
  quantidade_registros: "registros",
  quantidade_cod_id_distinto: "códigos",
  extensao_km: "km",
  potencia_kva: "kVA",
};

/** Métricas de contagem física (unidades, registros, códigos): sempre inteiras em qualquer saída. */
export const ehMetricaContagem = (metric?: Metric) => metric === "quantidade" || metric === "quantidade_registros" || metric === "quantidade_cod_id_distinto";
export const VALOR_INVALIDO = "valor inválido";

/** Número completo, com separadores pt-BR. Nulo -> N/D (nunca zero).
 *  Contagem fracionária é erro de contrato da origem: não é arredondada aqui (aparece como "valor inválido" e registra o erro). */
export function fmt(v: number | null | undefined, metric?: Metric): string {
  if (v === null || v === undefined || Number.isNaN(v)) return ND;
  if (metric === "extensao_km") return v < 100 ? nf1.format(v) : nf0.format(v);
  if (metric === "potencia_kva") return nf0.format(v);
  if (ehMetricaContagem(metric) && !Number.isInteger(v)) {
    console.error(`Contagem fracionária exibida como ${metric}: ${v}`);
    return VALOR_INVALIDO;
  }
  return Number.isInteger(v) ? nf0.format(v) : nf2.format(v);
}

/** Rótulo de eixo de gráfico. Em contagem, uma marca fracionária (12,5 entre 12 e 13) não é rotulada: os eixos de contagem
 *  usam minInterval 1, e esta função garante que nenhuma marca fracionária apareça mesmo assim. */
export function fmtEixo(v: number, metric?: Metric): string {
  if (ehMetricaContagem(metric)) return Number.isInteger(v) ? nf0.format(v) : "";
  return fmtCompact(v, metric);
}

/** Valor + unidade legível. Potência grande é exibida em MVA com a unidade explícita. */
export function fmtUnit(v: number | null | undefined, metric: Metric): { value: string; unit: string } {
  if (v === null || v === undefined) return { value: ND, unit: "" };
  if (metric === "potencia_kva" && Math.abs(v) >= 10_000) return { value: nf0.format(v / 1000), unit: "MVA" };
  return { value: fmt(v, metric), unit: METRIC_UNIT[metric] === "itens" ? "" : METRIC_UNIT[metric] };
}

/** Valor compacto + unidade para números de destaque (≥ 1 milhão vira "mi", ≥ 100 mil vira "mil"). */
export function fmtUnitCompact(v: number | null | undefined, metric: Metric): { value: string; unit: string } {
  if (v === null || v === undefined) return { value: ND, unit: "" };
  let x = v, unit = METRIC_UNIT[metric] === "itens" ? "" : METRIC_UNIT[metric];
  if (metric === "potencia_kva" && Math.abs(v) >= 10_000) { x = v / 1000; unit = "MVA"; }
  if (metric === "quantidade_registros" || metric === "quantidade_cod_id_distinto") unit = "";
  // contagem não vira "12,5 mil": sai inteira, com separador de milhar
  const value = Math.abs(x) >= 100_000 && !ehMetricaContagem(metric) ? compact.format(x) : fmt(x, metric === "potencia_kva" ? "potencia_kva" : metric);
  return { value, unit };
}

export function fmtCompact(v: number | null | undefined, metric?: Metric): string {
  if (v === null || v === undefined) return ND;
  if (ehMetricaContagem(metric)) return fmt(v, metric);       // contagem: inteiro completo, nunca "1,2 mi"
  if (metric === "potencia_kva" && Math.abs(v) >= 10_000) return `${compact.format(v / 1000)} MVA`;
  const s = Math.abs(v) < 10_000 ? fmt(v, metric) : compact.format(v);
  if (metric === "extensao_km") return `${s} km`;
  if (metric === "potencia_kva") return `${s} kVA`;
  return s;
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return ND;
  return `${v > 0 ? "+" : ""}${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v * 100)}%`;
}

export function fmtShare(v: number): string {
  return `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(v * 100)}%`;
}

export function fmtDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Área física/geográfica não é contagem nem comprimento: suporta decimais com unidade própria.
 * A origem publica SUB em m² (1 casa) e CONJ em km² (até 6 casas para não virar zero visual). */
const nfAreaM2 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const nfAreaKm2 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 6 });
export function fmtAreaObjeto(v: number | null | undefined, unidade: "m²" | "km²"): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return ND;
  return (unidade === "m²" ? nfAreaM2 : nfAreaKm2).format(v);
}

/** Unidades exibidas por objeto de infraestrutura (inventário e indicadores). */
export type UnidadeObjeto = "itens" | "UC" | "municípios" | "km" | "kVA" | "m²" | "km²" | "%" | "h" | "interrupções" | "razão" | `${string}/${string}`;
const nfPct = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const nfRazao = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const nfRazaoPeq = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 3 });

/** Valor de um objeto na sua unidade, sem a unidade. Área NÃO é contagem (NUC-48/65): delega a fmtAreaObjeto (m² com a casa
 *  publicada, km² sem virar zero visual); nulo -> N/D, nunca zero. Percentual chega como fração (0..1). Razões pequenas (< 1) mantêm 3
 *  algarismos significativos para não virarem "0,00". Contagens continuam inteiras (fracionária = erro de contrato). */
export function fmtMedida(v: number | null | undefined, un: UnidadeObjeto): string {
  if (v === null || v === undefined || Number.isNaN(v)) return ND;
  if (un === "m²" || un === "km²") return fmtAreaObjeto(v, un);
  if (un === "km") return fmt(v, "extensao_km");
  if (un === "kVA") return fmt(v, "potencia_kva");
  if (un === "%") return `${nfPct.format(v * 100)}%`;
  // continuidade (DEC em horas, FEC em interrupções, valor ÷ limite): valores ANEEL com 2 casas, nunca arredondados a inteiro
  if (un === "h" || un === "interrupções" || un === "razão") return nfRazao.format(v);
  if (un.includes("/")) return v !== 0 && Math.abs(v) < 1 ? nfRazaoPeq.format(v) : nfRazao.format(v);
  return fmt(v, "quantidade");
}

export function fmtArea(km2: number | null | undefined) {
  if (km2 === null || km2 === undefined) return ND;
  return `${nf0.format(km2)} km²`;
}

/** Diferença A − B e variação relativa a B. Sem percentual se B = 0 ou se algum lado é N/D. */
export function diff(a: number | null, b: number | null) {
  if (a === null || b === null) return { abs: null, rel: null };
  return { abs: a - b, rel: b === 0 ? null : (a - b) / b };
}

export function csvEscape(s: string | number | null | undefined) {
  const t = s === null || s === undefined ? "" : String(s);
  return /[",\n;]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
}

export function toCSV(header: string[], rows: Array<Array<string | number | null>>) {
  return [header.map(csvEscape).join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n") + "\n";
}

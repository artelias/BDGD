import type { Dataset } from "./dataset";

/* Cobertura nacional (NUC-27). O pacote 2025 processa as distribuidoras com BDGD 2025 publicada; o universo histórico
 * considerado é maior (release.cobertura). Enquanto houver distribuidoras históricas sem BDGD 2025, nenhum valor é
 * apresentado como "Brasil": o que existe é o SUBTOTAL das distribuidoras processadas, sempre rotulado com a cobertura.
 * Declarar o universo 2025 completo (por exemplo, confirmando que as históricas foram incorporadas) é decisão de
 * homologação, não desta camada. */

/* Universo nacional do período 2022–2025 (auditoria local de 02/12/2026; evidência em docs/NUC-25-26-27/universo-nacional-2022-2025.csv).
 * Os 15 códigos do universo histórico sem BDGD 2025 NÃO são todos lacunas de 2025:
 *  - FORA_DO_PERIODO: nenhuma BDGD em 2022, 2023, 2024 nem 2025 no acervo (série histórica e catálogo locais). Não entram no
 *    denominador do período; o status regulatório atual de cada código (incorporação, encerramento) não é afirmado aqui;
 *  - SUCEDIDAS: incorporadas com sucessão documentada (eventos_sucessao.csv); em 2025 os conjuntos estão na sucessora;
 *  - LACUNAS_2025: publicaram BDGD em 2022/2023 e não têm BDGD 2025 no pacote; seguem como permissionárias (fontes públicas),
 *    logo o total 2025 continua sendo SUBTOTAL. */
export const FORA_DO_PERIODO = ["70", "71", "72", "73", "75", "84", "386", "397", "5217", "6896"];
export const SUCEDIDAS: Record<string, { destino: number; efetivacao: string }> = { "6611": { destino: 6600, efetivacao: "2023-04-30" }, "6612": { destino: 6585, efetivacao: "2022-11-30" } };
export const LACUNAS_2025: Record<string, string> = { "2904": "Cooperaliança", "5274": "Ceres", "5279": "Cerci" };

export interface CoberturaNacional {
  /** universo nacional comprovado para 2025 */
  completa: boolean;
  /** distribuidoras com BDGD 2025 processada no pacote */
  processadas: number;
  /** distribuidoras históricas consideradas no universo */
  historicas: number;
  /** códigos DIST históricos sem BDGD 2025 publicada */
  semPublicacao: string[];
  /** distribuidoras em operação no período sem BDGD 2025 no pacote (lacunas reais do total 2025) */
  lacunas: string[];
  /** denominador do período: processadas + lacunas reais */
  universoPeriodo: number;
}

export function coberturaNacional(ds: Dataset): CoberturaNacional {
  const c = ds.raw.release.cobertura;
  const sem = c?.sem_publicacao_2025 ?? [];
  // código sem classificação documentada conta como lacuna (falha fechada): nunca encolhe o denominador sem evidência
  const lacunas = sem.filter((d) => !FORA_DO_PERIODO.includes(d) && !SUCEDIDAS[d]);
  return { completa: lacunas.length === 0, processadas: ds.dists.length, historicas: c?.distribuidoras_historicas_consideradas ?? ds.dists.length, semPublicacao: [...sem],
    lacunas, universoPeriodo: ds.dists.length + lacunas.length };
}

/** O escopo pedido é o país inteiro (todas as DISTs do pacote). */
export const escopoNacional = (ds: Dataset, dists: number[]) => ds.dists.length > 0 && ds.dists.every((d) => dists.includes(d.dist));

/** Rótulo curto do subtotal nacional, com a cobertura: nunca "Brasil". */
export function rotuloSubtotalNacional(ds: Dataset, comValor?: number): string {
  const c = coberturaNacional(ds);
  const base = comValor !== undefined && comValor < c.processadas ? `${comValor} de ${c.processadas} distribuidoras com BDGD 2025` : `${c.processadas} distribuidoras com BDGD 2025`;
  return `Subtotal de ${base}`;
}

/** Motivo explícito para um total nacional que não pode ser apresentado como Brasil. */
export function motivoNacional(ds: Dataset, opts: { nd?: number; ausentes?: number } = {}): string {
  const c = coberturaNacional(ds);
  const partes: string[] = [];
  if (!c.completa) partes.push(`${c.lacunas.length} de ${c.universoPeriodo} distribuidoras em operação no período sem BDGD 2025 no pacote (${c.lacunas.map((d) => LACUNAS_2025[d] ?? `DIST ${d}`).join(", ")})`);
  if (opts.nd) partes.push(`${opts.nd} distribuidora(s) sem valor homologado nesta medida`);
  if (opts.ausentes) partes.push(`${opts.ausentes} sem a tabela no GDB`);
  return partes.length ? `Total Brasil indisponível: ${partes.join("; ")}.` : "";
}

/** NUC-37: nota obrigatória quando a participação usa a base nacional observada no lugar do Brasil completo. */
export const NOTA_BRASIL_OBSERVADO = "Percentual calculado sobre o subtotal nacional observado das distribuidoras com dados válidos para esta medida. Não representa a cobertura integral do Brasil.";

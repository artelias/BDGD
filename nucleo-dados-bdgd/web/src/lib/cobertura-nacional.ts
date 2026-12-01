import type { Dataset } from "./dataset";

/* Cobertura nacional (NUC-27). O pacote 2025 processa as distribuidoras com BDGD 2025 publicada; o universo histórico
 * considerado é maior (release.cobertura). Enquanto houver distribuidoras históricas sem BDGD 2025, nenhum valor é
 * apresentado como "Brasil": o que existe é o SUBTOTAL das distribuidoras processadas, sempre rotulado com a cobertura.
 * Declarar o universo 2025 completo (por exemplo, confirmando que as históricas foram incorporadas) é decisão de
 * homologação, não desta camada. */

export interface CoberturaNacional {
  /** universo nacional comprovado para 2025 */
  completa: boolean;
  /** distribuidoras com BDGD 2025 processada no pacote */
  processadas: number;
  /** distribuidoras históricas consideradas no universo */
  historicas: number;
  /** códigos DIST históricos sem BDGD 2025 publicada */
  semPublicacao: string[];
}

export function coberturaNacional(ds: Dataset): CoberturaNacional {
  const c = ds.raw.release.cobertura;
  const sem = c?.sem_publicacao_2025 ?? [];
  return { completa: sem.length === 0, processadas: ds.dists.length, historicas: c?.distribuidoras_historicas_consideradas ?? ds.dists.length, semPublicacao: [...sem] };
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
  if (!c.completa) partes.push(`${c.semPublicacao.length} de ${c.historicas} distribuidoras históricas sem BDGD 2025 publicada`);
  if (opts.nd) partes.push(`${opts.nd} distribuidora(s) sem valor homologado nesta medida`);
  if (opts.ausentes) partes.push(`${opts.ausentes} sem a tabela no GDB`);
  return partes.length ? `Total Brasil indisponível: ${partes.join("; ")}.` : "";
}

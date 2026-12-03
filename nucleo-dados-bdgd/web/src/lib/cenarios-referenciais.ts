/** Contrato de cenários de custo com subtotais materializados fora do navegador (NUC-61).
 * Não há matching com BDGD, juros, orçamento real ou agregação de itens heterogêneos. */
export interface CenarioReferencia {
  id: string;
  classe_fonte: "compras" | "orcamento";
  fonte: string;
  regiao: string;
  categoria: string;
  descricao: string;
  escopo: string;
  mes_base: string;
  unidade: "un" | "m";
  preco_unitario_centavos: number;
  origem: string;
  url: string;
  limitacoes: string;
  subtotais_centavos: Record<string, number>;
}
export interface CenariosReferenciaProduto {
  versao: string;
  data_referencia: string;
  nota: string;
  quantidades: number[];
  referencias: CenarioReferencia[];
}

export function lerCenariosReferenciais(json: unknown): CenariosReferenciaProduto {
  if (!json || typeof json !== "object") throw Error("Contrato de cenários não disponível.");
  const d = json as Partial<CenariosReferenciaProduto>;
  if (typeof d.versao !== "string" || !d.versao.startsWith("cenarios-documentais-") ||
      typeof d.nota !== "string" || typeof d.data_referencia !== "string" ||
      !Array.isArray(d.quantidades) || !Array.isArray(d.referencias) ||
      !d.quantidades.length || !d.referencias.length) throw Error("Contrato de cenários incompleto.");
  const qtd = d.quantidades;
  if (qtd.some(q => !Number.isSafeInteger(q) || q <= 0) || new Set(qtd).size !== qtd.length) throw Error("Quantidades inválidas.");
  const ids = new Set<string>();
  for (const item of d.referencias) {
    if (!item || typeof item !== "object" ||
        typeof item.id !== "string" || ids.has(item.id) ||
        !["compras","orcamento"].includes(item.classe_fonte) ||
        !["un","m"].includes(item.unidade) ||
        !Number.isSafeInteger(item.preco_unitario_centavos) || item.preco_unitario_centavos <= 0 ||
        !item.subtotais_centavos || typeof item.subtotais_centavos !== "object" ||
        !/^https:\/\//.test(item.url) || !item.fonte || !item.descricao || !item.escopo ||
        !item.mes_base || !item.origem || !item.limitacoes) throw Error("Cenário documental inválido.");
    ids.add(item.id);
    for (const q of qtd) {
      if (!Number.isSafeInteger(item.subtotais_centavos[String(q)]) ||
          item.subtotais_centavos[String(q)] <= 0) throw Error("Subtotal documental inválido.");
    }
  }
  return d as CenariosReferenciaProduto;
}

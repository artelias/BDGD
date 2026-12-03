/** Preços documentais de distribuição: somente observações verificadas na fonte, sem interpolação ou atualização implícita. */
export type PrecoDistribuicao = {
  fonte: string;
  regiao: string;
  categoria: string;
  descricao: string;
  escopo: string;
  mesBase: string;
  unidade: string;
  preco: number;
  origem: string;
  url: string;
  limitacoes: string;
};

const COLUNAS = [
  "fonte", "regiao", "categoria", "descricao", "escopo", "mes_base",
  "unidade", "preco_unitario_brl", "origem", "url", "limitacoes",
] as const;

/** Parser de CSV delimitado por ponto e vírgula, incluindo campos entre aspas e quebras de linha. */
function linhasCsv(texto: string): string[][] {
  const linhas: string[][] = [];
  let campos: string[] = [];
  let campo = "";
  let aspas = false;
  const dados = texto.replace(/^\uFEFF/, "");
  for (let i = 0; i < dados.length; i++) {
    const char = dados[i];
    if (char === '"') {
      if (aspas && dados[i + 1] === '"') { campo += '"'; i++; }
      else aspas = !aspas;
    } else if (char === ";" && !aspas) {
      campos.push(campo);
      campo = "";
    } else if ((char === "\n" || char === "\r") && !aspas) {
      if (char === "\r" && dados[i + 1] === "\n") i++;
      campos.push(campo);
      if (campos.some(v => v.trim() !== "")) linhas.push(campos);
      campo = "";
      campos = [];
    } else {
      campo += char;
    }
  }
  if (aspas) throw Error("CSV de preços com aspas não fechadas.");
  if (campo || campos.length) {
    campos.push(campo);
    if (campos.some(v => v.trim() !== "")) linhas.push(campos);
  }
  return linhas;
}

export function lerPrecosDistribuicao(csv: string): PrecoDistribuicao[] {
  const [cabecalho, ...linhas] = linhasCsv(csv);
  if (!cabecalho || cabecalho.join(";") !== COLUNAS.join(";")) throw Error("Contrato do catálogo de preços de distribuição inválido.");
  return linhas.map((row, i) => {
    if (row.length !== COLUNAS.length) throw Error("Linha " + (i + 2) + " do catálogo com colunas incompatíveis.");
    const [fonte, regiao, categoria, descricao, escopo, mesBase, unidade, valor, origem, url, limitacoes] = row.map(v => v.trim());
    if (!/^\d+(?:,\d{1,6})?$/.test(valor)) throw Error("Preço unitário documental inválido na linha " + (i + 2) + ".");
    const preco = Number(valor.replace(",", "."));
    if (!Number.isFinite(preco) || preco <= 0 || !["m", "un"].includes(unidade) ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(mesBase) || !/^https:\/\//.test(url) ||
      !fonte || !categoria || !descricao || !escopo || !origem || !limitacoes) {
      throw Error("Referência documental incompleta ou inválida na linha " + (i + 2) + ".");
    }
    return { fonte, regiao, categoria, descricao, escopo, mesBase, unidade, preco, origem, url, limitacoes };
  });
}

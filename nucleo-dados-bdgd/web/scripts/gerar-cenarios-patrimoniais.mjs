/**
 * NUC-61: cenários documentais gerados OFFLINE (nunca no navegador).
 * Execução: node scripts/gerar-cenarios-patrimoniais.mjs [--check]
 * --check: exige identidade byte a byte com o JSON versionado.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/2025-12-31/inteligencia-patrimonial");
const fontes = [["compras", "precos-distribuicao.csv"], ["orcamento", "precos-seop-pa-2024.csv"]];
const campos = ["fonte","regiao","categoria","descricao","escopo","mes_base","unidade","preco_unitario_brl","origem","url","limitacoes"];
const quantidades = [1, 5, 10, 25, 50, 100];
function linhasCSV(texto) {
  const out = []; let row = [], campo = "", aspas = false;
  const src = texto.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"') {
      if (aspas && src[i + 1] === '"') { campo += '"'; i++; }
      else aspas = !aspas;
    } else if (c === ";" && !aspas) { row.push(campo); campo = ""; }
    else if ((c === "\r" || c === "\n") && !aspas) {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(campo);
      if (row.some(x => x.trim())) out.push(row);
      row = []; campo = "";
    } else campo += c;
  }
  if (aspas) throw Error("CSV com aspas não fechadas");
  if (campo || row.length) {
    row.push(campo);
    if (row.some(x => x.trim())) out.push(row);
  }
  return out;
}
const referencias = [];
for (const [classe, arquivo] of fontes) {
  const [header, ...linhas] = linhasCSV(readFileSync(resolve(root, arquivo), "utf8"));
  if (header?.join(";") !== campos.join(";")) throw Error("Contrato CSV inválido: " + arquivo);
  linhas.forEach((row, i) => {
    if (row.length !== campos.length) throw Error("Colunas inválidas em " + arquivo + ":" + (i + 2));
    const d = Object.fromEntries(campos.map((k,j)=>[k,row[j].trim()]));
    if (!/^\d+,\d{2}$/.test(d.preco_unitario_brl) || !/^https:\/\//.test(d.url) ||
        !["un", "m"].includes(d.unidade) || !d.escopo || !d.limitacoes) throw Error("Preço/fonte/escopo inválidos: " + arquivo + ":" + (i + 2));
    const centavos = Number(BigInt(d.preco_unitario_brl.replace(",", "")));
    if (!Number.isSafeInteger(centavos) || centavos <= 0) throw Error("Valor fora do intervalo seguro");
    const subtotais_centavos = Object.fromEntries(quantidades.map(q => [q, centavos * q]));
    if (Object.values(subtotais_centavos).some(x => !Number.isSafeInteger(x))) throw Error("Subtotal fora do intervalo seguro");
    referencias.push({
      id: classe + "-" + String(i+1).padStart(3,"0"), classe_fonte: classe, fonte:d.fonte,
      regiao:d.regiao, categoria:d.categoria, descricao:d.descricao, escopo:d.escopo,
      mes_base:d.mes_base, unidade:d.unidade, preco_unitario_centavos:centavos,
      origem:d.origem,url:d.url,limitacoes:d.limitacoes,subtotais_centavos
    });
  });
}
const doc = {
  versao:"cenarios-documentais-2026-12-03/1",data_referencia:"2026-12-03",
  nota:"Cenários de um único item com quantidades predefinidas, precificados exatamente na fonte nominal. Não incluem atualização monetária, frete, tributos, BDI ou serviços além dos explicitamente presentes na fonte. Não são investimento efetivo, orçamento aprovado, BRR ou valoração BDGD.",
  quantidades,referencias
};
const texto = JSON.stringify(doc,null,2) + "\n";
const destino = resolve(root,"cenarios-referenciais.json");
if (process.argv.includes("--check")) {
  if (texto !== readFileSync(destino,"utf8")) { console.error("Cenários patrimoniais diferentes das fontes; regenere offline antes de commitar."); process.exitCode = 1; }
  else console.log("Cenários patrimoniais reproduzíveis:",referencias.length,"referências.", quantidades.length,"quantidades.");
} else {
  writeFileSync(destino,texto);
  console.log("Cenários gerados:",referencias.length,"referências.", quantidades.length,"quantidades.");
}

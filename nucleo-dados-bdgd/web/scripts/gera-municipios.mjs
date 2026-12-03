// NUC-47 — lista materializada de municípios da barra de recorte universal (territorial/municipios.json).
// Mesma regra e mesma ordem de listaMunicipios() (src/lib/filtros-universais.ts), calculadas aqui uma vez, offline:
// o navegador deixa de baixar conceitos/consumidores.json (1,7 MB) e de ordenar 5.570 nomes a cada abertura com município.
// tests/municipios-lista.test.ts recalcula com a função do app e exige igualdade exata (e o sha256 da origem).
// Uso: node scripts/gera-municipios.mjs [public/data/2025-12-31]
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const DATA = resolve(process.argv[2] ?? "public/data/2025-12-31");
const fonte = resolve(DATA, "conceitos/consumidores.json");
const bruto = readFileSync(fonte);
const cd = JSON.parse(bruto.toString("utf8"));
if (!cd?.cubos?.municipio) throw new Error("cubo municipal de consumidores ausente");
const pm = cd.cubos.municipio.dims.indexOf("municipio") + 1;
const pres = new Map();
for (const r of cd.cubos.municipio.rows) { const i = r[pm]; if (!pres.has(i)) pres.set(i, new Set()); pres.get(i).add(r[0]); }
const lista = (cd.valores.municipio ?? []).map((code, i) => {
  const label = cd.rotulos.municipio?.[code] ?? code;
  const uf = /\(([A-Z]{2})\)\s*$/.exec(label)?.[1] ?? "—";
  return { code, label, uf, dists: [...(pres.get(i) ?? [])].sort((a, b) => a - b) };
}).sort((a, b) => a.uf.localeCompare(b.uf) || a.label.localeCompare(b.label, "pt-BR"));
// sha256 com o fim de linha normalizado: o mesmo arquivo tem CRLF no checkout Windows e LF no CI
const sha = createHash("sha256").update(bruto.toString("utf8").replace(/\r\n/g, "\n")).digest("hex");
const out = { versao: "municipios-2025-12-31/1", fonte: "conceitos/consumidores.json (cubo municipio)", sha256_fonte: sha,
  campos: ["code", "label", "uf", "dists"], rows: lista.map((m) => [m.code, m.label, m.uf, m.dists]) };
writeFileSync(resolve(DATA, "territorial/municipios.json"), JSON.stringify(out));
console.log(JSON.stringify({ municipios: out.rows.length, bytes: Buffer.byteLength(JSON.stringify(out)) }));

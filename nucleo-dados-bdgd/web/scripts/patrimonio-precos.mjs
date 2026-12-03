import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
const root = new URL("../", import.meta.url);
const fonte = new URL("../patrimonio/precos/dados/catalogo_web.json.gz", root);
const destino = new URL("public/data/2025-12-31/inteligencia-patrimonial/catalogo/", root);
await mkdir(destino, { recursive: true });
const grupos = JSON.parse(gunzipSync(await readFile(fonte)).toString("utf8"));
for (const [id, dados] of Object.entries(grupos)) {
  if (!/^\d+$/.test(id)) throw Error("Identificador inválido no catálogo.");
  await writeFile(new URL(id + ".json.gz", destino), gzipSync(JSON.stringify(dados)));
}

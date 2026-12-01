/** Portão de publicação do Motor V2.
 *
 * O produto interno (data-motor-v2/) NUNCA é copiado como está. Quando o portão abre, o que vai para public/data/motor-v2/
 * é o perfil público filtrado pelo termo 08 (scripts/motor-v2-publico.mjs): 25 combinações, sem consumidores reconciliados,
 * sem kVA e sem as taxas que reconstruiriam um cenário bloqueado.
 *
 * Modos (scripts/motor-v2-modo.mjs, a mesma regra do next.config.mjs):
 *  - "homologacao": NEXT_PUBLIC_MOTOR_V2=homologacao ou preview da Vercel (VERCEL_ENV=preview);
 *  - "publicacao":  só com autorização explícita na build de produção (MOTOR_V2_PUBLICACAO=experimental-termo-08), que
 *                   depende do aceite humano do termo 08. Sem ela a produção continua com o portão fechado;
 *  - "":            fechado. A pasta é removida antes da build e a interface mostra apenas o aviso do portão. */
import { existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { modoMotorV2 } from "./motor-v2-modo.mjs";
import { gerarProdutoPublico } from "./motor-v2-publico.mjs";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const origem = resolve(web, "data-motor-v2");
const destino = resolve(web, "public/data/motor-v2");

const modo = modoMotorV2();
rmSync(destino, { recursive: true, force: true });
if (modo) {
  if (!existsSync(resolve(origem, "indice.json"))) throw new Error("Portão do Motor V2 aberto sem data-motor-v2/indice.json.");
  const m = gerarProdutoPublico(origem, destino);
  console.log(`MOTOR V2: portão aberto (${modo}); perfil público ${m.perfil} gerado em public/data/motor-v2 (${Object.keys(m.arquivos).length} arquivos, índice sha256 ${m.arquivos["indice.json"]}).`);
} else {
  console.log("MOTOR V2: portão de publicação fechado; produto experimental fora de public/.");
}

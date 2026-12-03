import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { listaMunicipios, type ListaMunicipiosArquivo } from "../src/lib/filtros-universais";
import type { ConceitoData } from "../src/lib/types";

/* NUC-47 — a lista de municípios da barra de recorte universal é MATERIALIZADA (territorial/municipios.json) em vez de calculada no
 * navegador a partir do cubo de consumidores: tem de ser exatamente a mesma (códigos, rótulos, UF, DISTs e ordem) e vir do cubo atual. */
const DATA = resolve(__dirname, "../public/data/2025-12-31");
const ARQ = resolve(DATA, "territorial/municipios.json");
const FONTE = resolve(DATA, "conceitos/consumidores.json");

describe.skipIf(!existsSync(ARQ))("lista materializada de municípios (NUC-47)", () => {
  it("é idêntica à calculada pela função do app sobre o cubo de consumidores publicado", () => {
    const bruto = readFileSync(FONTE);
    const arq = JSON.parse(readFileSync(ARQ, "utf8")) as ListaMunicipiosArquivo;
    // sha256 com o fim de linha normalizado: o mesmo arquivo pode ter CRLF no checkout Windows e LF no CI
    expect(arq.sha256_fonte).toBe(createHash("sha256").update(bruto.toString("utf8").replace(/\r\n/g, "\n")).digest("hex"));
    const ref = listaMunicipios(JSON.parse(bruto.toString("utf8")) as ConceitoData)!;
    expect(arq.campos).toEqual(["code", "label", "uf", "dists"]);
    expect(arq.rows).toEqual(ref.map((m) => [m.code, m.label, m.uf, m.dists]));
    expect(arq.rows.length).toBeGreaterThan(5500);
  });
});

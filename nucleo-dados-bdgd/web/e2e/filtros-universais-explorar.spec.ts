import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// NUC-26 — filtros universais no Explorar (análises, A1/A2, inventário). Esperados recalculados do pacote versionado.
const BASE = resolve(__dirname, "../public/data/2025-12-31");
const ler = (p: string) => JSON.parse(readFileSync(resolve(BASE, p), "utf8"));
const num = (s: string) => Number(s.replace(/[^\d,-]/g, "").replace(",", "."));
const valor = async (page: Page) => num(await page.getByTestId("valor-recorte").innerText());
async function csv(page: Page, alvo = page.getByTestId("explorar-csv")) {
  const [dl] = await Promise.all([page.waitForEvent("download"), alvo.click()]);
  return { nome: dl.suggestedFilename(), txt: Buffer.concat(await (await dl.createReadStream()).toArray()).toString("utf-8") };
}
const linhasCsv = (txt: string) => {
  const [h, ...ls] = txt.replace(/^﻿/, "").trim().split(/\r?\n/);
  const cols = h.split(",");
  return ls.map((l) => { const v = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((x) => x.replace(/,$/, "").replace(/^"|"$/g, "")); return Object.fromEntries(cols.map((c, i) => [c, v[i]])); });
};

function somaCubo(conceito: string, cubo: string, filtro: Record<string, string[]>, dist: number, medida = "quantidade") {
  const cd = ler(`conceitos/${conceito}.json`);
  const c = cd.cubos[cubo];
  const pm = 1 + c.dims.length + cd.medidas.indexOf(medida);
  let v = 0;
  for (const r of c.rows) if (r[0] === dist && Object.entries(filtro).every(([d, codes]) => codes.includes(cd.valores[d][r[1 + c.dims.indexOf(d)]]))) v += r[pm];
  return v;
}
/** soma direta do cubo territorial publicado (linhas sem a coluna DIST), sem o motor do portal */
function somaTerr(conceito: string, dist: number, filtro: Record<string, string[]>, medida = "quantidade") {
  const t = ler(`territorial/${conceito}/${dist}.json`);
  const c = t.cubos.territorial;
  const pm = c.dims.length + t.medidas.indexOf(medida);
  let v = 0;
  for (const r of c.rows)
    if (Object.entries(filtro).every(([d, codes]) => codes.includes(t.valores[d][r[c.dims.indexOf(d)]])) && r[pm] !== null && r[pm] !== -1) v += r[pm];
  return v;
}
const inv26 = ler("inventario/26.json");
const FLORESTA = inv26.sub.rows.find((r: unknown[]) => r[1] === "SE FLORESTA");
const SUB = `26:${FLORESTA[0]}`;
const ci = (c: string) => inv26.sub.cols.indexOf(c);

test.describe("NUC-26/33 — Subestação, Alimentador e Conjunto no Explorar (sem barra de recorte universal)", () => {
  test("subestação: Transformadores + cartão TUC 565 pelo cubo territorial; = inventário publicado; gráfico, tabela e CSV coincidem", async ({ page }) => {
    await page.goto(`/explorar/?ativo=transformadores&escopo=dists&dists=26&u_sub=${SUB}&c=565`);
    const v = somaTerr("transformadores", 26, { sub: [SUB], tipo: ["565"] });
    expect(v).toBe(Number(FLORESTA[ci("trafo_dist")]));   // duas vias independentes do ETL concordam
    await expect.poll(() => valor(page)).toBe(v);
    await expect(page.getByTestId("tabela-categorias")).toBeVisible();
    await expect(page.getByTestId("chart-categorias")).toBeVisible();
    const { nome, txt } = await csv(page);
    expect(nome).toContain("_recorte-universal");
    const ls = linhasCsv(txt);
    expect(ls.reduce((x, l) => x + Number(l.valor || 0), 0)).toBe(v);   // partição da análise soma o total
    expect(ls[0].fonte).toContain(`recorte universal u_sub=${SUB} via cubo territorial`);
    // cartões com números do próprio recorte (todos os tipos dentro da SE)
    await expect(page.getByTestId("cartao-todos")).not.toContainText("—");
  });

  test("subestação + característica essencial: interseção exata; limpar a característica restaura o total da SE", async ({ page }) => {
    await page.goto(`/explorar/?ativo=transformadores&escopo=dists&dists=26&u_sub=${SUB}&c=565&f=fases:ABC`);
    await expect.poll(() => valor(page)).toBe(somaTerr("transformadores", 26, { sub: [SUB], tipo: ["565"], fases: ["ABC"] }));
    await page.getByTestId("chips-recorte").getByRole("button", { name: /Fases de conexão/ }).click();
    await expect.poll(() => valor(page)).toBe(Number(FLORESTA[ci("trafo_dist")]));
    expect(decodeURIComponent(page.url())).toContain(`u_sub=${SUB}`);
  });

  test("característica fora do cubo territorial fica indisponível com motivo, sem número", async ({ page }) => {
    await page.goto(`/explorar/?ativo=transformadores&escopo=dists&dists=26&u_sub=${SUB}&c=565&f=classe_tensao:7`);
    await expect(page.getByTestId("recorte-indisponivel")).toContainText("classe de tensão fica sem fonte exata neste recorte");
    await expect(page.getByTestId("valor-recorte")).toHaveText("N/D");
  });

  // Regressões da revisão Codex (rodada 1): cartão preservado, bloqueio oficial e guarda por medida
  test("cartão de categoria ausente nas DISTs do recorte continua escolhido: zero, nunca a população inteira", async ({ page }) => {
    await page.goto(`/explorar/?ativo=reguladores&escopo=dists&dists=26&u_sub=${SUB}&c=AT`);
    const v = somaTerr("reguladores", 26, { sub: [SUB], nivel: ["AT"] });
    expect(v).toBe(0);
    await expect.poll(() => valor(page)).toBe(v);
    expect(decodeURIComponent(page.url())).toContain("c=AT");
    // sem categoria AT nas DISTs carregadas o cartão não é desenhado, mas a seleção continua visível e removível no chip do recorte
    await expect(page.getByTestId("chips-recorte")).toContainText("AT");
  });

  test("potência oficialmente bloqueada continua N/D no recorte territorial (igual à Matriz), nunca 0 kVA", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores&escopo=dists&dists=83&u_sub=83:SFOR&f=tipo:570&m=potencia_kva");
    await expect(page.getByTestId("valor-recorte")).toHaveText("N/D");
    await expect(page.getByTestId("guarda-vinculo")).toContainText(/TPOTAPRT|sem valor homologado/);
  });

  test("A1/A2 com subestação: sem fonte declarada e sem números sem recorte", async ({ page }) => {
    await page.goto(`/explorar/?ent=UCBT&tec=UCBT&escopo=dists&dists=26&u_sub=${SUB}`);
    const tec = page.getByTestId("visao-tecnica");
    await expect(tec.getByText("Recorte universal sem fonte nesta análise")).toBeVisible();
    await expect(tec.getByTestId("fato-quantidade")).toContainText("N/D");
    await expect(tec.getByTestId("fato-quantidade")).toContainText("sem cubo por infraestrutura");
  });

  test("lista de alimentadores recortada pela subestação do próprio cadastro; total coerente com a lista", async ({ page }) => {
    await page.goto(`/explorar/?ativo=alimentadores&escopo=dists&dists=26&u_sub=${SUB}&vis=equipamento`);
    await expect.poll(() => valor(page)).toBe(Number(FLORESTA[ci("alimentadores")]));
    const linhas = page.getByTestId("inv-tabela").locator("tbody tr");
    await expect(linhas).toHaveCount(Number(FLORESTA[ci("alimentadores")]));
    for (const t of await linhas.allInnerTexts()) expect(t).toContain("SE FLORESTA");
  });

  test("acessibilidade do Explorar com recorte universal", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/explorar/?ativo=transformadores&escopo=dists&dists=26&u_sub=${SUB}&c=565`);
    await page.waitForLoadState("networkidle");
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude(".maplibregl-canvas").analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });

  test("@mobile recorte universal no Explorar cabe na tela e mantém o valor", async ({ page }) => {
    await page.goto(`/explorar/?ativo=transformadores&escopo=dists&dists=26&u_sub=${SUB}&c=565`);
    const vw = page.viewportSize()!.width;
    for (const id of ["explorar-universal-sub", "explorar-universal-chips", "valor-recorte"]) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(vw + 1);
    }
    await expect.poll(() => valor(page)).toBe(Number(FLORESTA[ci("trafo_dist")]));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

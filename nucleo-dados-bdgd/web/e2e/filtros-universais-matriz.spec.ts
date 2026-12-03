import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// NUC-25 — filtros universais na Matriz Nacional. Os valores esperados são recalculados aqui, de forma independente,
// a partir do pacote versionado (public/data). A reconciliação com Parquet/GDB fica pendente para a base local.
const BASE = resolve(__dirname, "../public/data/2025-12-31");
const ler = (p: string): any => JSON.parse(readFileSync(resolve(BASE, p), "utf8"));
const num = (s: string) => Number(s.replace(/[^\d,-]/g, "").replace(",", "."));
const total = async (page: Page, id: string) => num(await page.getByTestId(`total-${id}`).innerText());

const inv26 = ler("inventario/26.json");
const linhaSub = (nome: string) => inv26.sub.rows.find((r: unknown[]) => r[1] === nome) as Array<string | number | null>;
const colSub = (c: string) => inv26.sub.cols.indexOf(c) as number;
const FLORESTA = linhaSub("SE FLORESTA");
const SUB = `26:${FLORESTA[0]}`;

/** soma direta das linhas de um cubo do conceito (sem o motor do portal) */
function somaCubo(conceito: string, cubo: string, filtro: Record<string, string[]>, dist: number, medida = "quantidade") {
  const cd = ler(`conceitos/${conceito}.json`);
  const c = cd.cubos[cubo];
  const pm = 1 + c.dims.length + cd.medidas.indexOf(medida);
  let v = 0;
  for (const r of c.rows) {
    if (r[0] !== dist) continue;
    if (Object.entries(filtro).every(([d, codes]) => codes.includes(cd.valores[d][r[1 + c.dims.indexOf(d)]]))) v += r[pm];
  }
  return v;
}

/** soma direta do cubo territorial publicado (arquivo da DIST, linhas sem a coluna DIST), sem o motor do portal */
function somaTerr(conceito: string, dist: number, filtro: Record<string, string[]>, medida = "quantidade") {
  const t = ler(`territorial/${conceito}/${dist}.json`);
  const c = t.cubos.territorial;
  const pm = c.dims.length + t.medidas.indexOf(medida);
  let v = 0;
  for (const r of c.rows)
    if (Object.entries(filtro).every(([d, codes]) => codes.includes(t.valores[d][r[c.dims.indexOf(d)]])) && r[pm] !== null && r[pm] !== -1) v += r[pm];
  return v;
}

test.describe("NUC-25 — recorte universal na Matriz Nacional", () => {
  test("subestação: valores = linha do inventário publicado; coluna sem fonte declarada e sem soma parcial", async ({ page }) => {
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist,consumidores,medidores&u_sub=${SUB}`);
    await expect(page.getByTestId("matriz-universal-chips")).toContainText("SE FLORESTA");
    await expect.poll(() => total(page, "trafo_dist")).toBe(Number(FLORESTA[colSub("trafo_dist")]));
    expect(await total(page, "consumidores")).toBe(Number(FLORESTA[colSub("consumidores")]));
    // NUC-38: medidores (EQME) herdam a subestação da UC/UG medida (campo oficial EQME.UC_UG): valor = cubo territorial
    expect(await total(page, "medidores")).toBe(somaTerr("medidores", 26, { sub: [SUB] }));
    await expect(page.locator("[data-dist]")).toHaveCount(1);
  });

  test("pela interface: busca a subestação, filtro da coluna sem fonte e limpar o universal preserva o filtro da coluna", async ({ page }) => {
    await page.goto("/matriz/?dists=26&ativos=trafo_dist");
    const semUniversal = await total(page, "trafo_dist");
    await page.getByTestId("matriz-universal-sub").click();
    await page.getByLabel("Buscar em Subestação").fill("FLORESTA");
    await page.getByRole("button", { name: /SE FLORESTA/ }).first().click();
    await page.keyboard.press("Escape");
    await expect.poll(() => decodeURIComponent(page.url())).toContain(`u_sub=${SUB}`);
    await expect.poll(() => total(page, "trafo_dist")).toBe(Number(FLORESTA[colSub("trafo_dist")]));
    expect(Number(FLORESTA[colSub("trafo_dist")])).toBeLessThan(semUniversal);
    // filtro específico do transformador dentro da subestação: cubo territorial (base local)
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist&u_sub=${SUB}&cf=trafo_dist~fases:ABC`);
    await expect.poll(() => total(page, "trafo_dist")).toBe(somaTerr("transformadores", 26, { sub: [SUB], tipo: ["565"], fases: ["ABC"] }));
    await page.getByTestId("matriz-universal-limpar").click();
    await expect.poll(() => decodeURIComponent(page.url())).not.toContain("u_sub");
    expect(decodeURIComponent(page.url())).toContain("cf=trafo_dist~fases:ABC");
    await expect.poll(() => total(page, "trafo_dist")).toBe(somaCubo("transformadores", "principal", { tipo: ["565"], fases: ["ABC"] }, 26));
  });

  test("localização urbana ∩ filtro da coluna = soma exata do cubo principal", async ({ page }) => {
    await page.goto("/matriz/?dists=26&ativos=trafo_dist&u_area=UB&cf=trafo_dist~fases:ABC");
    const esperado = somaCubo("transformadores", "principal", { tipo: ["565"], fases: ["ABC"], area: ["UB"] }, 26);
    expect(esperado).toBeGreaterThan(0);
    await expect.poll(() => total(page, "trafo_dist")).toBe(esperado);
    // alterar o universal recalcula sem perder o filtro da coluna
    await page.getByRole("radio", { name: "Não urbana" }).click();
    await expect.poll(() => total(page, "trafo_dist")).toBe(somaCubo("transformadores", "principal", { tipo: ["565"], fases: ["ABC"], area: ["NU"] }, 26));
    expect(decodeURIComponent(page.url())).toContain("cf=trafo_dist~fases:ABC");
  });

  test("município: só DISTs com registros; guarda de cobertura deixa N/D (não zero) o que o cubo municipal não cobre", async ({ page }) => {
    await page.goto("/matriz/?ativos=trafo_dist,trafo_medida,rede_mt&u_mun=1200401");
    await expect(page.getByTestId("matriz-universal-chips")).toContainText("Rio Branco (AC)");
    await expect(page.locator("[data-dist]")).toHaveCount(1);
    await expect(page.locator('[data-dist="26"]')).toBeVisible();
    await expect.poll(() => total(page, "trafo_dist")).toBe(somaCubo("transformadores", "municipio", { municipio: ["1200401"], tipo: ["565"] }, 26));
    const medida = page.locator('[data-dist="26"] [data-col="trafo_medida"]');
    await expect(medida).toHaveText("N/D");
    await expect(medida).toHaveAttribute("title", /não cobre toda a população/);
    // rede MT (SSDMT) não tem MUN: N/D com motivo pelo cubo territorial, nunca zero
    await expect(page.locator('[data-dist="26"] [data-col="rede_mt"]')).toHaveAttribute("title", /não identifica município/);
    await expect(page.getByTestId("total-rede_mt")).toHaveText("N/D");
  });

  test("níveis cruzados pelo vínculo de cada registro (sem o cadastro CTMT.SUB) e recorte vazio sem número", async ({ page }) => {
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist,rede_mt&u_sub=${SUB}&u_ctmt=26:100535550`);
    await expect.poll(() => total(page, "trafo_dist")).toBe(somaTerr("transformadores", 26, { sub: [SUB], ctmt: ["26:100535550"], tipo: ["565"] }));
    expect(Math.abs(await total(page, "rede_mt") - somaTerr("redes", 26, { sub: [SUB], ctmt: ["26:100535550"], nivel: ["MT"] }, "extensao_km"))).toBeLessThanOrEqual(0.05); // km exibido com 1 casa
    await page.goto("/matriz/?dists=26&ativos=trafo_dist&u_mun=3550308");
    await expect(page.getByText("Nenhuma distribuidora do escopo tem registros no recorte universal")).toBeVisible();
  });

  test("CSV com recorte universal traz o código do recorte e a fonte; sem recorte, o contrato não muda", async ({ page }) => {
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist,medidores&u_sub=${SUB}`);
    await expect.poll(() => total(page, "trafo_dist")).toBeGreaterThan(0);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("matriz-csv").click()]);
    expect(dl.suggestedFilename()).toContain("_recorte-universal");
    const txt = Buffer.concat(await (await dl.createReadStream()).toArray()).toString("utf-8");
    expect(txt.split(/\r?\n/)[0]).toMatch(/,recorte_universal,fonte_recorte$/);
    expect(txt).toContain(`u_sub=${SUB}`);
    expect(txt).toContain("cubo territorial por distribuidora (vínculo de cada registro: SUB)");
    expect(txt).toMatch(/medidores/);
  });

  test("critério 1: município + subestação + alimentador + conjunto + urbano, depois filtro do transformador", async ({ page }) => {
    const u = { municipio: ["1200401"], sub: [SUB], ctmt: ["26:104451557"], conj: ["26:17309"], area: ["UB"] };
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist,consumidores&u_mun=1200401&u_sub=${SUB}&u_ctmt=26:104451557&u_conj=26:17309&u_area=UB`);
    await expect(page.getByTestId("matriz-universal-chips")).toContainText("Rio Branco (AC)");
    const semFases = somaTerr("transformadores", 26, { ...u, tipo: ["565"] });
    await expect.poll(() => total(page, "trafo_dist")).toBe(semFases);
    expect(await total(page, "consumidores")).toBe(somaTerr("consumidores", 26, { ...u, situacao: ["AT"] }));
    // filtro específico da família, aplicado DEPOIS do recorte universal: interseção exata
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist,consumidores&u_mun=1200401&u_sub=${SUB}&u_ctmt=26:104451557&u_conj=26:17309&u_area=UB&cf=trafo_dist~fases:ABC`);
    const comFases = somaTerr("transformadores", 26, { ...u, tipo: ["565"], fases: ["ABC"] });
    await expect.poll(() => total(page, "trafo_dist")).toBe(comFases);
    expect(comFases).toBeGreaterThan(0);
    expect(comFases).toBeLessThanOrEqual(semFases);
    // remover um universal recalcula sem perder o filtro da coluna
    await page.getByRole("button", { name: /Remover Alimentador/ }).click();
    await expect.poll(() => decodeURIComponent(page.url())).not.toContain("u_ctmt");
    expect(decodeURIComponent(page.url())).toContain("cf=trafo_dist~fases:ABC");
    const { ctmt: _c, ...semCtmt } = u; void _c;
    await expect.poll(() => total(page, "trafo_dist")).toBe(somaTerr("transformadores", 26, { ...semCtmt, tipo: ["565"], fases: ["ABC"] }));
  });

  test("opções coerentes: com o município escolhido, só alimentadores que o atendem", async ({ page }) => {
    await page.goto("/matriz/?ativos=trafo_dist&u_mun=1200401");
    await expect(page.getByTestId("matriz-universal-ctmt")).toBeEnabled();
    await page.getByTestId("matriz-universal-ctmt").click();
    await expect(page.getByRole("button", { name: /FLO-01C8/ }).first()).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("trocar as distribuidoras remove subestações de DIST fora do escopo", async ({ page }) => {
    await page.goto(`/matriz/?dists=31&ativos=trafo_dist&u_sub=${SUB}`);
    await expect.poll(() => decodeURIComponent(page.url())).not.toContain("u_sub");
    await expect(page.locator('[data-dist="31"]')).toBeVisible();
  });

  test("NUC-38: sem distribuidoras escolhidas, os seletores de infraestrutura listam o Brasil inteiro pelo índice nacional", async ({ page }) => {
    await page.goto("/matriz/?ativos=trafo_dist");
    for (const n of ["sub", "ctmt", "conj"]) await expect(page.getByTestId(`matriz-universal-${n}`)).toBeEnabled();
    await page.getByTestId("matriz-universal-sub").click();
    await expect(page.getByRole("dialog").last()).toContainText(/subestações de \d+ distribuidoras/);
    await page.keyboard.press("Escape");
  });

  test("acessibilidade da barra de recorte universal", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist&u_sub=${SUB}&u_area=UB`);
    await page.waitForLoadState("networkidle");
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).include('[data-testid="matriz-universal"]').analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  });

  test("@mobile barra de recorte universal cabe na tela, sem sobreposição", async ({ page }) => {
    await page.goto(`/matriz/?dists=26&ativos=trafo_dist&u_sub=${SUB}&u_area=UB`);
    const bar = page.getByTestId("matriz-universal");
    await expect(bar).toBeVisible();
    const vw = page.viewportSize()!.width;
    const caixa = (await bar.boundingBox())!;
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(vw + 1);
    for (const id of ["matriz-universal-mun", "matriz-universal-sub", "matriz-universal-limpar"]) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(vw + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

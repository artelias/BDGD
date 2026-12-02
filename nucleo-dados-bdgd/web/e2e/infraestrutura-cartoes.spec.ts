import { expect, test, type Page } from "@playwright/test";

// NUC-34 — Subestações, Alimentadores e Circuitos AT: só dois cartões (Todos / Por equipamento); Conjuntos mantém a tabela.
// Os valores esperados vêm do inventário publicado da MESMA release (nada fixo no código), somados aqui de forma independente.
const num = (s: string) => Number(s.replace(/[^\d,-]/g, "").replace(",", "."));
const ESPECIAL = new Set(["SEM_VINCULO", "SEM_CODIGO", "NA"]);
type Tab = { cols: string[]; rows: Array<Array<string | number | null>> };
async function inventario(page: Page, dist: number): Promise<Record<string, Tab>> {
  return (await page.request.get(`/data/2025-12-31/inventario/${dist}.json`)).json();
}
const soma = (t: Tab, col: string, esp = false) => t.rows.filter((r) => ESPECIAL.has(String(r[0])) === esp).reduce((x, r) => x + (typeof r[t.cols.indexOf(col)] === "number" ? (r[t.cols.indexOf(col)] as number) : 0), 0);

test.describe("NUC-34 — cartões Todos / Por equipamento", () => {
  test("Subestações: só dois cartões; Todos → Analisar por Propriedade e Por ativo", async ({ page }) => {
    await page.goto("/explorar/?ativo=subestacoes&escopo=dists&dists=7019");
    const cartoes = page.getByTestId("cartoes").getByRole("button");
    await expect(cartoes).toHaveCount(2);
    await expect(cartoes.nth(0)).toContainText("Todos");
    await expect(cartoes.nth(1)).toContainText("Por equipamento");
    await expect(page.getByTestId("cartao-PD")).toHaveCount(0);
    await expect(page.getByTestId("analise")).toBeVisible();
    await expect(page.getByTestId("analisar-por")).toContainText("Propriedade");
    await expect(page.getByTestId("tabela-categorias")).toContainText("Próprio distribuidor");
    await expect(page.getByTestId("inventario")).toHaveCount(0);
    // Analisar por → Por ativo: mesmo bloco, gráfico + tabela, quantidades = soma do inventário das SUB com vínculo
    await page.getByTestId("analisar-por").click();
    await page.getByRole("option", { name: "Por ativo" }).click();
    await expect.poll(() => decodeURIComponent(page.url())).toContain("por=__ativo");
    const inv = (await inventario(page, 7019)).sub;
    const tabela = page.getByTestId("tabela-por-ativo");
    await expect(tabela).toBeVisible();
    await expect(page.getByTestId("chart-por-ativo")).toBeVisible();
    expect(num(await page.getByTestId("por-ativo-alimentadores").locator("td").nth(1).innerText())).toBe(soma(inv, "alimentadores"));
    expect(num(await page.getByTestId("por-ativo-trafo_dist").locator("td").nth(1).innerText())).toBe(soma(inv, "trafo_dist"));
    expect(num(await page.getByTestId("por-ativo-chaves").locator("td").nth(1).innerText())).toBe(soma(inv, "chaves"));
    // km nunca vira contagem; "No recorte" N/D (tipos distintos sem total comum); Do Brasil* com nota
    await expect(page.getByTestId("por-ativo-rede_mt_km").locator("td").nth(1)).toContainText("km");
    await expect(page.getByTestId("por-ativo-alimentadores").locator("td").nth(2)).toContainText("N/D");
    await expect(tabela.locator("thead")).toContainText("Do Brasil*");
    await expect(page.getByTestId("por-ativo-nota")).toContainText("Não é um atributo da base");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("por-ativo-csv").click()]);
    expect(dl.suggestedFilename()).toContain("sub_por-ativo");
  });

  test("Subestações → Por equipamento: tabela original completa (44 SUB da Amazonas Energia) com totalizadores por coluna", async ({ page }) => {
    await page.goto("/explorar/?ativo=subestacoes&escopo=dists&dists=7019");
    await page.getByTestId("cartao-por-equipamento").click();
    await expect.poll(() => page.url()).toContain("vis=equipamento");
    await expect(page.getByTestId("analise")).toHaveCount(0);
    const inv = (await inventario(page, 7019)).sub;
    const reais = inv.rows.filter((r) => !ESPECIAL.has(String(r[0])));
    await expect(page.getByTestId("inv-contagem")).toContainText(`${reais.length} subestações`);
    const cab = page.getByTestId("inv-tabela").locator("thead");
    for (const c of ["Alimentadores", "Unidades consumidoras ativas", "Transformadores de distribuição", "Transformadores de força", "Religadores", "Chaves", "Rede de média tensão (km)"]) await expect(cab).toContainText(c);
    // linhas de referência enviadas pelo usuário, conferidas contra o produto da mesma release
    for (const nome of ["SE CENTRO", "SE CACHOEIRA GRANDE"]) {
      const r = reais.find((x) => String(x[1]).startsWith(`${nome} (`))!;
      const linha = page.getByTestId("inv-tabela").locator("tbody tr").filter({ hasText: String(r[0]) });
      const tds = await linha.locator("td").allInnerTexts();
      expect(num(tds[1])).toBe(r[inv.cols.indexOf("alimentadores")]);
      expect(num(tds[2])).toBe(r[inv.cols.indexOf("consumidores")]);
      expect(num(tds[3])).toBe(r[inv.cols.indexOf("trafo_dist")]);
    }
    // totalizadores: cada coluna na sua unidade, só objetos com vínculo; sem vínculo à parte
    expect(num(await page.getByTestId("inv-total-consumidores").innerText())).toBe(soma(inv, "consumidores"));
    expect(num(await page.getByTestId("inv-total-chaves").innerText())).toBe(soma(inv, "chaves"));
    expect(num(await page.getByTestId("inv-semvinculo-consumidores").innerText())).toBe(soma(inv, "consumidores", true));
    await expect(page.getByTestId("inv-cobertura-consumidores")).toContainText("%");
    // detalhe ao selecionar
    await page.getByTestId("inv-tabela").locator("tbody tr").first().click();
    await expect(page.getByTestId("inv-detalhe")).toContainText("Alimentadores");
  });

  test("Alimentadores: Todos → Tensão nominal / Por ativo; Por equipamento → inventário por CTMT", async ({ page }) => {
    await page.goto("/explorar/?ativo=alimentadores&escopo=dists&dists=7019");
    await expect(page.getByTestId("cartoes").getByRole("button")).toHaveCount(2);
    await expect(page.getByTestId("analisar-por")).toContainText("Tensão nominal");
    await page.goto("/explorar/?ativo=alimentadores&escopo=dists&dists=7019&por=__ativo");
    const inv = (await inventario(page, 7019)).ctmt;
    expect(num(await page.getByTestId("por-ativo-trafo_dist").locator("td").nth(1).innerText())).toBe(soma(inv, "trafo_dist"));
    await page.getByTestId("cartao-por-equipamento").click();
    await expect(page.getByTestId("inv-tabela").locator("thead")).toContainText("Subestação");
    await expect(page.getByTestId("inv-contagem")).toContainText(`${inv.rows.filter((r) => !ESPECIAL.has(String(r[0]))).length} alimentadores`);
    expect(num(await page.getByTestId("inv-total-trafo_dist").innerText())).toBe(soma(inv, "trafo_dist"));
  });

  test("Circuitos AT mantêm o formato anterior: cartões por tensão e inventário por CTAT com totalizadores", async ({ page }) => {
    // NUC-38: Circuitos AT também têm os dois cartões; o inventário CTAT fica em "Por equipamento"
    await page.goto("/explorar/?ativo=circuitos_at&escopo=dists&dists=7019");
    await page.getByTestId("cartao-por-equipamento").click();
    const inv = (await inventario(page, 7019)).ctat;
    const cab = page.getByTestId("inv-tabela").locator("thead");
    await expect(cab).toContainText("Rede de alta tensão (km)");
    await expect(cab).not.toContainText("Rede de média tensão");
    expect(num(await page.getByTestId("inv-total-rede_at_km").innerText())).toBeCloseTo(soma(inv, "rede_at_km"), -1);
  });

  test("Conjuntos: tabela multicoluna preservada; ativo opcional com participação homogênea; totalizadores", async ({ page }) => {
    // NUC-38: Conjuntos também têm os dois cartões; a tabela multicoluna fica em "Por equipamento"
    await page.goto("/explorar/?ativo=conjuntos&escopo=dists&dists=7019&vis=equipamento");
    await page.getByTestId("cartao-por-equipamento").click();
    await expect(page.getByTestId("inv-tabela")).toBeVisible();
    const inv = (await inventario(page, 7019)).conj;
    expect(num(await page.getByTestId("inv-total-trafo_dist").innerText())).toBe(soma(inv, "trafo_dist"));
    await page.getByTestId("inv-ativo").click();
    await page.getByRole("option", { name: /Transformadores de distribuição/ }).first().click();
    await expect(page.getByTestId("inv-part-cab")).toContainText("transformadores de distribuição");
    const primeira = await page.getByTestId("inv-tabela").locator("tbody tr").first().locator("td").allInnerTexts();
    const total = soma(inv, "trafo_dist") + soma(inv, "trafo_dist", true);
    const maior = Math.max(...inv.rows.filter((r) => !ESPECIAL.has(String(r[0]))).map((r) => (r[inv.cols.indexOf("trafo_dist")] as number) ?? 0));
    expect(Math.abs(num(primeira[1]) - (maior / total) * 100)).toBeLessThan(0.11);
  });

  test("Codex R4 #2/#3: Conjuntos — colunas não aditivas sem total; participação não muda com a busca", async ({ page }) => {
    await page.goto("/explorar/?ativo=conjuntos&escopo=dists&dists=7019&vis=equipamento");
    await expect(page.getByTestId("inv-total-alimentadores")).toContainText("N/D");
    await expect(page.getByTestId("inv-total-subestacoes")).toContainText("N/D");
    await page.goto("/explorar/?ativo=conjuntos&escopo=dists&dists=7019&vis=equipamento&inv_ativo=trafo_dist");
    const inv = (await inventario(page, 7019)).conj;
    const r = inv.rows.find((x) => String(x[1]).includes("BAIXO SOLIMOES"))!;
    const esperado = ((r[inv.cols.indexOf("trafo_dist")] as number) / (soma(inv, "trafo_dist") + soma(inv, "trafo_dist", true))) * 100;
    await page.getByTestId("inv-busca").fill("BAIXO SOLIMOES");
    const td = await page.getByTestId("inv-tabela").locator("tbody tr").first().locator("td").allInnerTexts();
    expect(Math.abs(num(td[1]) - esperado)).toBeLessThan(0.11);
    expect(num(td[1])).toBeLessThan(100);
  });

  test("@mobile Subestações por equipamento cabe na tela (rolagem só na tabela)", async ({ page }) => {
    await page.goto("/explorar/?ativo=subestacoes&escopo=dists&dists=7019&vis=equipamento");
    await expect(page.getByTestId("inv-tabela")).toBeVisible();
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra).toBeLessThanOrEqual(1);
  });
});

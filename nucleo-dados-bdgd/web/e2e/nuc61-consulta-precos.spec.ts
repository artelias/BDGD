import { expect, test } from "@playwright/test";

test.describe("NUC-61 — consulta rápida de preços de distribuição", () => {
  test("consulta preços documentais, filtra por equipamento e abre a fonte original", async ({ page }) => {
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel = page.getByTestId("consulta-precos-distribuicao");
    await expect(painel).toBeVisible({ timeout: 60_000 });
    await expect(painel.getByTestId("consulta-precos-cobertura")).toContainText("40 referências");
    await painel.getByRole("combobox", { name: "Tipo de ativo para consulta de preços" }).selectOption("trafo_dist");
    await painel.getByRole("searchbox", { name: "Buscar preço por especificação" }).fill("75 kVA");
    await expect(painel.getByTestId("consulta-precos-lista")).toContainText("75 kVA");
    await expect(painel.getByTestId("consulta-precos-lista")).toContainText("R$");
    const link = painel.getByRole("link", { name: /Consultar documento de origem/ }).first();
    await expect(link).toHaveAttribute("href", /^https:\/\//);
    await expect(painel).toContainText("fornecimento");
    await expect(painel).toContainText("cobertura patrimonial parcial");
  });

  test("sem correspondência explica N/D em vez de apresentar R$ 0", async ({ page }) => {
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel = page.getByTestId("consulta-precos-distribuicao");
    await expect(painel.getByTestId("consulta-precos-cobertura")).toBeVisible();
    await painel.getByRole("searchbox", { name: "Buscar preço por especificação" }).fill("preco inexistente somente teste 999999");
    await expect(painel).toContainText("Nenhuma referência documentada");
    await expect(painel).not.toContainText("R$ 0,00");
  });

  test("@mobile navegação, filtro e fonte acessíveis sem rolagem horizontal da página", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel = page.getByTestId("consulta-precos-distribuicao");
    await expect(painel.getByTestId("consulta-precos-cobertura")).toBeVisible();
    await painel.getByRole("combobox", { name: "Região para consulta de preços" }).selectOption("João Pessoa/PB");
    await expect(painel.getByTestId("consulta-precos-lista")).toContainText("João Pessoa/PB");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
  test("SEOP/PA: orçamento separado de preço contratado, com custo e documento original", async ({ page }) => {
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel = page.getByTestId("consulta-precos-distribuicao");
    await expect(painel.getByTestId("consulta-precos-cobertura")).toBeVisible();
    await painel.getByRole("combobox", { name: "Natureza da fonte de preço" }).selectOption("orcamento");
    await expect(painel).toContainText("18 referências correspondentes");
    await painel.getByRole("combobox", { name: "Tipo de ativo para consulta de preços" }).selectOption("conjuntos_aereos");
    await expect(painel).toContainText("5 referências correspondentes");
    await painel.getByRole("searchbox", { name: "Buscar preço por especificação" }).fill("75 kVA");
    await expect(painel).toContainText("1 referência correspondente");
    await expect(painel).toContainText("52.356,24");
    await expect(painel).toContainText("não contratado");
    await expect(painel).toContainText("poste, acessórios e cabine");
    const fonte = painel.getByRole("link", { name: /Consultar documento de origem/ });
    await expect(fonte).toHaveAttribute("href", /planilha_padrao_seop_outubro_2024.pdf#page=23/);
    await painel.getByRole("combobox", { name: "Natureza da fonte de preço" }).selectOption("compras");
    await expect(painel).toContainText("Nenhuma referência documentada");
  });

});

import { expect, test } from "@playwright/test";

test("NUC-31: conclusões legíveis com evidência estatística sob demanda", async ({ page }) => {
  await page.goto("/confiabilidade/?aba=fatores");
  const lista = page.getByTestId("conf-hipoteses");
  await expect(lista.getByTestId("conf-hipotese")).toHaveCount(9);
  const h2 = lista.locator('[data-id="H2"]');
  await expect(h2.getByText(/Conjuntos com alimentadores mais extensos tenderam/)).toBeVisible();
  await expect(h2.getByText("Evidência compatível")).toBeVisible();
  const detalhe = h2.getByTestId("conf-hipotese-detalhes");
  await expect(detalhe).not.toHaveAttribute("open", "");
  await detalhe.locator("summary").click();
  await expect(detalhe).toHaveAttribute("open", "");
  await expect(detalhe.getByText("Correlação parcial ajustada")).toBeVisible();
  await expect(detalhe).toContainText("Valor-p da correlação bruta");
  await expect(detalhe).toContainText("limite de precisão");
  await expect(detalhe).toContainText("não disponível");
  // o p bruto do Spearman supõe independência; a amostra tem conjuntos da mesma DIST e anos repetidos (revisão local, 02/12/2026)
  await expect(detalhe.getByTestId("conf-hipotese-p-ressalva")).toContainText("independentes");
  await expect(detalhe).toContainText("nenhum valor-p foi calculado para o critério composto");
  await detalhe.locator("summary").press("Enter");
  await expect(detalhe).not.toHaveAttribute("open", "");

  const h7 = lista.locator('[data-id="H7"]');
  await expect(h7.getByText("Resultado inconclusivo")).toBeVisible();
  await h7.locator("summary").click();
  await expect(h7).toContainText("não calculado para H7");
});

test("NUC-31: alternância DEC/FEC não modifica hipóteses nem introduz rolagem lateral", async ({ page }) => {
  await page.goto("/confiabilidade/?aba=fatores");
  await expect(page.getByTestId("conf-hipoteses").getByTestId("conf-hipotese")).toHaveCount(9);
  await page.getByRole("toolbar", { name: "Indicador do estudo" }).getByRole("radio", { name: "FEC" }).click();
  await expect(page.getByRole("heading", { name: /Associações com o FEC anual/ })).toBeVisible();
  await expect(page.getByTestId("conf-hipoteses").getByTestId("conf-hipotese")).toHaveCount(9);
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(extra).toBeLessThanOrEqual(1);
});

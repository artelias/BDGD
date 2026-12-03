import { expect, test } from "@playwright/test";

test.describe("NUC-57 — BRR divulgada no Panorama Patrimonial", () => {
  test("tabela auditável de BRR líquida por 9 distribuidoras com revisão e fonte", async ({ page }) => {
    await page.goto("/inteligencia-patrimonial/?aba=panorama");
    const sec = page.getByTestId("brr-regulatoria");
    await expect(sec).toBeVisible({ timeout: 60_000 });
    await expect(sec.getByRole("heading", { name: /Base de Remuneração Regulatória/ })).toBeVisible();
    await expect(sec.locator("tbody tr")).toHaveCount(9);
    await expect(sec).toContainText("03/12/2026");
    await expect(sec.getByRole("link", { name: /Baixar BRR divulgada por distribuidora/ })).toHaveAttribute("href", /brr-divulgada\.csv$/);
    const epb = sec.locator("tbody tr").filter({ hasText: "EPB · DIST 6600" });
    await expect(epb).toContainText("R$ 3.018,9 mi");
    await expect(epb).toContainText("28/08/2025");
    await expect(sec).toContainText("R$ 5.023,691 milhões");
    await expect(sec).toContainText("não somamos");
    const link = epb.getByRole("link", { name: "RI Energisa" });
    await expect(link).toHaveAttribute("href", "https://ri.energisa.com.br/a-energisa/areas-de-atuacao-2/");
    await expect(sec.getByRole("link", { name: "Comunicado original da revisão" })).toHaveAttribute("href", /mziq.com/);
  });

  test("@mobile BRR preserva fonte e não estoura a largura do documento", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/inteligencia-patrimonial/?aba=panorama");
    const sec = page.getByTestId("brr-regulatoria");
    await expect(sec.locator("tbody tr")).toHaveCount(9);
    await expect(sec).toContainText("BRR líquida");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

import { expect, test } from "@playwright/test";

// Só contra uma build de PUBLICAÇÃO AUTORIZADA (VERCEL_ENV=production + MOTOR_V2_PUBLICACAO=experimental-termo-08), feita
// localmente para a inspeção; rode com PW_PUBLICACAO=1. Confere que, se o termo 08 for aceito, o produto aparece como
// experimental (nunca como homologação nem como homologado) e que a etiqueta da navegação cabe inteira.
test.skip(process.env.PW_PUBLICACAO !== "1", "só para a build de publicação autorizada (PW_PUBLICACAO=1)");

test("publicação autorizada: rótulos experimentais, navegação sem corte e o mesmo perfil público", async ({ page }) => {
  await page.goto("/laboratorio-motor-v2/");
  const s = page.getByTestId("motor-v2").filter({ visible: true });
  await expect(s).toBeVisible();
  await expect(page).toHaveTitle(/Laboratório Motor V2 \| Experimental/);
  await expect(s.locator(".eyebrow").first()).toHaveText("Motor V2 · laboratório experimental · não homologado");
  await expect(page.locator(".eyebrow").filter({ visible: true }).first()).toHaveText("Laboratório experimental · não homologado");
  await expect(s.getByTestId("motor-v2-aviso")).toContainText("Não representam previsões cientificamente homologadas");
  await expect(s.getByTestId("motor-v2-escopo")).toHaveAttribute("data-perfil", "publicacao-experimental-termo-08/1");
  const lateral = page.locator('aside[aria-label="Navegação principal"]');
  if (await lateral.isVisible()) {
    const item = lateral.getByRole("link", { name: "Motor V2", exact: true });
    await expect(item).toContainText("Experimental");
    await expect(item).not.toContainText("Homologação");
    const cortados = await lateral.locator("a").evaluateAll((as) => as.filter((a) => {
      const r = a.getBoundingClientRect();
      return a.scrollWidth > a.clientWidth + 1 || [...a.querySelectorAll("span")].some((sp) => { const q = sp.getBoundingClientRect(); return q.width > 0 && q.right > r.right + 0.5; });
    }).map((a) => a.textContent));
    expect(cortados).toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.goto("/previsoes/");
  await expect(page.getByTestId("motor-v2-chamada").filter({ visible: true })).toContainText("Laboratório Motor V2");
  // publicação autorizada: Previsões abre com o Motor V2 rotulado "experimental · não homologado", nunca "homologação"
  const v2 = page.getByTestId("motor-v2").filter({ visible: true });
  // a sobrelinha é EXATAMENTE a da publicação experimental (revisão Codex R3: comparar o rótulo, não proibir a palavra na seção,
  // que tem ressalvas legítimas sobre a ausência de homologação)
  await expect(v2.locator(".eyebrow").first()).toHaveText("Motor V2 · laboratório experimental · não homologado");
});

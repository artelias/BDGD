import { expect, test } from "@playwright/test";

// Roda só com PW_PRODUCAO=1 contra a build de PRODUÇÃO (playwright.config.ts). Confere, depois da hidratação do React,
// que o Motor V2 não aparece: nem dados, nem números, nem navegação, nem o aviso de homologação.
const vis = (page: import("@playwright/test").Page, id: string) => page.getByTestId(id).filter({ visible: true });

test("produção: laboratório, Previsões e Metodologia só mostram o portão; dados do Motor V2 inexistentes", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  for (const u of ["/data/motor-v2/indice.json", "/data/motor-v2/distribuidoras/6600.json"])
    expect((await page.request.get(u)).status(), u).toBe(404);

  await page.goto("/laboratorio-motor-v2/");
  await page.waitForLoadState("networkidle");
  await expect(vis(page, "motor-v2-portao")).toBeVisible();
  for (const id of ["motor-v2", "motor-v2-aviso", "motor-v2-tabela", "motor-v2-cobertura", "motor-v2-chamada"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.locator('aside[aria-label="Navegação principal"]').getByRole("link", { name: /Laboratório|Motor V2/ })).toHaveCount(0);

  await page.goto("/previsoes/");
  await page.waitForLoadState("networkidle");
  await expect(vis(page, "motor-v2-portao")).toBeVisible();
  await expect(page.getByTestId("motor-v2-chamada")).toHaveCount(0);
  await expect(page.getByTestId("motor-v2-link-laboratorio")).toHaveCount(0);

  await page.goto("/metodologia/#motor-v2");
  await page.waitForLoadState("networkidle");
  await expect(vis(page, "metodologia-motor-v2-portao")).toBeVisible();
  await expect(page.getByTestId("metodologia-motor-v2-auditoria")).toHaveCount(0);
  expect(erros).toEqual([]);
});

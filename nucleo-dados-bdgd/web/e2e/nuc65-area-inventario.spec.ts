import { expect, test, type APIRequestContext } from "@playwright/test";

/** NUC-65 — áreas calculadas offline: a tela deve exibir as frações originais em m²/km²,
 * sem "valor inválido" nem perdas no inventário de uma distribuidora. */
const DIST = 26;
type Attr = { rows: Array<[number, string, number | null, string | null, ...unknown[]]> };
async function origem(request: APIRequestContext, tipo: "sub" | "conj"): Promise<[string, number]> {
  const resp = await request.get(`/data/2025-12-31/inventario/atributos/${tipo}.json`);
  expect(resp.ok()).toBe(true);
  const arq = (await resp.json()) as Attr;
  const row = arq.rows.find((r) => r[0] === DIST && typeof r[2] === "number" && !Number.isInteger(r[2]));
  expect(row).toBeTruthy();
  return [row![1], row![2]!];
}
async function confere(page: import("@playwright/test").Page, chave: string, coluna: string, esperado: string) {
  await expect(page.getByTestId("inv-tabela")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("inv-busca").fill(chave);
  const tabela = page.getByTestId("inv-tabela");
  const linha = tabela.locator("tbody tr").filter({ hasText: chave }).first();
  await expect(linha).toBeVisible();
  const th = tabela.locator("thead th").filter({ hasText: coluna }).first();
  const i = await th.evaluate((el) => [...el.parentElement!.children].indexOf(el));
  await expect(linha.locator("td").nth(i)).toHaveText(esperado);
  await expect(linha).not.toContainText("valor inválido");
}

test.describe("NUC-65 — unidades de área no inventário", () => {
  test.setTimeout(120_000);

  test("SUB: valor em m² é decimal e igual ao arquivo publicado", async ({ page, request }) => {
    const [chave, area] = await origem(request, "sub");
    await page.goto(`/explorar/?ativo=subestacoes&escopo=dists&dists=${DIST}&vis=equipamento`);
    await confere(page, chave, "Área da instalação", new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(area));
  });

  test("CONJ: valor em km² preserva as casas publicadas", async ({ page, request }) => {
    const [chave, area] = await origem(request, "conj");
    await page.goto(`/explorar/?ativo=conjuntos&escopo=dists&dists=${DIST}&vis=equipamento`);
    await confere(page, chave, "Área do conjunto", new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 }).format(area));
  });
});

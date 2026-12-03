import { expect, test } from "@playwright/test";

/* NUC-50 — extensão da rede por bitola do condutor de fase (SEGCON.BIT_FAS_1 via TIP_CND, domínio TCABOBIT). A grandeza é a extensão
 * da REDE (cada trecho uma vez), não o comprimento acumulado de condutores: o total por bitola é o mesmo total de Redes. Valores
 * conferidos contra o cubo publicado (soma independente), nunca contra números fixos. */

const num = (t: string) => Number(t.split(" (")[0].replace(/[^\d,-]/g, "").replace(/\./g, "").replace(",", "."));

test.describe("NUC-50 — Redes por bitola", () => {
  test.setTimeout(180_000);

  test("Brasil → Redes → Analisar por Bitola: maior bitola = soma do cubo publicado; total de Redes inalterado", async ({ page, request }) => {
    const r = await (await request.get("/data/2025-12-31/conceitos/redes.json")).json();
    const c = r.cubos.bitola, ib = 1 + c.dims.indexOf("bitola"), im = 1 + c.dims.length + r.medidas.indexOf("extensao_km");
    const soma = new Map<string, number>();
    for (const row of c.rows) { const code = r.valores.bitola[row[ib]] as string; soma.set(code, (soma.get(code) ?? 0) + (row[im] ?? 0)); }
    const [maiorCod, maiorKm] = [...soma.entries()].sort((a, b) => b[1] - a[1])[0];
    const totalBitola = [...soma.values()].reduce((a, b) => a + b, 0);
    const p = r.cubos.principal, ip = 1 + p.dims.length + r.medidas.indexOf("extensao_km");
    const totalPrincipal = p.rows.reduce((a: number, row: Array<number | null>) => a + (row[ip] ?? 0), 0);
    expect(Math.abs(totalBitola - totalPrincipal)).toBeLessThan(1e-6 * totalPrincipal);   // mesma extensão de rede, sem multiplicar fases

    await page.goto("/explorar/?ativo=redes&por=bitola");
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas.first()).toBeVisible({ timeout: 60_000 });
    await expect(linhas.first().locator("td").first()).toContainText(r.rotulos.bitola[maiorCod]);
    expect(Math.abs(num(await linhas.first().locator("td").nth(1).innerText()) - maiorKm)).toBeLessThan(1);
    await expect(page.getByTestId("valor-recorte")).toBeVisible();
  });

  test("Bitola aparece entre as características de Redes e respeita o cubo (filtros sem cubo comum ficam indisponíveis)", async ({ page }) => {
    await page.goto("/explorar/?ativo=redes");
    await expect(page.getByTestId("filtro-bitola")).toBeVisible({ timeout: 60_000 });
    await page.goto("/explorar/?ativo=redes&f=bitola:33");
    await expect(page.getByTestId("valor-recorte")).not.toHaveText("N/D");
    await expect(page.getByTestId("chips-recorte")).toContainText("Bitola");
  });
});

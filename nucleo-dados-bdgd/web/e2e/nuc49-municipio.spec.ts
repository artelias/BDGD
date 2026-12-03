import { expect, test, type APIRequestContext } from "@playwright/test";

/* NUC-49 — colunas de município (malha IBGE 2025) no inventário. Os valores esperados vêm dos produtos publicados por objeto
 * (consulta por DIST + código), nunca de números fixos: a tela tem de mostrar exatamente o município do produto. */

type Mun = { rows: Array<[number, string, string | null, number | null, ...unknown[]]>; nomes: Record<string, string> };
const DIST = 31;
const ler = async (request: APIRequestContext, arq: string) => (await (await request.get(`/data/2025-12-31/inventario/atributos/${arq}`)).json()) as Mun;
// um objeto da DIST com município e fração < 1 (cruza divisa), para conferir também o percentual exibido
const escolhe = (m: Mun) => m.rows.find((r) => r[0] === DIST && r[2] !== null && (r[3] ?? 1) < 0.99) ?? m.rows.find((r) => r[0] === DIST && r[2] !== null)!;

test.describe("NUC-49 — município espacial no inventário", () => {
  test.setTimeout(120_000);

  test("Subestações de uma DIST: município da instalação e município atendido em colunas separadas, iguais aos produtos", async ({ page, request }) => {
    const inst = await ler(request, "sub_municipio.json"), atend = await ler(request, "sub_municipio_atendido.json");
    const r = atend.rows.find((x) => x[0] === DIST && x[2] !== null)!;
    const i = inst.rows.find((x) => x[0] === DIST && x[1] === r[1])!;
    await page.goto(`/explorar/?ativo=subestacoes&escopo=dists&dists=${DIST}&vis=equipamento`);
    await expect(page.getByTestId("inv-tabela")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("inv-mun-cab")).toBeVisible();
    await expect(page.getByTestId("inv-mun-atendido-cab")).toBeVisible();
    await page.getByTestId("inv-busca").fill(String(r[1]));
    const linha = page.getByTestId("inv-tabela").locator("tbody tr").filter({ hasText: String(r[1]) }).first();
    await expect(linha).toBeVisible();
    const cab = await page.getByTestId("inv-tabela").locator("thead th").allInnerTexts();
    const col = (id: string) => page.getByTestId(id).evaluate((th) => [...th.parentElement!.children].indexOf(th));
    const [cI, cA] = [await col("inv-mun-cab"), await col("inv-mun-atendido-cab")];
    expect(cA).toBeGreaterThan(cI);
    expect(cab.length).toBeGreaterThan(cA);
    if (i?.[2]) await expect(linha.locator("td").nth(cI)).toContainText(inst.nomes[i[2]]);
    await expect(linha.locator("td").nth(cA)).toContainText(atend.nomes[r[2]!]);
  });

  test("Alimentadores de uma DIST: município predominante por km de rede (com % quando cruza divisa)", async ({ page, request }) => {
    const m = await ler(request, "ctmt_municipio.json");
    const r = escolhe(m);
    await page.goto(`/explorar/?ativo=alimentadores&escopo=dists&dists=${DIST}&vis=equipamento`);
    await expect(page.getByTestId("inv-tabela")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("inv-mun-cab")).toBeVisible();
    await expect(page.getByTestId("inv-mun-atendido-cab")).toHaveCount(0);   // "atendido" é só da subestação
    await page.getByTestId("inv-busca").fill(String(r[1]));
    const linha = page.getByTestId("inv-tabela").locator("tbody tr").filter({ hasText: String(r[1]) }).first();
    const c = await page.getByTestId("inv-mun-cab").evaluate((th) => [...th.parentElement!.children].indexOf(th));
    await expect(linha.locator("td").nth(c)).toContainText(m.nomes[r[2]!]);
    if ((r[3] ?? 1) < 0.9995) await expect(linha.locator("td").nth(c)).toContainText("%");
  });

  test("Inventário nacional de subestações traz as duas colunas de município", async ({ page }) => {
    await page.goto("/explorar/?ativo=subestacoes&vis=equipamento");
    await expect(page.getByTestId("inv-tabela")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("inv-mun-cab")).toBeVisible();
    await expect(page.getByTestId("inv-mun-atendido-cab")).toBeVisible();
  });
});

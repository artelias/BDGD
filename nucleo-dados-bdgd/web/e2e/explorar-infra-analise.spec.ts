import { expect, test, type Page } from "@playwright/test";

// NUC-33 — Analisar por Subestação/Alimentador/Conjunto e as mesmas dimensões nas Características, compartilhando o estado
// do recorte universal (u_* na URL). Esperados somados aqui direto do cubo territorial publicado (mesma release), linha a linha.
const num = (s: string) => Number(s.replace(/[^\d,-]/g, "").replace(",", "."));
type Terr = { valores: Record<string, string[]>; cubos: { territorial: { dims: string[]; rows: number[][] } }; medidas: string[] };
async function terr(page: Page, conceito: string, dist: number): Promise<Terr> {
  return (await page.request.get(`/data/2025-12-31/territorial/${conceito}/${dist}.json`)).json();
}
function somaPor(t: Terr, filtro: Record<string, string>, por: string) {
  const { dims, rows } = t.cubos.territorial;
  const iq = dims.length + t.medidas.indexOf("quantidade");
  const out = new Map<string, number>();
  for (const r of rows) {
    if (!Object.entries(filtro).every(([d, v]) => t.valores[d][r[dims.indexOf(d)]] === v)) continue;
    const k = t.valores[por][r[dims.indexOf(por)]];
    out.set(k, (out.get(k) ?? 0) + (r[iq] ?? 0));
  }
  return out;
}

test.describe("NUC-33 — Explorar por infraestrutura", () => {
  test("EPB → município (Características) → subestação (Características) → transformadores de distribuição → Analisar por Alimentador: tabela = cubo territorial", async ({ page }) => {
    const t = await terr(page, "transformadores", 6600);
    // município e subestação com mais transformadores de distribuição (escolha determinística a partir do próprio arquivo)
    const porMun = somaPor(t, { tipo: "565" }, "municipio");
    const mun = [...porMun].sort((a, b) => b[1] - a[1])[0][0];
    const porSub = somaPor(t, { tipo: "565", municipio: mun }, "sub");
    const sub = [...porSub].filter(([k]) => !/SEM_CODIGO|NA$|SEM_VINCULO/.test(k)).sort((a, b) => b[1] - a[1])[0][0];
    const esperado = somaPor(t, { tipo: "565", municipio: mun, sub }, "ctmt");
    const total = [...esperado.values()].reduce((a, b) => a + b, 0);
    await page.goto(`/explorar/?ativo=transformadores&escopo=dists&dists=6600&c=565&f=municipio:${mun}&u_sub=${sub}&por=ctmt`);
    await expect.poll(async () => num(await page.getByTestId("valor-recorte").innerText())).toBe(total);
    await expect(page.getByTestId("analisar-por")).toContainText("Alimentador");
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas).toHaveCount(esperado.size);
    const vals = (await linhas.locator("td:nth-child(2)").allInnerTexts()).map(num);
    expect(vals.reduce((a, b) => a + b, 0)).toBe(total);
    expect(vals.sort((a, b) => b - a)).toEqual([...esperado.values()].sort((a, b) => b - a));
    // Do Brasil não se aplica a categorias próprias de uma distribuidora (motivo explícito, nunca 100% artificial)
    await expect(linhas.first().locator('td[data-testid^="do-brasil-"]')).toContainText("N/D");
    // NUC-38: a subestação e o município escolhidos ficam na barra de recorte universal (um único estado: u_sub/u_mun na URL)
    await expect(page.getByTestId("explorar-universal-sub")).not.toContainText("Todos");
    await expect(page.getByTestId("explorar-universal-chips")).toContainText("Subestação:");
    await expect(page.getByTestId("explorar-universal-chips")).toContainText("Município:");
    // CSV com a mesma população
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("explorar-csv").click()]);
    const csv = Buffer.concat(await (await dl.createReadStream()).toArray()).toString("utf8").trim().split(/\r?\n/);
    const h = csv[0].split(",");
    const somaCsv = csv.slice(1).reduce((a, l) => a + Number(l.split(",")[h.indexOf("valor")]), 0);
    expect(somaCsv).toBe(total);
  });

  test("Analisar por Subestação sem recorte: disponível também no Brasil (NUC-38, sem limite de 12 distribuidoras)", async ({ page }) => {
    await page.goto("/explorar/?ativo=consumidores");
    await page.getByTestId("analisar-por").click();
    await expect(page.getByRole("option", { name: "Subestação", exact: true })).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("infra-indisponivel")).toHaveCount(0);
    const t = await terr(page, "consumidores", 6600);
    const esperado = somaPor(t, {}, "conj");
    // NUC-38: Conjunto abre no Top 10; a soma de todas as categorias usa a lista completa
    await page.goto("/explorar/?ativo=consumidores&escopo=dists&dists=6600&por=conj&rk=todos");
    await expect(page.getByTestId("analisar-por")).toContainText("Conjunto");
    if (await page.getByTestId("categorias-paginadas").count()) await page.getByTestId("categorias-paginadas").getByRole("button", { name: "Mostrar todos" }).click();
    await expect.poll(async () => (await page.getByTestId("tabela-categorias").locator("tbody tr td:nth-child(2)").allInnerTexts()).map(num).reduce((a, b) => a + b, 0))
      .toBe([...esperado.values()].reduce((a, b) => a + b, 0));
  });

  test("clicar numa linha de Subestação aplica o recorte universal (u_sub) — um único estado, e trocar de ativo o preserva", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores&escopo=dists&dists=6600&c=565&por=sub");
    await page.getByTestId("tabela-categorias").locator("tbody tr").first().click();
    await expect.poll(() => decodeURIComponent(page.url())).toMatch(/u_sub=6600:/);
    expect(page.url()).not.toMatch(/[?&]f=sub/);
    await page.getByTestId("menu-religadores").click();
    await expect.poll(() => decodeURIComponent(page.url())).toMatch(/u_sub=6600:/);
  });

  test("Codex R4 #1: característica fora do cubo territorial bloqueia o agrupamento por infraestrutura (nunca amplia a população)", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores&escopo=dists&dists=7019&c=565&f=classe_tensao:2");
    const antes = num(await page.getByTestId("valor-recorte").innerText());
    await page.getByTestId("analisar-por").click();
    await expect(page.getByRole("option", { name: "Subestação", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("infra-indisponivel")).toContainText("ficam fora do “Analisar por”");
    await expect(page.getByTestId("infra-indisponivel")).toContainText("Classe de tensão");
    // mesmo forçando pela URL, a fonte não troca e o filtro continua valendo
    await page.goto("/explorar/?ativo=transformadores&escopo=dists&dists=7019&c=565&f=classe_tensao:2&por=sub");
    await expect.poll(async () => num(await page.getByTestId("valor-recorte").innerText())).toBe(antes);
  });

  test("@mobile Analisar por Alimentador cabe na tela", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores&escopo=dists&dists=6600&c=565&por=ctmt");
    await expect(page.getByTestId("tabela-categorias")).toBeVisible();
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra).toBeLessThanOrEqual(1);
  });
});

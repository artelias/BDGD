import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

// NUC-27 — valores Brasil: onde o total nacional não existe (3 de 102 distribuidoras em operação no período sem BDGD 2025; outros 12 códigos históricos sem operação própria no período), a tela
// mostra N/D com o motivo real e, quando agregável, o SUBTOTAL rotulado; nunca chama o subtotal de Brasil.
const BASE = resolve(__dirname, "../public/data/2025-12-31");
const idx = JSON.parse(readFileSync(resolve(BASE, "index.json"), "utf8"));
const num = (s: string) => Number(s.replace(/[^\d,-]/g, "").replace(",", "."));
const somaOficial = (ativo: string, m: string) => (idx.ativosTotais[ativo][m] as Array<[number, number | null, string]>).filter((r) => r[1] !== null && r[2] !== "b").reduce((x, r) => x + (r[1] as number), 0);

test.describe("NUC-27 — valores Brasil", () => {
  test("Panorama: inventário de ativos traz subtotal rotulado (não mais N/D sem número) e o motivo nacional", async ({ page }) => {
    await page.goto("/");
    const l = page.getByTestId("panorama-inv-SSDMT");
    await expect(l).toContainText("subtotal*");
    await expect(l).toContainText("Subtotal de 99 distribuidoras com BDGD 2025; não é total completo");
    await expect(l.locator("[title]").filter({ hasText: "subtotal" })).toHaveAttribute("title", /Total Brasil indisponível: 3 de 102 distribuidoras em operação no período sem BDGD 2025/);
    await expect(page.getByRole("heading", { name: /Brasil · cobertura parcial/ })).toBeVisible();
  });

  test("Explorar Brasil: 'No recorte' calculado sobre as DISTs completas e participação na base nacional observada rotulada", async ({ page }) => {
    await page.goto("/explorar/?ativo=consumidores&por=nivel");
    await expect(page.getByTestId("parte-completas")).toContainText("98 distribuidoras com valor completo");
    const partes = await page.getByTestId("tabela-categorias").locator("tbody tr td:nth-child(3)").allInnerTexts();
    expect(partes.every((t) => /%/.test(t))).toBe(true);
    const soma = partes.reduce((x, t) => x + num(t), 0);
    expect(soma).toBeGreaterThan(99.5); expect(soma).toBeLessThan(100.5);
    await page.goto("/explorar/?ativo=religadores&f=area:NU");
    // NUC-37: participação calculada sobre a base nacional observada, com * e nota de cobertura (nunca "Brasil completo")
    const pb = num(await page.getByTestId("part-escopo").innerText());
    expect(pb).toBeGreaterThan(0); expect(pb).toBeLessThanOrEqual(100);
    await expect(page.getByTestId("part-subtotal")).toContainText("subtotal nacional observado");
    await expect(page.getByTestId("part-subtotal")).toContainText("Não representa a cobertura integral do Brasil");
    // com DIST N/D na medida (lacuna em transformadores), nem o subtotal tem denominador homogêneo: só o motivo
    await page.goto("/explorar/?ativo=transformadores&c=565");
    await expect(page.getByTestId("part-escopo")).toHaveText("N/D");
    await expect(page.getByTestId("part-subtotal")).toHaveCount(0);
  });

  test("Explorar grupo: participação na base Brasil observada com denominador explícito (NUC-37)", async ({ page }) => {
    await page.goto("/explorar/?ativo=religadores&escopo=grupo:energisa&f=area:NU");
    const p = num(await page.getByTestId("part-brasil").innerText());
    expect(p).toBeGreaterThan(0); expect(p).toBeLessThanOrEqual(100);
    await expect(page.getByTestId("part-brasil-base")).toContainText(/subtotal nacional observado \(\d+ distribuidoras com dado válido; 3 de 102/);
    await expect(page.getByTestId("part-subtotal")).toContainText("Não representa a cobertura integral do Brasil");
    await expect(page.getByText("Brasil completo")).toHaveCount(0);
  });

  test("Explorar EPB · Fases de conexão: coluna Do Brasil* = numerador ÷ denominador da mesma categoria (NUC-37)", async ({ page }) => {
    await page.goto("/explorar/?ativo=consumidores&escopo=dists&dists=6600&por=fases");
    const tabela = page.getByTestId("tabela-categorias");
    await expect(tabela.locator("thead")).toContainText("Do Brasil*");
    await expect(page.getByTestId("nota-brasil-observado")).toContainText("subtotal nacional observado");
    const cel = tabela.locator('td[data-testid^="do-brasil-"]');
    const n = await cel.count();
    expect(n).toBeGreaterThan(1);
    let comPct = 0;
    for (let i = 0; i < n; i++) {
      const t = (await cel.nth(i).innerText()).trim();
      if (!t.includes("%")) { expect(t.startsWith("N/D")).toBeTruthy(); continue; }
      comPct++;
      const tit = (await cel.nth(i).getAttribute("title")) ?? "";
      const [a, b] = tit.split(" (")[0].split(" ÷ ").map((x) => num(x));
      expect(b).toBeGreaterThan(0);
      expect(Math.abs((a / b) * 100 - num(t))).toBeLessThan(0.11);
    }
    expect(comPct).toBeGreaterThan(0);
    // o cartão usa a mesma base observada, com o denominador declarado
    await expect(page.getByTestId("part-brasil")).toContainText("%");
    await expect(page.getByTestId("part-brasil-base")).toContainText("subtotal nacional observado");
  });

  test("Explorar: o menu não mostra total de população diferente da do painel", async ({ page }) => {
    await page.goto("/explorar/?ativo=consumidores");
    await expect(page.getByTestId("menu-consumidores")).not.toContainText(/\d/);
    await expect(page.getByTestId("menu-chaves")).toContainText(/\d/);
  });

  test("Evolução Brasil: N/D do total nacional preservado; cartões mostram subtotal 2025 e painel balanceado rotulados", async ({ page }) => {
    await page.goto("/evolucao/?ativo=rede_mt");
    await expect(page.getByTestId("evo-var")).toHaveText("N/D");
    await expect(page.getByTestId("evo-subtotal-2025")).toContainText("não é o total nacional");
    // subtotal observado é a informação principal (valor real), Brasil completo fica secundário e N/D com motivo
    await expect(page.getByTestId("evo-cards").locator("div").first()).toContainText("Brasil — subtotal observado");
    await expect(page.getByTestId("evo-subtotal-2025")).toContainText(/\d+ de 102 distribuidoras/);
    await expect(page.getByTestId("evo-brasil-completo")).toContainText("Brasil completo: N/D");
    await expect(page.getByTestId("evo-tabela")).toContainText("Brasil (cobertura completa)");
    await expect(page.getByTestId("evo-var-painel")).toContainText("Painel balanceado");
    await expect(page.getByTestId("evo-var-painel")).toContainText("não é o Brasil");
    const cells = await page.getByTestId("evo-tabela").locator("tbody td").allInnerTexts();
    expect(cells.some((c) => c.trim() === "0")).toBeFalsy();
  });

  test("Comparador: Brasil com motivo real; Subtotal nacional = soma das 99 DISTs", async ({ page }) => {
    await page.goto("/comparar/?aba=radar&ref=brasil&ativo=redes");
    const pct = page.locator('[data-testid^="radar-pct-"]').first();
    await expect(pct.locator("span")).toHaveAttribute("title", /3 de 102 distribuidoras em operação no período sem BDGD 2025/);
    await page.getByRole("radio", { name: "Subtotal nacional" }).click();
    await expect.poll(() => decodeURIComponent(page.url())).toContain("ref=subtotal_nacional");
    await expect(page.getByTestId("radar-tabela")).toContainText(/\d/);
    await expect(page.locator('[data-testid^="radar-pct-"] b').first()).toBeVisible();
  });

  test("Matriz: com todas as DISTs, a linha total se declara subtotal nacional e soma o pacote", async ({ page }) => {
    await page.goto("/matriz/?ativos=rede_mt");
    await expect(page.getByTestId("matriz-total-rotulo")).toHaveText("Subtotal nacional disponível");
    expect(num(await page.getByTestId("total-rede_mt").innerText())).toBe(Math.round(somaOficial("rede_mt", "extensao_km")));
    await page.goto("/matriz/?ativos=rede_mt&dists=26");
    await expect(page.getByTestId("matriz-total-rotulo")).toHaveText("Total do recorte");
  });
});

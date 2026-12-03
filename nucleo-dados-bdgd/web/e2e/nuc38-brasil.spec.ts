import { expect, test, type Page } from "@playwright/test";

/* NUC-38 — filtros, Analisar por e inventário em Brasil, Grupo e Distribuidora, sem limite de distribuidoras.
 * Valores conferidos contra os arquivos publicados (agregação independente no teste), nunca contra números fixos. */

const num = (t: string) => Number(t.split(" (")[0].replace(/[^\d,-]/g, "").replace(",", "."));
const TEC = new Set(["SEM_CODIGO", "NA", "SEM_VINCULO", "AMBIGUO"]);

async function escolher(page: Page, picker: string, busca: string, opcao: RegExp | string) {
  await page.getByTestId(`explorar-universal-${picker}`).click();
  const pop = page.getByRole("dialog").last();
  await pop.getByRole("textbox").fill(busca);
  await pop.getByRole("button", { name: opcao }).first().click();
  await page.keyboard.press("Escape");
}
const params = (page: Page) => new URL(page.url()).searchParams;

test.describe("NUC-38 — recorte universal no Brasil", () => {
  test.setTimeout(180_000);

  test("Brasil: Subestação → Município → Alimentador → Conjunto mantém todos os filtros (sem limite de 12 distribuidoras)", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores");
    for (const n of ["sub", "ctmt", "conj"]) await expect(page.getByTestId(`explorar-universal-${n}`)).toBeEnabled();
    await escolher(page, "sub", "5003464", /SE CENTRO/);
    await expect.poll(() => params(page).get("u_sub")).toBe("7019:5003464");
    await escolher(page, "mun", "1302603", /Manaus/);
    await expect.poll(() => params(page).get("u_mun")).toBe("1302603");
    expect(params(page).get("u_sub")).toBe("7019:5003464");   // escolher o município não limpa a subestação
    await page.getByTestId("explorar-universal-ctmt").click();
    const ctmt = page.getByRole("dialog").last();
    // opções coerentes: só alimentadores vistos junto da subestação e do município escolhidos, todos da Amazonas Energia
    await expect(ctmt.getByRole("button").filter({ hasText: /\S/ }).nth(2)).toBeVisible();
    await ctmt.locator("button[aria-pressed]").first().click();
    await page.keyboard.press("Escape");
    await expect.poll(() => params(page).get("u_ctmt") ?? "").toMatch(/^7019:/);
    await page.getByTestId("explorar-universal-conj").click();
    await page.getByRole("dialog").last().locator("button[aria-pressed]").first().click();
    await page.keyboard.press("Escape");
    await expect.poll(() => params(page).get("u_conj") ?? "").toMatch(/^7019:/);
    for (const k of ["u_sub", "u_mun", "u_ctmt"]) expect(params(page).get(k)).toBeTruthy();
    await expect(page.getByTestId("explorar-universal-chips")).toContainText("Município");
    await expect(page.getByTestId("valor-recorte")).toBeVisible();
  });

  test("Brasil: Município → Subestação (ordem inversa) também preserva os dois", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores");
    await escolher(page, "mun", "1302603", /Manaus/);
    await expect.poll(() => params(page).get("u_mun")).toBe("1302603");
    await escolher(page, "sub", "5003464", /SE CENTRO/);
    await expect.poll(() => params(page).get("u_sub")).toBe("7019:5003464");
    expect(params(page).get("u_mun")).toBe("1302603");
    await expect(page.getByTestId("valor-recorte")).not.toHaveText("N/D");
  });

  async function primeiraOpcao(page: Page, picker: string) {
    await page.getByTestId(`explorar-universal-${picker}`).click();
    const dlg = page.getByRole("dialog").last();
    await dlg.locator("button[aria-pressed]").first().waitFor();
    const txt = await dlg.locator("button[aria-pressed]").first().innerText();
    await dlg.locator("button[aria-pressed]").first().click();
    await page.keyboard.press("Escape");
    return txt;
  }
  const ok = async (page: Page, ks: string[]) => { for (const k of ks) await expect.poll(() => params(page).get(k) ?? "", { message: k }).not.toBe(""); };

  test("ordem 1 — Município → Subestação → Alimentador → Conjunto: os quatro permanecem", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores");
    await escolher(page, "mun", "1302603", /Manaus/);
    await ok(page, ["u_mun"]);
    await escolher(page, "sub", "5003464", /SE CENTRO/);
    await ok(page, ["u_mun", "u_sub"]);
    await primeiraOpcao(page, "ctmt");
    await ok(page, ["u_mun", "u_sub", "u_ctmt"]);
    await primeiraOpcao(page, "conj");
    await ok(page, ["u_mun", "u_sub", "u_ctmt", "u_conj"]);
    expect(params(page).get("u_mun")).toBe("1302603");
    expect(params(page).get("u_sub")).toBe("7019:5003464");
    await expect(page.getByTestId("valor-recorte")).toBeVisible();
  });

  test("ordem 2 — Subestação → Alimentador → Conjunto → Município: os quatro permanecem", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores");
    await escolher(page, "sub", "5003464", /SE CENTRO/);
    await primeiraOpcao(page, "ctmt");
    await primeiraOpcao(page, "conj");
    await ok(page, ["u_sub", "u_ctmt", "u_conj"]);
    const antes = ["u_sub", "u_ctmt", "u_conj"].map((k) => params(page).get(k));
    await escolher(page, "mun", "1302603", /Manaus/);
    await ok(page, ["u_mun"]);
    expect(["u_sub", "u_ctmt", "u_conj"].map((k) => params(page).get(k))).toEqual(antes);   // município não limpa os anteriores
    await expect(page.getByTestId("explorar-universal-chips")).toContainText("Conjunto");
  });

  test("link antigo com município como característica (f=municipio) passa à barra, sem estado duplicado", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores&escopo=dists&dists=7019&f=municipio:1302603");
    await expect.poll(() => params(page).get("u_mun")).toBe("1302603");
    expect(params(page).get("f")).toBeNull();
  });
});

test.describe("NUC-38 — Analisar por infraestrutura e município, com Top 10", () => {
  test.setTimeout(240_000);

  test("Brasil → Transformadores → Analisar por Subestação → Top 10 maiores e menores sobre o escopo inteiro", async ({ page, request }) => {
    const ix = await (await request.get("/data/2025-12-31/territorial/indice.json")).json();
    // mesma regra do motor de cubos: qualquer linha nula torna a subestação N/D (fora do ranking, nunca zero)
    const soma = new Map<string, number | null>();
    for (const d of ix.conceitos.transformadores.dists as number[]) {
      const x = await (await request.get(`/data/2025-12-31/territorial/transformadores/${d}.json?v=${ix.versao}`)).json();
      const c = x.cubos.territorial, is = c.dims.indexOf("sub"), iq = c.dims.length + x.medidas.indexOf("quantidade");
      // lacuna oficial publicada (cobertura_incompleta) na medida: a DIST inteira fica N/D para o ativo como um todo
      const lacuna = (x.cobertura_incompleta ?? []).some((l: { metrica: string }) => l.metrica === "quantidade");
      for (const r of c.rows) {
        const code = x.valores.sub[r[is]] as string; if (TEC.has(code.split(":")[1]) || r[iq] === -1) continue;
        const cur = soma.get(code);
        soma.set(code, lacuna || r[iq] === null || cur === null ? null : (cur ?? 0) + r[iq]);
      }
    }
    const ord = [...soma.entries()].filter((x): x is [string, number] => x[1] !== null).sort((a, b) => b[1] - a[1]);
    await page.goto("/explorar/?ativo=transformadores&por=sub");
    await expect(page.getByTestId("progresso-territorial").or(page.getByTestId("tabela-categorias"))).toBeVisible();
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas).toHaveCount(10, { timeout: 120_000 });
    await expect(page.getByTestId("ranking-nota")).toContainText(`de ${ord.length.toLocaleString("pt-BR")} subestações`);
    expect(num(await linhas.first().locator("td").nth(1).innerText())).toBe(ord[0][1]);
    expect(num(await linhas.nth(9).locator("td").nth(1).innerText())).toBe(ord[9][1]);
    await page.getByTestId("ranking").getByRole("radio", { name: "Top 10 menores" }).click();
    await expect.poll(() => params(page).get("rk")).toBe("menores");
    const asc = [...ord].reverse();
    await expect(linhas).toHaveCount(10);
    expect(num(await linhas.first().locator("td").nth(1).innerText())).toBe(asc[0][1]);
    await page.getByTestId("ranking").getByRole("radio", { name: "Todos" }).click();
    await expect(linhas).toHaveCount(100);
    await expect(page.getByTestId("categorias-paginadas")).toBeVisible();
  });

  test("Grupo → Transformadores → Analisar por Alimentador: só alimentadores das empresas do grupo, com a distribuidora no nome", async ({ page, request }) => {
    const raw = await (await request.get("/data/2025-12-31/index.json")).json();
    const siglas = (raw.distribuidoras as Array<{ dist: number; grupo: string; grupo_status: string; sigla: string }>).filter((d) => d.grupo === "energisa" && d.grupo_status === "verificado");
    await page.goto("/explorar/?ativo=transformadores&escopo=grupo:energisa&por=ctmt");
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas).toHaveCount(10, { timeout: 120_000 });
    const nomes = await linhas.locator("td:first-child").allInnerTexts();
    for (const n of nomes) expect(siglas.some((s) => n.includes(s.sigla.replaceAll("_", " ")) || n.includes("Energisa"))).toBe(true);
  });

  test("Município aparece no Analisar por em Brasil, Grupo e Distribuidora", async ({ page }) => {
    for (const q of ["", "&escopo=grupo:energisa", "&escopo=dists&dists=7019"]) {
      await page.goto(`/explorar/?ativo=transformadores${q}`);
      await page.getByTestId("analisar-por").click();
      await expect(page.getByRole("option", { name: "Município" })).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });
});

test.describe("NUC-38 — Medidores por município e infraestrutura (vínculo oficial EQME.UC_UG)", () => {
  test.setTimeout(240_000);
  for (const dim of ["municipio", "sub", "ctmt", "conj"]) {
    test(`Brasil → Medidores → Analisar por ${dim}: valores reais (Top 10 = soma independente dos cubos publicados)`, async ({ page, request }) => {
      const ix = await (await request.get("/data/2025-12-31/territorial/indice.json")).json();
      const soma = new Map<string, number>();
      for (const d of ix.conceitos.medidores.dists as number[]) {
        const x = await (await request.get(`/data/2025-12-31/territorial/medidores/${d}.json?v=${ix.versao}`)).json();
        const c = x.cubos.territorial, i = c.dims.indexOf(dim), iq = c.dims.length + x.medidas.indexOf("quantidade");
        for (const r of c.rows) { const code = x.valores[dim][r[i]] as string; if (TEC.has(code.includes(":") ? code.split(":")[1] : code)) continue; soma.set(code, (soma.get(code) ?? 0) + r[iq]); }
      }
      const maior = Math.max(...soma.values());
      expect(soma.size).toBeGreaterThan(10);
      await page.goto(`/explorar/?ativo=medidores&por=${dim}`);
      const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
      await expect(linhas).toHaveCount(10, { timeout: 180_000 });
      expect(num(await linhas.first().locator("td").nth(1).innerText())).toBe(maior);
      await expect(page.getByTestId("tabela-categorias")).not.toContainText("Não se aplica");
    });
  }
});

test.describe("NUC-38 — Por equipamento respeita o escopo", () => {
  test.setTimeout(120_000);

  test("Brasil → Subestações → Por equipamento: lista nacional com Distribuidora e totais do escopo inteiro, sem escolher DIST", async ({ page, request }) => {
    const nac = await (await request.get("/data/2025-12-31/inventario/nacional/sub.json")).json();
    const ic = nac.cols.indexOf("chave"), icons = nac.cols.indexOf("consumidores");
    const reais = nac.rows.filter((r: Array<string | number | null>) => !TEC.has(String(r[ic])));
    const tot = reais.reduce((x: number, r: Array<string | number | null>) => x + (typeof r[icons] === "number" ? (r[icons] as number) : 0), 0);
    await page.goto("/explorar/?ativo=subestacoes&vis=equipamento");
    await expect(page.getByTestId("inv-tabela").locator("thead")).toContainText("Distribuidora");
    await expect(page.getByTestId("inv-contagem")).toContainText(`${reais.length.toLocaleString("pt-BR")} subestações de ${new Set(reais.map((r: Array<number>) => r[0])).size} distribuidoras`);
    expect(num(await page.getByTestId("inv-total-consumidores").innerText())).toBe(tot);
    await expect(page.getByText("Escolha uma distribuidora")).toHaveCount(0);
    await expect(page.getByTestId("inv-tabela").locator("tbody tr")).toHaveCount(100);
    await page.getByTestId("inv-mais").click();
    await expect(page.getByTestId("inv-tabela").locator("tbody tr")).toHaveCount(200);
  });

  test("Grupo → Subestações → Por equipamento: só as distribuidoras do grupo; Distribuidora: só ela", async ({ page, request }) => {
    const raw = await (await request.get("/data/2025-12-31/index.json")).json();
    const membros = new Set((raw.distribuidoras as Array<{ dist: number; grupo: string; grupo_status: string }>).filter((d) => d.grupo === "energisa" && d.grupo_status === "verificado").map((d) => d.dist));
    await page.goto("/explorar/?ativo=subestacoes&escopo=grupo:energisa&vis=equipamento");
    await expect(page.getByTestId("inv-tabela").locator("tbody tr").first()).toBeVisible({ timeout: 60_000 });
    const ids = await page.getByTestId("inv-tabela").locator("tbody tr").evaluateAll((trs) => trs.map((t) => t.getAttribute("data-testid") ?? ""));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(membros.has(Number(id.replace("inv-linha-", "").split(":")[0]))).toBe(true);
    await page.goto("/explorar/?ativo=subestacoes&escopo=dists&dists=7019&vis=equipamento");
    await expect(page.getByTestId("inv-tabela").locator("thead")).not.toContainText("Distribuidora");
    await expect(page.getByTestId("inv-contagem")).toContainText("44 subestações");
  });

  test("Brasil → Conjuntos → Por equipamento: tabela completa com totais; colunas não aditivas ficam N/D com motivo", async ({ page, request }) => {
    const nac = await (await request.get("/data/2025-12-31/inventario/nacional/conj.json")).json();
    const ic = nac.cols.indexOf("trafo_dist");
    const tot = nac.rows.reduce((x: number, r: Array<string | number | null>) => x + (typeof r[ic] === "number" ? (r[ic] as number) : 0), 0);
    await page.goto("/explorar/?ativo=conjuntos&vis=equipamento");
    await expect(page.getByTestId("inv-tabela").locator("thead")).toContainText("Distribuidora");
    const vin = num(await page.getByTestId("inv-total-trafo_dist").innerText());
    const sem = await page.getByTestId("inv-semvinculo-trafo_dist").count() ? num(await page.getByTestId("inv-semvinculo-trafo_dist").innerText()) || 0 : 0;
    expect(vin + sem).toBe(tot);
    await expect(page.getByTestId("inv-total-alimentadores")).toContainText("N/D");
  });

  test("Circuitos: Média e Alta tensão na mesma entrada, com inventários distintos (CTMT e CTAT)", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores");
    await page.getByTestId("menu-circuitos").click();
    await expect.poll(() => params(page).get("ativo")).toBe("alimentadores");
    await page.getByTestId("circuitos-segmentado").getByRole("radio", { name: /alta tensão/i }).click();
    await expect.poll(() => params(page).get("ativo")).toBe("circuitos_at");
    await page.getByTestId("cartao-por-equipamento").click();
    await expect(page.getByTestId("inv-tabela").locator("thead")).toContainText("Rede de alta tensão");
    await page.getByTestId("circuitos-segmentado").getByRole("radio", { name: /média tensão/i }).click();
    // mesma espera do passo de Alta tensão: o cartão grava "vis" sobre a URL; clicar antes da troca de ativo regrava circuitos_at
    await expect.poll(() => params(page).get("ativo")).toBe("alimentadores");
    await page.getByTestId("cartao-por-equipamento").click();
    await expect(page.getByTestId("inv-tabela").locator("thead")).toContainText("Rede de média tensão");
    await expect(page.getByTestId("inv-tabela").locator("thead")).toContainText("Subestação");
  });
});

test.describe("NUC-38 — percentuais", () => {
  test("No recorte por Propriedade = categoria ÷ total do mesmo recorte; Por ativo deixa de ser N/D", async ({ page }) => {
    await page.goto("/explorar/?ativo=subestacoes&escopo=dists&dists=7019");
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas.first()).toBeVisible();
    const vals = await linhas.evaluateAll((trs) => trs.map((t) => [t.children[1].textContent ?? "", t.children[2].textContent ?? ""]));
    const total = vals.reduce((x, [v]) => x + num(v), 0);
    for (const [v, p] of vals) expect(num(p)).toBeCloseTo((num(v) / total) * 100, 0);
    // Por ativo SEM filtro: o recorte é a própria população -> N/D com motivo (nunca 100% automático)
    await page.goto("/explorar/?ativo=subestacoes&escopo=dists&dists=7019&por=__ativo");
    await expect(page.getByTestId("por-ativo-recorte-trafo_dist")).toContainText("N/D");
    await expect(page.getByTestId("por-ativo-recorte-trafo_dist")).toHaveAttribute("title", /sem recorte/);
  });

  test("Por ativo COM categoria (Propriedade = PD): ativo nas subestações PD ÷ mesmo ativo em todo o escopo (com e sem vínculo)", async ({ page, request }) => {
    const inv = await (await request.get("/data/2025-12-31/inventario/7019.json")).json();
    const t = inv.sub, ic = t.cols.indexOf("chave"), ip = t.cols.indexOf("pos"), it = t.cols.indexOf("trafo_dist");
    let num0 = 0, den = 0;
    for (const r of t.rows) { const v = typeof r[it] === "number" ? r[it] : 0; den += v; if (!TEC.has(String(r[ic])) && r[ip] === "PD") num0 += v; }
    await page.goto("/explorar/?ativo=subestacoes&escopo=dists&dists=7019&por=__ativo&c=PD");
    const cel = page.getByTestId("por-ativo-recorte-trafo_dist");
    await expect(cel).not.toContainText("N/D");
    expect(num(await cel.innerText())).toBeCloseTo((num0 / den) * 100, 0);
    expect(num0 / den).toBeLessThan(1.0000001);
  });
});

test("NUC-38 no celular: recorte universal no Brasil e inventário nacional sem rolagem horizontal da página @mobile", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/explorar/?ativo=transformadores");
  await escolher(page, "sub", "5003464", /SE CENTRO/);
  await escolher(page, "mun", "1302603", /Manaus/);
  await expect.poll(() => params(page).get("u_sub")).toBe("7019:5003464");
  await expect.poll(() => params(page).get("u_mun")).toBe("1302603");
  await expect(page.getByTestId("valor-recorte")).not.toHaveText("N/D");
  await page.goto("/explorar/?ativo=subestacoes&vis=equipamento");
  await expect(page.getByTestId("inv-tabela").locator("thead")).toContainText("Distribuidora");
  const larg = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(larg).toBeLessThanOrEqual(1);
});

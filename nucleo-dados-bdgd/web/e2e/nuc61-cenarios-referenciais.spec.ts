import { expect, test } from "@playwright/test";

test.describe("NUC-61 — cenários documentais de quantidade calculados offline", () => {
  test("75 kVA SEOP: quantidade pré-calculada, escopo e memória CSV sem CAPEX presumido", async ({ page }) => {
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel=page.getByTestId("consulta-precos-distribuicao");
    await expect(painel.getByTestId("consulta-precos-cobertura")).toContainText("40 referências");
    await painel.getByRole("combobox",{name:"Natureza da fonte de preço"}).selectOption("orcamento");
    await painel.getByRole("combobox",{name:"Tipo de ativo para consulta de preços"}).selectOption("trafo_dist");
    await painel.getByRole("searchbox",{name:"Buscar preço por especificação"}).fill("75 kVA");
    await expect(painel).toContainText("1 referência correspondente");
    await painel.getByRole("button",{name:"Simular quantidades predefinidas"}).click();
    const sim=painel.getByTestId("cenario-referencial");
    await expect(sim).toContainText("R$ 254.035,70");
    await expect(sim).toContainText("sem BDI");
    await expect(sim).toContainText("não orçamento aprovado");
    await sim.getByRole("combobox",{name:"Quantidade do cenário documental"}).selectOption("25");
    await expect(sim.getByTestId("cenario-subtotal")).toHaveText("R$ 635.089,25");
    const [download] = await Promise.all([page.waitForEvent("download"),sim.getByRole("button",{name:/Exportar memória do cenário/}).click()]);
    expect(download.suggestedFilename()).toMatch(/^cenario_documental_orcamento-\d+_25\.csv$/);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const csv=Buffer.concat(chunks).toString("utf8");
    expect(csv).toContain('"635089,25"');
    expect(csv).toContain('"25"');
    expect(csv).toContain("https://www.seop.pa.gov.br/");
  });

  test("cabo por metro: não troca unidade nem mistura preços de outra fonte",async ({page})=>{
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel=page.getByTestId("consulta-precos-distribuicao");
    await expect(painel.getByTestId("consulta-precos-cobertura")).toBeVisible();
    await painel.getByRole("combobox",{name:"Tipo de ativo para consulta de preços"}).selectOption("condutores");
    await painel.getByRole("button",{name:"Simular quantidades predefinidas"}).click();
    const sim=painel.getByTestId("cenario-referencial");
    await expect(sim).toContainText("R$ 300,00");
    await sim.getByRole("combobox",{name:"Quantidade do cenário documental"}).selectOption("100");
    await expect(sim.getByTestId("cenario-subtotal")).toHaveText("R$ 3.000,00");
    await expect(sim).toContainText("metros");
  });

  test("produto ausente: bloqueia subtotal em vez de inventar resultado",async ({page})=>{
    await page.route("**/cenarios-referenciais.json",r=>r.fulfill({status:404,body:"Não disponível"}));
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel=page.getByTestId("consulta-precos-distribuicao");
    await expect(painel.getByTestId("consulta-precos-cobertura")).toBeVisible();
    await painel.getByRole("button",{name:"Simular quantidades predefinidas"}).first().click();
    const sim=painel.getByTestId("cenario-referencial");
    await expect(sim).toContainText("indisponível");
    await expect(sim.getByTestId("cenario-subtotal")).toHaveCount(0);
    await expect(sim.getByTestId("cenario-csv")).toHaveCount(0);
  });

  test("@mobile valor, fonte e controles do cenário em 320 px",async({page})=>{
    await page.setViewportSize({width:320,height:780});
    await page.goto("/inteligencia-patrimonial/?aba=catalogo");
    const painel=page.getByTestId("consulta-precos-distribuicao");
    await expect(painel.getByTestId("consulta-precos-cobertura")).toBeVisible();
    await painel.getByRole("button",{name:"Simular quantidades predefinidas"}).first().click();
    const sim=painel.getByTestId("cenario-referencial");
    await expect(sim.getByTestId("cenario-subtotal")).toBeVisible();
    await expect(sim.getByTestId("cenario-csv")).toBeVisible();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

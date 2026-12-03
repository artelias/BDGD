import { expect,test } from "@playwright/test";

test.describe("NUC-61 — carteira econômica de estoques BDGD, sem calculadora",()=>{
  test("EPB: estoque, cobertura parcial, lacunas e parcelas monetárias documentadas",async({page})=>{
    await page.goto("/inteligencia-patrimonial/?aba=panorama");
    const sec=page.getByTestId("carteira-economica");
    await expect(sec).toBeVisible({timeout:60000});
    await expect(sec.getByRole("heading",{name:"Carteira econômica da infraestrutura existente"})).toBeVisible();
    await expect(sec).toContainText("1.260.233");
    await expect(sec).toContainText("13.936");
    await expect(sec).toContainText("1,11%");
    await expect(sec).toContainText("18.751.800,00");
    await sec.getByText("Modelos de postes e documentos utilizados").first().click();
    await expect(sec.getByRole("link",{name:"Ver documento original"}).first()).toHaveAttribute("href",/^https:\/\//);
    await expect(sec).toContainText("115.000,00");
    await expect(sec).toContainText("Valor referencial da empresa inteira");
    await expect(sec).toContainText("N/D");
    await expect(sec.getByTestId("carteira-tabela").locator("tbody tr")).toHaveCount(21);
    const rede=sec.getByTestId("carteira-tabela").locator("tbody tr").filter({hasText:"Rede MT"});
    await expect(rede).toContainText("47.063,63 km");
    await expect(rede).toContainText("N/D");
    await expect(sec.getByRole("link",{name:"Baixar carteira física e cobertura (CSV)"})).toHaveAttribute("href",/carteira-economica\.csv$/);
  });
  test("EAC: custo instalado, 1.360 postes com preço; EMR sem preço ≠ R$ 0",async({page})=>{
    await page.goto("/inteligencia-patrimonial/?aba=panorama");
    const sec=page.getByTestId("carteira-economica");
    const sel=sec.getByRole("combobox",{name:"Distribuidora da carteira econômica"});
    await expect(sel).toBeVisible();
    await sel.selectOption("26");
    await expect(sec).toContainText("3.644.981,87");
    await expect(sec).toContainText("poste instalado");
    await expect(sec).toContainText("1.360");
    await sel.selectOption("6585");
    await expect(sec).toContainText("326.731");
    await expect(sec).toContainText("Nenhuma correspondência monetária de poste auditada.");
    await expect(sec).not.toContainText("R$ 0,00");
  });
  test("expansão não inventa CAPEX e apresenta infraestrutura física com unidade",async({page})=>{
    await page.goto("/inteligencia-patrimonial/?aba=panorama");
    const sec=page.getByTestId("carteira-economica");
    const expansao=sec.getByTestId("carteira-expansao");
    await expect(expansao).toContainText("47.063,63 km");
    await expect(expansao).toContainText("39.063,37 km");
    await expect(expansao).toContainText("Custo incremental de expansão: N/D");
    await expect(expansao).not.toContainText("Simular quantidades predefinidas");
  });
  test("@mobile consulta de cobertura legível no iPhone estreito",async({page})=>{
    await page.setViewportSize({width:320,height:780});
    await page.goto("/inteligencia-patrimonial/?aba=panorama");
    const sec=page.getByTestId("carteira-economica");
    await expect(sec.getByRole("combobox",{name:"Distribuidora da carteira econômica"})).toBeVisible();
    await expect(sec.getByTestId("carteira-expansao")).toBeVisible();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

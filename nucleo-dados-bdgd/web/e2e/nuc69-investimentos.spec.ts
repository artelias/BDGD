import { expect, test } from "@playwright/test";

test.describe("NUC-69 — inteligência econômica e investimentos",()=>{
 test("navegação, visão econômica e fontes auditáveis",async({page})=>{
   await page.goto("/investimentos/");
   const p=page.getByTestId("modulo-investimentos");
   await expect(p).toBeVisible({timeout:60000});
   await expect(p.getByRole("heading",{name:"Infraestrutura, patrimônio e investimentos"})).toBeVisible();
   await expect(p.getByRole("tab",{name:"Fontes e metodologia"})).toHaveCount(0);
   await p.getByRole("link",{name:/Ver metodologia econômica completa/}).click();
   await expect(page).toHaveURL(/\/metodologia\/#economia$/);
   await expect(page.getByTestId("metodologia-economica")).toBeVisible();
   await expect(page.locator("#economia-pdd")).toBeVisible();
   await expect(page.locator("#economia-brr")).toBeVisible();
   await expect(page.getByTestId("metodologia-economica").getByRole("link",{name:"PDD/ANEEL"})).toHaveAttribute("href","https://dadosabertos.aneel.gov.br/dataset/pdd");
 });
 test("matriz nacional distingue 99 estoques físicos, 9 BRRs e somente 2 empresas com custo parcial",async({page})=>{
   await page.goto("/investimentos/");
   const p=page.getByTestId("modulo-investimentos");
   const resumo=p.getByTestId("cobertura-nacional-resumo");
   await expect(resumo).toContainText("99");
   await expect(resumo).toContainText("9");
   await expect(resumo).toContainText("3");
   await expect(resumo).toContainText("2");
   await expect(p.getByRole("link",{name:"Exportar cobertura nacional (CSV)"})).toHaveAttribute("href",/cobertura-nacional\.csv$/);
   await p.getByRole("button",{name:"Ver matriz das 99 distribuidoras"}).click();
   const tabela=p.getByTestId("matriz-cobertura-nacional");
   await expect(tabela.locator("tbody tr")).toHaveCount(99);
   const filtro=p.getByRole("combobox",{name:"Filtro da cobertura nacional"});
   await filtro.selectOption("brr");
   await expect(tabela.locator("tbody tr")).toHaveCount(9);
   await filtro.selectOption("piloto");
   await expect(tabela.locator("tbody tr")).toHaveCount(3);
   await filtro.selectOption("precificado");
   await expect(tabela.locator("tbody tr")).toHaveCount(2);
   await filtro.selectOption("fora");
   await expect(tabela.locator("tbody tr")).toHaveCount(96);
   await expect(tabela).toContainText("Fora do piloto de precificação");
 });
 test("PDD sem captura não inventa moeda; com captura usa agregados reais",async({page})=>{
   await page.goto("/investimentos/");
   const p=page.getByTestId("modulo-investimentos");
   await p.getByRole("tab",{name:"Investimentos PDD"}).click();
   const index=await (await page.request.get("/data/2025-12-31/investimentos/pdd/index.json")).json();
   if(index.status==="aguardando_ingestao"){
     await expect(p).toContainText("PDD ainda não homologado");
     await expect(p).toContainText("Nenhum valor foi preenchido artificialmente");
   } else {
     await expect(p.getByRole("combobox",{name:"Agente PDD"})).toBeVisible();
     await expect(p.getByRole("combobox",{name:"Ano PDD"})).toBeVisible();
     await expect(p.getByRole("button",{name:"Exportar recorte PDD (CSV)"})).toBeEnabled();
   }
 });
 test("links antigos da metodologia levam à seção oficial única",async({page})=>{
   await page.goto("/investimentos/?aba=metodologia");
   await expect(page).toHaveURL(/\/metodologia\/#economia$/);
   await expect(page.getByTestId("metodologia-economica")).toBeVisible();
 });
 test("patrimônio BDGD e BRR sem misturar valores",async({page})=>{
   await page.goto("/investimentos/");
   const p=page.getByTestId("modulo-investimentos");
   await p.getByRole("tab",{name:"Patrimônio e BRR"}).click();
   await expect(p.getByTestId("patrimonio-investimentos")).toBeVisible();
   await expect(p.getByRole("combobox",{name:"Distribuidora física BDGD"})).toBeVisible();
   await expect(p).toContainText("1.260.233");
   await expect(p).toContainText("13.936");
   await expect(p).toContainText("3.018,9");
   await expect(p).toContainText("Patrimônio total a custo de reposição");
   await expect(p).toContainText("N/D");
 });
 test("ampliação física não gera CAPEX fictício; mobile sem rolagem da página",async({page})=>{
   await page.setViewportSize({width:320,height:780});
   await page.goto("/investimentos/");
   const p=page.getByTestId("modulo-investimentos");
   await p.getByRole("tab",{name:"Custos e expansão"}).click();
   await expect(p.getByTestId("custos-expansao")).toBeVisible();
   await expect(p).toContainText("Custo incremental de expansão");
   await expect(p).toContainText("N/D");
   await expect(p).toContainText("47.063,63 km");
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   expect(overflow).toBeLessThanOrEqual(1);
 });

 test("metodologia econômica única cobre fontes, cálculo, lacunas e governança",async({page})=>{
   await page.goto("/metodologia/#economia");
   const sec=page.getByTestId("metodologia-economica");
   await expect(sec).toBeVisible();
   for(const id of ["economia-pdd","economia-brr","economia-estoque","economia-custos","economia-contabil","economia-governanca"]){
     await expect(sec.locator("#"+id)).toHaveCount(1);
   }
   await expect(sec.getByTestId("economia-pdd-proveniencia")).toContainText("Estado da ingestão PDD:");
   await expect(sec.getByRole("link",{name:"PDD/ANEEL"})).toHaveAttribute("href","https://dadosabertos.aneel.gov.br/dataset/pdd");
   await expect(sec.getByRole("link",{name:"RI da Energisa"})).toHaveAttribute("href",/ri\.energisa\.com\.br/);
   await expect(sec.getByRole("link",{name:"BPR Subestações"})).toHaveAttribute("href",/dadosabertos\.aneel\.gov\.br/);
   await expect(sec).toContainText("Classe C");
   await expect(sec).toContainText("Sem referência = custo N/D, não R$ 0.");
   await expect(sec).toContainText("custo incremental e R$/km são N/D");
   await expect(sec).toContainText("não são a mesma grandeza");
 });
});

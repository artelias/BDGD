import { expect, test, type Page } from "@playwright/test";

async function conferirPiloto(page:Page){
  const urls:string[]=[];
  page.on("request",r=>urls.push(new URL(r.url()).pathname));
  await page.goto("/inteligencia-patrimonial/");
  // As parcelas locais são distintas da carteira e da BRR divulgada.
  const referenciaLocal = page.locator("section").filter({ has: page.getByRole("heading", { name: "Postes com referência local", exact: true }) });
  await expect(referenciaLocal.getByText("R$ 3.644.981,87",{exact:true})).toBeVisible();
  await expect(referenciaLocal.getByText("R$ 18.751.800,00",{exact:true})).toBeVisible();
  await expect(referenciaLocal.getByText("R$ 115.000,00",{exact:true})).toBeVisible();
  expect(urls.some(u=>u.endsWith("/index.json") || u.includes("/catalogo/"))).toBe(false);
  await page.getByRole("radio",{name:"Catálogo",exact:true}).click();
  await page.getByRole("searchbox",{name:"Buscar neste recorte"}).fill("75 kVA");
  const item=page.locator("details").filter({hasText:"17.560,50"}).first();
  await item.locator("summary").click();
  await expect(item.getByRole("link")).toHaveAttribute("href",/diariomunicipal/);
  await page.getByRole("radio",{name:"Comparador",exact:true}).click();
  await page.getByLabel("Distribuidora para cotação").selectOption("6585");
  await expect(page.getByRole("link",{name:"Baixar lista completa para cotação (CSV)"})).toHaveAttribute("href",/proximas-cotacoes.csv$/);
  await page.getByLabel("Classe de correspondência").selectOption("D");
  await expect(page.getByRole("cell",{name:"Município sem referência local"}).first()).toBeVisible();
  await page.getByLabel("Classe de correspondência").selectOption("A");
  await expect(page.getByText("Nenhum poste do piloto atende aos critérios desta classe.")).toBeVisible();
  await page.getByLabel("Categoria de ativo").selectOption("rede_mt");
  await expect(page.getByRole("cell",{name:"N/D",exact:true}).first()).toBeVisible();
  await page.getByRole("radio",{name:"Evolução",exact:true}).click();
  await expect(page.getByRole("cell",{name:"1.109.992",exact:true})).toBeVisible();
  await page.getByRole("radio",{name:"Infraestrutura e qualidade"}).click();
  await expect(page.getByRole("cell",{name:"HP10"})).toBeVisible();
  await expect(page.getByRole("radio",{name:"Metodologia",exact:true})).toHaveCount(0);
  await page.getByRole("link",{name:/Fontes e metodologia patrimonial/}).click();
  await expect(page).toHaveURL(/\/metodologia\/#economia-estoque$/);
  await expect(page.locator("#economia-estoque")).toBeVisible();
  await expect(page.getByRole("link",{name:"BPR Subestações"})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
}
test("Consulta dos preços e cinco áreas do piloto com metodologia central",async({page})=>conferirPiloto(page));
test("Consulta dos preços em tela pequena @mobile",async({page})=>conferirPiloto(page));

test("Link legado de metodologia patrimonial abre documentação central",async({page})=>{
  await page.goto("/inteligencia-patrimonial/?aba=metodologia");
  await expect(page).toHaveURL(/\/metodologia\/#economia-estoque$/);
  await expect(page.locator("#economia-estoque")).toBeVisible();
});

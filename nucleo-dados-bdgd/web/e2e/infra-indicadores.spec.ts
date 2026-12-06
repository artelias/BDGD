import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/* Explorar > Infraestrutura (NUC-66) e área (NUC-65): a tela é conferida contra os ARQUIVOS PUBLICADOS (nada fixo):
 *  - família "Infraestrutura" com Subestações, Alimentadores e Conjuntos; CTAT como opção secundária; links antigos valem;
 *  - cartão Todos: ranking por indicador = ordenação independente do produto infraestrutura/indicadores/<tipo>.json;
 *    gráfico, tabela e CSV com os mesmos objetos; Top 10 menores; Todos paginado; detalhe; "Analisar por" intacto;
 *  - Por equipamento no Brasil: área N/D com o motivo publicado e alerta visível (o caso numérico na DIST 26 é do nuc65-area). */
type Doc = { objetos: { dist: number[]; chave: string[]; nome: string[] }; valores: Record<string, Array<number | null>>; indicadores: Array<{ id: string; unidade: string }> };
const params = (page: Page) => new URL(page.url()).searchParams;
/** linha de CSV com campos entre aspas (nomes podem ter vírgula) */
const campos = (l: string) => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replaceAll('""', '"')).slice(0, -1);
const fmtNum = (v: number, un: string) => {
  if (un === "m²") return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v);
  if (un === "km²") return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 }).format(v);
  if (un === "h" || un === "interrupções" || un === "razão") return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(v);
  if (un.includes("/")) return v !== 0 && Math.abs(v) < 1 ? new Intl.NumberFormat("pt-BR", { maximumSignificantDigits: 3 }).format(v) : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(v);
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(v);
};
/** ordenação independente da do componente: valor, depois nome, depois DIST; N/D fora */
function top(doc: Doc, ind: string, ordem: "maiores" | "menores", dists?: Set<number>) {
  const v = doc.valores[ind];
  const idx = v.map((_, i) => i).filter((i) => v[i] !== null && (!dists || dists.has(doc.objetos.dist[i])));
  const s = ordem === "menores" ? 1 : -1;
  return idx.sort((a, b) => s * ((v[a] as number) - (v[b] as number)) || doc.objetos.nome[a].localeCompare(doc.objetos.nome[b], "pt-BR") || doc.objetos.dist[a] - doc.objetos.dist[b]);
}
async function produto(page: Page, tipo: string): Promise<Doc> {
  const r = await page.request.get(`/data/2025-12-31/infraestrutura/indicadores/${tipo}.json`);
  expect(r.ok()).toBe(true);
  return (await r.json()) as Doc;
}
async function linhasTabela(page: Page) {
  const corpo = page.getByTestId("ind-tabela").locator("tbody tr");
  return corpo.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent ?? "").trim())));
}

test.describe("Explorar — família Infraestrutura", () => {
  test.setTimeout(120_000);

  test("menu: Infraestrutura com Subestações, Alimentadores e Conjuntos; CTAT secundário; links antigos", async ({ page }) => {
    await page.goto("/explorar/?ativo=transformadores");
    const rail = page.getByRole("navigation", { name: "Ativos" });
    await expect(rail).toContainText("Infraestrutura");
    await expect(rail).not.toContainText("Subestações e circuitos");
    await expect(rail).not.toContainText("Circuitos de alta tensão");
    const ordem = await rail.locator("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("data-testid")));
    const i = ordem.indexOf("menu-subestacoes");
    expect(ordem.slice(i, i + 3)).toEqual(["menu-subestacoes", "menu-circuitos", "menu-conjuntos"]);
    await page.getByTestId("menu-circuitos").click();
    await expect.poll(() => params(page).get("ativo")).toBe("alimentadores");
    await expect(page.getByTestId("conceito-titulo")).toHaveText("Alimentadores");
    // link antigo direto para os circuitos AT: continua abrindo, com a opção secundária marcada
    await page.goto("/explorar/?ativo=circuitos_at");
    await expect(page.getByTestId("circuitos-segmentado").getByRole("radio", { name: /alta tensão/i })).toHaveAttribute("aria-checked", "true");
  });

  test("Subestações no Brasil: Top 10 do indicador = produto publicado; gráfico, tabela, CSV, menores, Todos e detalhe", async ({ page }) => {
    await page.goto("/explorar/?ativo=subestacoes&ind=alimentadores");
    const doc = await produto(page, "sub");
    const sec = page.getByTestId("indicadores-infra");
    await sec.scrollIntoViewIfNeeded();
    await expect(page.getByTestId("ind-tabela").locator("tbody tr")).toHaveCount(10, { timeout: 60_000 });
    // o "Analisar por" homologado continua na mesma tela, intacto
    await expect(page.getByTestId("cartao-todos")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("valor-recorte")).toBeVisible();
    const esperado = top(doc, "alimentadores", "maiores").slice(0, 10);
    const rows = await linhasTabela(page);
    rows.forEach((r, k) => {
      const i = esperado[k];
      expect(r[0]).toBe(`${k + 1}º`);
      expect(r[2]).toBe(doc.objetos.chave[i]);
      expect(r[4]).toBe(fmtNum(doc.valores.alimentadores[i] as number, "itens"));
    });
    await expect(page.getByTestId("ind-grafico")).toBeVisible();
    // CSV: mesmos 10 objetos, na mesma ordem, com o valor sem formatação
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ind-csv").click()]);
    const csv = readFileSync((await dl.path())!, "utf8").trim().split("\n");
    expect(csv.length).toBe(11);
    const cab = campos(csv[0]);
    const iCod = cab.indexOf("codigo"), iVal = cab.indexOf("alimentadores (itens)");
    csv.slice(1).forEach((l, k) => { const c = campos(l); expect(c[iCod]).toBe(doc.objetos.chave[esperado[k]]); expect(Number(c[iVal])).toBe(doc.valores.alimentadores[esperado[k]]); });
    // Top 10 menores: N/D fora, menor primeiro
    await page.getByTestId("ind-ranking").getByRole("radio", { name: "Top 10 menores" }).click();
    await expect.poll(() => params(page).get("ind_rk")).toBe("menores");
    const men = top(doc, "alimentadores", "menores");
    await expect(page.getByTestId("ind-tabela").locator("tbody tr").first().locator("td").nth(2)).toHaveText(doc.objetos.chave[men[0]]);
    // Todos: paginado
    await page.getByTestId("ind-ranking").getByRole("radio", { name: "Todos" }).click();
    await expect(page.getByTestId("ind-tabela").locator("tbody tr")).toHaveCount(50);
    await page.getByTestId("ind-mais").click();
    await expect(page.getByTestId("ind-tabela").locator("tbody tr")).toHaveCount(100);
    // "Todos" segue a ordem decrescente (maior primeiro); detalhe do objeto: todos os indicadores dele
    const primeiro = esperado[0];
    await expect(page.getByTestId("ind-tabela").locator("tbody tr").first().locator("td").nth(2)).toHaveText(doc.objetos.chave[primeiro]);
    await page.getByTestId("ind-tabela").locator("tbody tr").first().click();
    await expect(page.getByTestId("ind-detalhe")).toBeVisible();
    await expect.poll(() => params(page).get("ind_sel")).toBe(`${doc.objetos.dist[primeiro]}:${doc.objetos.chave[primeiro]}`);
    await expect(page.getByTestId("ind-detalhe-alimentadores")).toContainText(fmtNum(doc.valores.alimentadores[primeiro] as number, "itens"));
  });

  test("Alimentadores numa distribuidora: razão consumidores/km MT só da DIST, ordem do produto e método documentado", async ({ page }) => {
    await page.goto("/explorar/?ativo=alimentadores&escopo=dists&dists=31&ind=consumidores_por_km_mt");
    const doc = await produto(page, "ctmt");
    await expect(page.getByTestId("ind-tabela").locator("tbody tr").first()).toBeVisible({ timeout: 60_000 });
    const esperado = top(doc, "consumidores_por_km_mt", "maiores", new Set([31])).slice(0, 10);
    const rows = await linhasTabela(page);
    expect(rows.length).toBe(Math.min(10, esperado.length));
    rows.forEach((r, k) => { expect(r[2]).toBe(doc.objetos.chave[esperado[k]]); expect(r[4].split("⚠")[0]).toBe(fmtNum(doc.valores.consumidores_por_km_mt[esperado[k]] as number, "UC/km")); });
    await expect(page.getByTestId("ind-metodo")).toContainText("consumidores ÷ rede MT (km)");
    await expect(page.getByTestId("ind-resumo")).toContainText("não aditivo");
    // auditoria 03/12: numerador e denominador ao lado do quociente; extensão ínfima sinalizada, valor mantido
    await expect(page.getByTestId("ind-comp-cab-0")).toContainText("Numerador");
    await expect(page.getByTestId("ind-comp-cab-1")).toContainText("Denominador");
    await page.getByTestId("ind-busca").fill("SOL01S1");
    const linha = page.getByTestId("ind-linha-31:SOL01S1");
    await expect(linha.getByTestId("ind-alerta")).toHaveAttribute("title", /cadastro incompleto/);
    await expect(linha).toContainText(fmtNum(doc.valores.consumidores_por_km_mt[doc.objetos.chave.findIndex((c, i) => c === "SOL01S1" && doc.objetos.dist[i] === 31)] as number, "UC/km"));
  });

  test("Conjuntos: DEC ÷ limite 2025 no ranking = produto da Confiabilidade; apuração parcial N/D com motivo", async ({ page }) => {
    await page.goto("/explorar/?ativo=conjuntos&ind=dec_limite");
    const doc = await produto(page, "conj");
    await expect(page.getByTestId("ind-tabela").locator("tbody tr")).toHaveCount(10, { timeout: 60_000 });
    // independente do gerador: o valor vem de confiabilidade/clusters/conjuntos.json (ano 2025, só apuração de 12 meses)
    const r = await page.request.get("/data/confiabilidade/clusters/conjuntos.json");
    const c = (await r.json()) as { campos: string[]; linhas: unknown[][] };
    const ix = (k: string) => c.campos.indexOf(k);
    const ref = new Map(c.linhas.filter((l) => l[ix("ano")] === 2025).map((l) => [`${l[ix("dist")]}:${l[ix("c")]}`, l]));
    const esperado = top(doc, "dec_limite", "maiores").slice(0, 10);
    const rows = await linhasTabela(page);
    rows.forEach((row, k) => {
      const i = esperado[k];
      const l = ref.get(`${doc.objetos.dist[i]}:${doc.objetos.chave[i]}`)!;
      expect(l[ix("des")]).toBe(true);
      expect(row[2]).toBe(doc.objetos.chave[i]);
      expect(row[4]).toBe(fmtNum((l[ix("dec")] as number) / (l[ix("ld")] as number), "razão"));
    });
    await expect(page.getByTestId("ind-continuidade")).toContainText("com 12 meses apurados");
    await expect(page.getByTestId("ind-indisponiveis")).toHaveCount(0);
    // um conjunto com apuração parcial aparece como N/D com o motivo (busca pelo código)
    const parcial = doc.valores.dec_limite.findIndex((v, i) => v === null && ref.get(`${doc.objetos.dist[i]}:${doc.objetos.chave[i]}`)?.[ix("des")] === false);
    await page.getByTestId("ind-ranking").getByRole("radio", { name: "Todos" }).click();
    await page.getByTestId("ind-busca").fill(doc.objetos.chave[parcial]);
    const linha = page.getByTestId(`ind-linha-${doc.objetos.dist[parcial]}:${doc.objetos.chave[parcial]}`);
    await expect(linha.getByTestId("ind-valor")).toContainText("N/D");
    await expect(linha.getByTestId("ind-valor").locator("span").first()).toHaveAttribute("title", /menos de 12 meses/);
  });

  test("Conjuntos: área em km² no ranking e universo explícito", async ({ page }) => {
    await page.goto("/explorar/?ativo=conjuntos&ind=area_km2&ind_rk=menores");
    const doc = await produto(page, "conj");
    await expect(page.getByTestId("ind-tabela").locator("tbody tr")).toHaveCount(10, { timeout: 60_000 });
    const men = top(doc, "area_km2", "menores");
    await expect(page.getByTestId("ind-tabela").locator("tbody tr").first().locator("td").nth(4)).toHaveText(fmtNum(doc.valores.area_km2[men[0]] as number, "km²"));
    // universo explícito: os 3.147 da BDGD 2025 e os códigos que só existem no histórico de continuidade
    await expect(page.getByTestId("ind-universo")).toContainText("3.147 conjuntos");
    await expect(page.getByTestId("ind-universo")).toContainText("484 códigos");
  });

  test("Por equipamento no Brasil: área simbólica N/D com motivo e área com alerta sinalizada, sem 'valor inválido'", async ({ page }) => {
    await page.goto("/explorar/?ativo=subestacoes&vis=equipamento");
    const tab = page.getByTestId("inv-tabela");
    await expect(tab).toBeVisible({ timeout: 60_000 });
    await expect(tab).not.toContainText("valor inválido");
    await page.getByTestId("inv-busca").fill("ESTACAO DE CHAVEAMENTO SYKUE");
    await expect(tab.getByTestId("inv-area-nd").first()).toHaveAttribute("title", /polígono simbólico/);
    await page.getByTestId("inv-busca").fill("SERTÃO I SOLAR");
    await expect(tab.getByTestId("inv-area-alerta").first()).toHaveAttribute("title", /acima de 1 km²/);
    await expect(page.getByTestId("inv-cobertura-area_m2")).toContainText("%");
  });

  test("celular: ranking legível sem rolagem horizontal da página @mobile", async ({ page }) => {
    await page.goto("/explorar/?ativo=conjuntos&ind=consumidores");
    await expect(page.getByTestId("ind-tabela").locator("tbody tr")).toHaveCount(10, { timeout: 60_000 });
    const larg = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(larg[0]).toBeLessThanOrEqual(larg[1] + 1);
  });
});

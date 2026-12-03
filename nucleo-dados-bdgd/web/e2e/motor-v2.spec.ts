import { expect, test, type Page } from "@playwright/test";

// Build de homologação (NEXT_PUBLIC_MOTOR_V2=homologacao): confere a interface do Motor V2 contra o produto servido.
// Só elementos visíveis: o layout raiz suspende e o React pode deixar uma cópia não hidratada da página em <div hidden id="S:0">
// (defeito anterior a esta integração, documentado em docs/ENTREGA_FINAL_2026/06_TESTES_E_CI.md).
const vis = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const sec = (page: Page) => vis(page, "motor-v2");
const fmt = (v: number | null, conta: boolean) => v == null ? "N/D" : v.toLocaleString("pt-BR", { maximumFractionDigits: conta ? 0 : 1 });
async function semRolagemHorizontal(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}
async function dist(page: Page, d: number) {
  const r = await page.request.get(`/data/motor-v2/distribuidoras/${d}.json`);
  expect(r.ok()).toBe(true);
  return r.json();
}

test("motor v2: série de uma distribuidora confere com o produto, cenários, CSV e estado", async ({ page }) => {
  await page.goto("/laboratorio-motor-v2/");
  await expect(sec(page)).toBeVisible();
  const s = sec(page);
  await s.getByLabel("Distribuidora ou grupo do Motor V2").selectOption("dist:6600");
  await s.getByLabel("Ativo e métrica do Motor V2").selectOption("rede_mt|extensao_km");
  const j = await dist(page, 6600);
  const serie = j.series.find((x: { objetivo: string; metrica: string }) => x.objetivo === "rede_mt" && x.metrica === "extensao_km");
  await expect(s.getByTestId("motor-v2-estado")).toContainText(/Projetada/);
  const tabela = s.getByTestId("motor-v2-tabela");
  for (const [i, ano] of [2026, 2027, 2028, 2029, 2030].entries()) {
    const linha = tabela.locator("tr", { has: page.locator(`th:text-is("${ano}")`) });
    await expect(linha.locator("td").nth(1)).toHaveText("—");                     // coluna Observado vazia no ano projetado
    await expect(linha.locator("td").nth(2)).toHaveText(fmt(serie.cenarios.Conservador[i], false));
    await expect(linha.locator("td").nth(3)).toHaveText(fmt(serie.cenarios.Moderado[i], false));
    await expect(linha.locator("td").nth(4)).toHaveText(fmt(serie.cenarios.Agressivo[i], false));
  }
  // valor observado só na coluna Observado; nenhum cenário recebe valor em ano observado
  await expect(tabela.locator("thead th")).toHaveText(["Ano", "Natureza", "Observado", "Conservador", "Moderado", "Agressivo"]);
  for (const [ano, v] of serie.historico) {
    const tds = tabela.locator("tr", { has: page.locator(`th:text-is("${ano}")`) }).locator("td");
    await expect(tds.nth(1)).toHaveText(fmt(v, false));
    for (const k of [2, 3, 4]) await expect(tds.nth(k)).toHaveText("—");
  }
  await s.getByRole("radio", { name: /Agressivo/ }).click();
  await expect(s.getByRole("radio", { name: /Agressivo/ })).toHaveAttribute("aria-checked", "true");
  // teclado: tabindex móvel e setas percorrem só os cenários publicados
  await expect(s.getByRole("radio", { name: /Agressivo/ })).toHaveAttribute("tabindex", "0");
  await expect(s.getByRole("radio", { name: /Moderado/ })).toHaveAttribute("tabindex", "-1");
  await s.getByRole("radio", { name: /Agressivo/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(s.getByRole("radio", { name: /Conservador/ })).toHaveAttribute("aria-checked", "true");
  await expect(s.getByRole("radio", { name: /Conservador/ })).toBeFocused();
  await page.keyboard.press("End");
  await expect(s.getByRole("radio", { name: /Agressivo/ })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(s.getByRole("radio", { name: /Moderado/ })).toHaveAttribute("aria-checked", "true");
  // setas com foco no checkbox "Comparar" não mudam o cenário nem movem o foco
  const comparar = s.getByRole("checkbox", { name: /Comparar/ });
  await comparar.focus();
  await page.keyboard.press("ArrowRight");
  await expect(s.getByRole("radio", { name: /Moderado/ })).toHaveAttribute("aria-checked", "true");
  await expect(comparar).toBeFocused();
  await expect(s.getByTestId("motor-v2-grafico")).toBeVisible();
  const href = await s.getByTestId("motor-v2-csv").getAttribute("href");
  const csv = decodeURIComponent(href!.split(",").slice(1).join(","));
  expect(csv.trim().split("\n")).toHaveLength(1 + serie.historico.length + 15);
  expect(csv).toContain("experimental_nao_homologado");
  await expect(s.getByTestId("motor-v2-modelo")).toContainText(/Não homologado/);
  await expect(s.getByTestId("motor-v2-cobertura")).toContainText(/PARCIAL/);
  await semRolagemHorizontal(page);
});

test("motor v2: sucessão sem números, grupo PARCIAL e nenhuma métrica fora do escopo selecionável", async ({ page }) => {
  await page.goto("/laboratorio-motor-v2/");
  const s = sec(page);
  await expect(s).toBeVisible();
  await s.getByLabel("Distribuidora ou grupo do Motor V2").selectOption("dist:6611");
  await s.getByLabel("Ativo e métrica do Motor V2").selectOption("postes|quantidade");
  await expect(s.getByTestId("motor-v2-estado")).toContainText("Sucessão societária");
  await expect(s.getByTestId("motor-v2-tabela").locator("td", { hasText: /^\d/ })).toHaveCount(1);   // só o histórico 2022 observado
  await s.getByLabel("Distribuidora ou grupo do Motor V2").selectOption("grupo:energisa");
  await expect(s.getByTestId("motor-v2-grupo-rotulo")).toContainText(/Total/);
  // agregado: só a soma Moderada (decisão 5); extremos não são somados num cenário do grupo
  await expect(s.getByTestId("motor-v2-tabela-grupo").locator("thead th")).toHaveText(["Ano", "Natureza", "Observado (soma)", "Moderado (soma)"]);
  await expect(s.getByRole("radio", { name: /Agressivo/ })).toBeDisabled();
  await expect(s.getByRole("radio", { name: /Conservador/ })).toBeDisabled();
  const csvG = decodeURIComponent((await s.getByTestId("motor-v2-csv-grupo").getAttribute("href"))!.split(",").slice(1).join(","));
  const lg = csvG.trim().split("\n").map((l) => l.split(";"));
  expect(lg[0]).toContain("aviso");
  expect(lg.slice(1).filter((l) => l[5] === "projecao_soma").map((l) => l[6])).toEqual(["Moderado", "Moderado", "Moderado", "Moderado", "Moderado"]);
  expect(csvG).not.toMatch(/Agressivo|Conservador/);
  // potência (kVA) e consumidores reconciliados não existem no perfil público: nem como opção
  await expect(s.getByLabel("Ativo e métrica do Motor V2").locator('option[value*="potencia_kva"], option[value^="consumidores|"]')).toHaveCount(0);
  await semRolagemHorizontal(page);
});

test("motor v2: metodologia por empresa mostra modelo, equação e coeficientes verificados", async ({ page }) => {
  await page.goto("/metodologia/#motor-v2");
  const m = vis(page, "metodologia-motor-v2-auditoria");
  await expect(m).toBeVisible();
  await m.getByLabel("Distribuidora da metodologia do Motor V2").selectOption("11825");
  await m.getByLabel("Ativo e métrica da metodologia do Motor V2").selectOption("trafo_medida|quantidade");
  const ficha = vis(page, "metodologia-motor-v2-ficha");
  await expect(ficha).toContainText("ols:comparaveis");
  await expect(ficha).toContainText(/recuperados por reajuste/);
  await expect(ficha).toContainText(/Não homologado/);
  await m.getByLabel("Ativo e métrica da metodologia do Motor V2").selectOption("rede_at|extensao_km");
  await expect(ficha).toContainText(/Não aplicável/);
  await expect(m.getByLabel("Ativo e métrica da metodologia do Motor V2").locator('option[value*="potencia_kva"], option[value^="consumidores|"]')).toHaveCount(0);
});

const PAGINAS = ["/", "/explorar/", "/matriz/", "/comparar/", "/evolucao/", "/previsoes/", "/metodologia/", "/confiabilidade/", "/laboratorio-motor-v2/"];
for (const w of [1440, 1024, 901, 900, 768, 390, 320]) {
  test(`layout em ${w}px: nove páginas sem rolagem horizontal; lateral recolhe com largura real ou navegação inferior`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: w, height: 860 });
    for (const p of PAGINAS) {
      await page.goto(p);
      await expect(page.locator("main, [role=main]").filter({ visible: true }).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await semRolagemHorizontal(page);
    }
    const lateral = page.locator('aside[aria-label="Navegação principal"]').first();
    if (w >= 901) {
      const medir = () => lateral.evaluate((el) => [el.getBoundingClientRect().width, el.nextElementSibling!.getBoundingClientRect().x]);
      const botao = lateral.getByRole("button", { name: /(?:Recolher|Expandir) navegação/ });
      if ((await botao.getAttribute("aria-expanded")) === "false") await botao.click();
      await expect.poll(medir).toEqual([244, 244]);
      await botao.click();
      await expect.poll(medir).toEqual([68, 68]);
      await semRolagemHorizontal(page);
      await botao.click();
      await expect.poll(medir).toEqual([244, 244]);
    } else {
      await expect(lateral).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Navegação", exact: true })).toBeVisible();
    }
  });
}

test("motor v2: laboratório separado do motor publicado, com aviso público, notas de proveniência e aviso no CSV", async ({ page }) => {
  await page.goto("/previsoes/");
  // NUC-32: portão aberto, Previsões abre com o explorador do Motor V2 ANTES do motor anterior (V1), em seções separadas
  const chamada = vis(page, "motor-v2-chamada");
  await expect(chamada).toBeVisible();
  await expect(vis(page, "motor-v2")).toBeVisible();
  const ordem = await page.evaluate(() => { const v2 = document.querySelector('[data-testid="motor-v2"]'), v1 = document.querySelector('[data-testid="cenarios-motor"]');
    return !!v2 && !!v1 && !!(v2.compareDocumentPosition(v1) & Node.DOCUMENT_POSITION_FOLLOWING); });
  expect(ordem).toBe(true);
  // release 04/12: o V2 é a experiência central; V1 e motor universal (legado) e o texto institucional ficam recolhidos
  const aberto = (id: string) => page.getByTestId(id).evaluate((el) => (el as HTMLDetailsElement).open);
  expect(await aberto("previsoes-legado")).toBe(false);
  expect(await aberto("previsoes-sobre")).toBe(false);
  await page.getByTestId("previsoes-legado-abrir").click();
  expect(await aberto("previsoes-legado")).toBe(true);
  await expect(vis(page, "previsoes-motor-anterior")).toContainText("não comparáveis");
  await expect(vis(page, "motor-v2").getByTestId("motor-v2-distincao")).toContainText("mais abaixo nesta página");
  // o V2 não entra nas tabelas/gráficos do V1 nem o contrário
  await expect(vis(page, "cenarios-motor").getByTestId("motor-v2-tabela")).toHaveCount(0);
  await expect(vis(page, "motor-v2").getByTestId("cenarios-cartoes")).toHaveCount(0);
  await chamada.getByTestId("motor-v2-link-laboratorio").click();
  await expect(page).toHaveURL(/\/laboratorio-motor-v2\/$/);
  const s = sec(page);
  await expect(s.getByTestId("motor-v2-aviso")).toContainText("Não representam previsões cientificamente homologadas nem intervalos probabilísticos de confiança");
  await expect(s.getByTestId("motor-v2-distincao")).toContainText("não se estende a estes modelos");
  await s.getByLabel("Distribuidora ou grupo do Motor V2").selectOption("dist:5697");
  await s.getByLabel("Ativo e métrica do Motor V2").selectOption("chaves|quantidade");
  await expect(s.getByTestId("motor-v2-notas-decisoes")).toContainText("ponte cadastral municipal Celesc 2023");
  // NUC-35: tela principal curta — modelo e variáveis efetivas visíveis; detalhes técnicos recolhidos
  const como = s.getByTestId("motor-v2-como");
  await expect(como).toBeVisible();
  await expect(como.getByTestId("motor-v2-como-modelo")).toContainText("Modelo selecionado:");
  await expect(s.getByTestId("motor-v2-cenarios-explicacao")).toContainText("não são modelos independentes");
  await expect(s.getByTestId("motor-v2-modelo")).toBeHidden();
  await s.getByTestId("motor-v2-detalhes").locator("summary").click();
  await expect(s.getByTestId("motor-v2-modelo")).toBeVisible();
  // as variáveis do resumo são exatamente as registradas no produto servido (nota features=[...]) — nunca PIB, DEC/FEC etc.
  const modeloId = await como.getAttribute("data-modelo");
  const arq = await (await page.request.get("/data/motor-v2/distribuidoras/5697.json")).json();
  const ser = arq.series.find((x: { objetivo: string; metrica: string }) => x.objetivo === "chaves" && x.metrica === "quantidade");
  expect(ser.modelo.id).toBe(modeloId);
  const feats = /features=\[([^\]]*)\]/.exec(ser.modelo.nota ?? "")?.[1]?.match(/'([^']+)'/g)?.length ?? 0;
  expect(await como.getByTestId("motor-v2-como-variaveis").locator("li").count()).toBe(ser.modelo.tipo === "ml" ? feats : 0);
  await expect(como).not.toContainText(/PIB|DEC|FEC|migra|popula/i);
  // NUC-32: o painel do modelo diz quais variáveis o modelo escolhido usou (ou que não há variável explicativa), sem inferência
  await expect(s.getByTestId("motor-v2-variaveis")).toContainText("Variáveis usadas pelo modelo");
  await expect(s.getByTestId("motor-v2-variaveis")).toContainText(/Nenhuma variável explicativa|Medidas no ano anterior|não estão registradas/);
  const csv = decodeURIComponent((await s.getByTestId("motor-v2-csv").getAttribute("href"))!.split(",").slice(1).join(","));
  const linhas = csv.trim().split("\n").map((l) => l.split(";"));
  expect(linhas[0].at(-1)).toBe("aviso");
  for (const l of linhas.slice(1).filter((x) => x[8] === "projecao")) expect(l.at(-1)).toContain("simulações condicionais");
  const escopo = s.getByTestId("motor-v2-escopo");
  await expect(escopo).toHaveAttribute("data-perfil", "publicacao-experimental-termo-08/1");
  await expect(escopo).toContainText("25 combinações");
  await expect(s.getByTestId("motor-v2-escopo-excluidas")).toContainText("Unidades consumidoras");
  await expect(s.getByTestId("motor-v2-escopo-excluidas")).toContainText("kVA");
  await expect(escopo).toContainText("não constituem homologação do Motor V2");
  await s.getByTestId("motor-v2-contexto").locator("summary").first().click();   // NUC-35: cobertura nacional recolhida
  await expect(s.getByTestId("motor-v2-total-so-moderado")).toBeVisible();
  const item = page.locator('aside[aria-label="Navegação principal"]').getByRole("link", { name: "Motor V2", exact: true });
  await expect(item).toBeVisible();
  await expect(item).toContainText("Homologação");
  // nenhum item da navegação com texto ou etiqueta cortados
  const cortados = await page.locator('aside[aria-label="Navegação principal"] a').evaluateAll((as) => as.filter((a) => {
    const r = a.getBoundingClientRect();
    return a.scrollWidth > a.clientWidth + 1 || [...a.querySelectorAll("span")].some((sp) => { const q = sp.getBoundingClientRect(); return q.width > 0 && q.right > r.right + 0.5; });
  }).map((a) => a.textContent));
  expect(cortados).toEqual([]);
  await semRolagemHorizontal(page);
});

test("motor v2: soma Moderada do grupo confere com uma soma independente do produto (tabela e CSV)", async ({ page }) => {
  await page.goto("/laboratorio-motor-v2/");
  const s = sec(page);
  const ix = await (await page.request.get("/data/motor-v2/indice.json")).json();
  const membros = ix.dists.filter((d: { grupo: string | null }) => d.grupo === "energisa");
  let esperado = [0, 0, 0, 0, 0]; let incl = 0;
  for (const m of membros) {
    const j = await dist(page, m.dist);
    const x = j.series.find((y: { objetivo: string; metrica: string }) => y.objetivo === "medidores" && y.metrica === "quantidade");
    if (x && x.entra_em_totais && x.cenarios?.Moderado) { incl += 1; esperado = esperado.map((v, i) => v + x.cenarios.Moderado[i]); }
  }
  await s.getByLabel("Distribuidora ou grupo do Motor V2").selectOption("grupo:energisa");
  await s.getByLabel("Ativo e métrica do Motor V2").selectOption("medidores|quantidade");
  await expect(s.getByTestId("motor-v2-grupo-rotulo")).toContainText(`${incl} de ${membros.length} distribuidoras`);
  const tabela = s.getByTestId("motor-v2-tabela-grupo");
  for (const [i, ano] of [2026, 2027, 2028, 2029, 2030].entries())
    await expect(tabela.locator("tr", { has: page.locator(`th:text-is("${ano}")`) }).locator("td").nth(2)).toHaveText(fmt(esperado[i], true));
  const csv = decodeURIComponent((await s.getByTestId("motor-v2-csv-grupo").getAttribute("href"))!.split(",").slice(1).join(","));
  const proj = csv.trim().split("\n").map((l) => l.split(";")).filter((l) => l[5] === "projecao_soma");
  expect(proj.map((l) => Number(l[7]))).toEqual(esperado);
  const o = ix.objetivos.find((x: { objetivo: string; metrica: string }) => x.objetivo === "medidores" && x.metrica === "quantidade");
  await expect(s.getByTestId("motor-v2-total-moderado")).toHaveText(fmt(o.total_2030_moderado_todas, true));
});

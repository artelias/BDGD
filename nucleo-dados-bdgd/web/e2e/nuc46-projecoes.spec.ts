import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/* NUC-46/47 — consultas nacionais por resultados pré-calculados (projeções territoriais materializadas), sem baixar os cubos por
 * distribuidora; valores conferidos contra a soma independente dos arquivos por DIST publicados (nunca contra números fixos). */

const num = (t: string) => Number(t.split(" (")[0].replace(/[^\d,-]/g, "").replace(",", "."));
const TEC = new Set(["SEM_CODIGO", "NA", "SEM_VINCULO", "AMBIGUO"]);
const ehTec = (code: string) => TEC.has(code.includes(":") ? code.split(":")[1] : code);

function gravar(page: Page) {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(new URL(r.url()).pathname));
  return {
    projecoes: (c: string) => urls.filter((u) => u.includes(`/territorial/projecoes/${c}/`)),
    porDist: (c: string) => urls.filter((u) => new RegExp(`/territorial/${c}/\\d+\\.json$`).test(u)),
    tem: (s: string) => urls.some((u) => u.endsWith(s)),
  };
}

/** soma independente por categoria de `dim` (mesma regra do motor de cubos: linha nula -> categoria N/D; -1 não soma) */
async function somaIndependente(request: APIRequestContext, conceito: string, dim: string, dists: number[] | null, filtro?: [string, string]) {
  const ix = await (await request.get("/data/2025-12-31/territorial/indice.json")).json();
  const soma = new Map<string, number | null>();
  for (const d of (ix.conceitos[conceito].dists as number[]).filter((x) => !dists || dists.includes(x))) {
    const x = await (await request.get(`/data/2025-12-31/territorial/${conceito}/${d}.json?v=${ix.versao}`)).json();
    const c = x.cubos.territorial, i = c.dims.indexOf(dim), iq = c.dims.length + x.medidas.indexOf("quantidade");
    const lacuna = (x.cobertura_incompleta ?? []).some((l: { metrica: string }) => l.metrica === "quantidade");
    const iF = filtro ? c.dims.indexOf(filtro[0]) : -1;
    for (const r of c.rows) {
      if (filtro && x.valores[filtro[0]][r[iF]] !== filtro[1]) continue;
      const code = x.valores[dim][r[i]] as string;
      if (ehTec(code) || r[iq] === -1) continue;
      const cur = soma.get(code);
      soma.set(code, lacuna || r[iq] === null || cur === null ? null : (cur ?? 0) + r[iq]);
    }
  }
  return [...soma.entries()].filter((e): e is [string, number] => e[1] !== null).sort((a, b) => b[1] - a[1]);
}

test.describe("NUC-46/47 — Analisar por com resultado pré-calculado", () => {
  test.setTimeout(240_000);

  test("Brasil → Transformadores por Subestação: UMA projeção nacional, nenhum cubo por distribuidora, Top 10 = soma independente", async ({ page, request }) => {
    const ord = await somaIndependente(request, "transformadores", "sub", null);
    const rede = gravar(page);
    await page.goto("/explorar/?ativo=transformadores&por=sub");
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas).toHaveCount(10, { timeout: 120_000 });
    expect(num(await linhas.first().locator("td").nth(1).innerText())).toBe(ord[0][1]);
    expect(num(await linhas.nth(9).locator("td").nth(1).innerText())).toBe(ord[9][1]);
    await expect(page.getByTestId("ranking-nota")).toContainText(`de ${ord.length.toLocaleString("pt-BR")} subestações`);
    expect(rede.projecoes("transformadores")).toHaveLength(1);
    expect(rede.porDist("transformadores")).toEqual([]);
  });

  test("Grupo Energisa → Transformadores por Subestação: projeção nacional filtrada às empresas do grupo (sem os 9 cubos completos)", async ({ page, request }) => {
    const raw = await (await request.get("/data/2025-12-31/index.json")).json();
    const grupo = (raw.distribuidoras as Array<{ dist: number; grupo: string; grupo_status: string }>).filter((d) => d.grupo === "energisa" && d.grupo_status === "verificado").map((d) => d.dist);
    const ord = await somaIndependente(request, "transformadores", "sub", grupo);
    const rede = gravar(page);
    await page.goto("/explorar/?ativo=transformadores&escopo=grupo:energisa&por=sub");
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas).toHaveCount(10, { timeout: 120_000 });
    expect(num(await linhas.first().locator("td").nth(1).innerText())).toBe(ord[0][1]);
    await expect(page.getByTestId("ranking-nota")).toContainText(`de ${ord.length.toLocaleString("pt-BR")} subestações`);
    expect(rede.projecoes("transformadores")).toHaveLength(1);
    expect(rede.porDist("transformadores")).toEqual([]);
  });

  test("combinação fora do plano (característica técnica a mais) continua correta pelo caminho por distribuidora", async ({ page, request }) => {
    const x = await (await request.get("/data/2025-12-31/territorial/transformadores/26.json")).json();
    const fase = (x.valores.fases as string[]).find((c) => !TEC.has(c))!;
    const raw = await (await request.get("/data/2025-12-31/index.json")).json();
    const grupo = (raw.distribuidoras as Array<{ dist: number; grupo: string; grupo_status: string }>).filter((d) => d.grupo === "energisa" && d.grupo_status === "verificado").map((d) => d.dist);
    const ord = await somaIndependente(request, "transformadores", "sub", grupo, ["fases", fase]);
    const rede = gravar(page);
    await page.goto(`/explorar/?ativo=transformadores&escopo=grupo:energisa&por=sub&f=fases:${fase}`);
    const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
    await expect(linhas).toHaveCount(Math.min(10, ord.length), { timeout: 120_000 });
    expect(num(await linhas.first().locator("td").nth(1).innerText())).toBe(ord[0][1]);
    expect(rede.projecoes("transformadores")).toEqual([]);
    expect(rede.porDist("transformadores").length).toBeGreaterThan(0);
  });

  test("Brasil → Medidores por Município e por Subestação: projeção com o vínculo UC_UG/PAC publicado", async ({ page, request }) => {
    for (const dim of ["municipio", "sub"]) {
      const ord = await somaIndependente(request, "medidores", dim, null);
      const rede = gravar(page);
      await page.goto(`/explorar/?ativo=medidores&por=${dim}`);
      const linhas = page.getByTestId("tabela-categorias").locator("tbody tr");
      await expect(linhas).toHaveCount(10, { timeout: 120_000 });
      expect(num(await linhas.first().locator("td").nth(1).innerText())).toBe(ord[0][1]);
      expect(num(await linhas.nth(9).locator("td").nth(1).innerText())).toBe(ord[9][1]);
      expect(rede.projecoes("medidores")).toHaveLength(1);
      expect(rede.porDist("medidores")).toEqual([]);
    }
  });

  test("município na URL: lista materializada de municípios, sem baixar o cubo de consumidores @mobile", async ({ page }) => {
    const rede = gravar(page);
    await page.goto("/explorar/?ativo=transformadores&u_mun=1302603");
    await expect(page.getByTestId("valor-recorte")).not.toHaveText("");
    await expect.poll(() => rede.tem("/territorial/municipios.json")).toBe(true);
    expect(rede.tem("/conceitos/consumidores.json")).toBe(false);
  });
});

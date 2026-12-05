import { expect, test, type Page } from "@playwright/test";

/* NUC-41/42/43/44/45 — grupos de contexto na Confiabilidade. Valores conferidos contra o produto publicado (clusters/*.json). */
const params = (page: Page) => new URL(page.url()).searchParams;
type Produto = { grupos: Array<{ id: number; rotulo: string }>; excelencia: Record<string, { validada: boolean; dist?: number; c?: string; n?: string }>; metodo: { k: number } };

test.describe("Comparador A × B — referências automáticas no seletor Empresa B (NUC-45)", () => {
  test.setTimeout(180_000);

  test("antes de A: Empresa B mantém as distribuidoras e as referências aparecem desabilitadas", async ({ page }) => {
    await page.goto("/confiabilidade/?aba=comparar");
    await page.getByTestId("conf-b-dist").click();
    await expect(page.getByRole("option", { name: /Benchmarking do cluster/ })).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("option", { name: /Melhorou 2024→2025/ })).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("option", { name: "Energisa AC" })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("Benchmarking do cluster: A contra mediana e quartis do seu grupo, rotulado como referência estatística", async ({ page, request }) => {
    const p: Produto = await (await request.get("/data/confiabilidade/clusters/clusters.json")).json();
    const t = await (await request.get("/data/confiabilidade/clusters/conjuntos.json")).json();
    const ix = Object.fromEntries((t.campos as string[]).map((c, i) => [c, i]));
    const a = (t.linhas as unknown[][]).find((r) => r[ix.ano] === 2025 && typeof r[ix.cl] === "number" && (r[ix.cl] as number) > 0 && r[ix.des])!;
    await page.goto(`/confiabilidade/?aba=comparar&ano=2025&a=${a[ix.dist]}-${a[ix.c]}`);
    await page.getByTestId("conf-b-dist").click();
    await page.getByRole("option", { name: /Benchmarking do cluster/ }).click();
    await expect.poll(() => params(page).get("bref")).toBe("cluster");
    const bloco = page.getByTestId("conf-ref-cluster");
    await expect(bloco).toContainText("não é uma empresa nem um conjunto real");
    await expect(page.getByTestId("conf-ref-cluster-grupo")).toContainText(p.grupos.find((g) => g.id === a[ix.cl])!.rotulo);
    await expect(page.getByTestId("conf-lado-b")).toContainText("Benchmarking do cluster de A");
    await expect(page.getByTestId("conf-ref-cluster-tabela").locator("tbody tr")).toHaveCount(14);
  });

  test("Ideal (evolução): B real sugerido, A e B em 2024 e 2025 com Δ e aviso de não causalidade; troca de candidato", async ({ page, request }) => {
    const ev = await (await request.get("/data/confiabilidade/clusters/evolucao.json")).json();
    const [chave, cands] = Object.entries(ev.candidatos as Record<string, Array<{ dist: number; c: string; n: string }>>).find(([, v]) => v.length >= 2)!;
    const [d, c] = chave.split(":");
    await page.goto(`/confiabilidade/?aba=comparar&ano=2025&a=${d}-${c}`);
    await page.getByTestId("conf-b-dist").click();
    await page.getByRole("option", { name: /Melhorou 2024→2025/ }).click();
    await expect.poll(() => params(page).get("b")).toBe(`${cands[0].dist}-${cands[0].c}`);
    expect(params(page).get("bref")).toBe("ideal");
    await expect(page.getByTestId("conf-lado-b")).toContainText(cands[0].n);
    const ev2 = page.getByTestId("conf-evolucao");
    await expect(ev2).toContainText("A e B em 2024 e 2025");
    await expect(ev2).toContainText("Não comprovam que causaram a melhora");
    await expect(page.getByTestId("conf-evolucao-tabela").locator("thead")).toContainText("Δ B");
    await page.getByTestId("conf-b-conj").click();
    await page.getByRole("option", { name: cands[1].n }).first().click();
    await expect.poll(() => params(page).get("b")).toBe(`${cands[1].dist}-${cands[1].c}`);
  });

  test("Distribuidoras reais: comparação manual sem mudanças (sem bref)", async ({ page }) => {
    await page.goto("/confiabilidade/?aba=comparar&ano=2025&a=26-12589&b=26-12589");
    await expect(page.getByTestId("conf-comp-qualidade")).toBeVisible();
    expect(params(page).get("bref")).toBeNull();
    await expect(page.getByTestId("conf-ref-cluster")).toHaveCount(0);
  });
});

test.describe("Aba Grupos comparáveis (NUC-43, homologação de 03/12)", () => {
  test.setTimeout(120_000);
  type Perfil = { grupos: Array<{ id: number; perfil: Record<string, Record<string, { n: number; mediana: number } | null>> }>; excelencia: Record<string, { validada: boolean; dist?: number; c?: string; n?: string }> };

  test("a aba aparece na navegação logo depois do mapa e mostra os grupos com conjuntos e DEC mediano do produto", async ({ page, request }) => {
    const P = (await (await request.get("/data/confiabilidade/clusters/clusters.json")).json()) as Perfil;
    await page.goto("/confiabilidade/");
    await page.getByRole("radio", { name: "Grupos comparáveis" }).click();
    await expect.poll(() => params(page).get("aba")).toBe("grupos");
    await expect(page.getByTestId("grupos-cards")).toBeVisible();
    const reais = P.grupos.filter((g) => g.id > 0);
    expect(reais.length).toBe(5);
    for (const g of reais) {
      const pf = g.perfil["2025"];
      await expect(page.getByTestId(`grupo-n-${g.id}`)).toHaveText(pf.uc!.n.toLocaleString("pt-BR"));
      await expect(page.getByTestId(`grupo-dec-${g.id}`)).toHaveText(pf.dec!.mediana.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
    }
    // o grupo filtra o gráfico e a tabela (mesmo universo)
    await page.getByTestId("grupo-filtrar-2").click();
    await expect(page.getByTestId("gc-tabela").locator("tbody tr td:nth-child(2)").first()).toContainText("G2");
  });

  test("link direto com conjunto em foco: posição entre os pares e acesso ao Comparador com a excelência e com quem melhorou", async ({ page, request }) => {
    const P = (await (await request.get("/data/confiabilidade/clusters/clusters.json")).json()) as Perfil;
    const ev = (await (await request.get("/data/confiabilidade/clusters/evolucao.json")).json()) as { candidatos: Record<string, Array<{ dist: number; c: string }>> };
    const [d, c] = Object.keys(ev.candidatos).find((k) => ev.candidatos[k].length)!.split(":");
    await page.goto(`/confiabilidade/?aba=grupos&ano=2025&foco=${d}-${c}`);
    await expect(page.getByTestId("ag-foco-resultado")).toBeVisible();
    await expect(page.getByTestId("ag-posicao")).toHaveText(/^\d+º de \d+$|^N\/D$/);
    await page.getByTestId("ag-cmp-evolucao").click();
    await expect.poll(() => params(page).get("aba")).toBe("comparar");
    expect(params(page).get("a")).toBe(`${d}-${c}`);
    expect(params(page).get("bref")).toBe("ideal");
    expect(params(page).get("b")).toBe(`${ev.candidatos[`${d}:${c}`][0].dist}-${ev.candidatos[`${d}:${c}`][0].c}`);
    await expect(page.getByTestId("conf-evolucao")).toBeVisible();
    // a excelência do grupo do conjunto (se validada) também leva ao Comparador
    await page.goto(`/confiabilidade/?aba=grupos&ano=2025&foco=${d}-${c}`);
    const exc = page.getByTestId("ag-cmp-excelencia");
    if (await exc.count()) { await exc.click(); await expect.poll(() => params(page).get("aba")).toBe("comparar"); expect(params(page).get("b")).toMatch(/^\d+-\d+$/); }
    expect(Object.values(P.excelencia).filter((x) => x.validada).length).toBe(5);
  });

  test("destaques por empresa × grupo: filtro de grupo, melhor DEC e FEC ÷ limite, posição, Comparador e CSV", async ({ page, request }) => {
    type D = { cl: number; dist: number; medida: string; c: string; n: string; valor: number; conjuntos_da_empresa_no_grupo: number };
    const P = (await (await request.get("/data/confiabilidade/clusters/clusters.json")).json()) as { destaques: D[]; excelencia: Record<string, { dist?: number; c?: string }> };
    const pares = new Set(P.destaques.map((d) => `${d.cl}:${d.dist}`));
    const ex2 = P.excelencia["2"];
    const dec = P.destaques.find((d) => d.cl === 2 && d.medida === "dec_lim" && !(ex2.dist === d.dist && String(ex2.c) === String(d.c)))!;
    const fec = P.destaques.find((d) => d.cl === 2 && d.dist === dec.dist && d.medida === "fec_lim")!;
    await page.goto("/confiabilidade/?aba=grupos&ano=2025");
    await page.getByTestId("ag-destaques").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("dq-contagem")).toHaveText(`${pares.size} empresa × grupo`);
    await expect(page.getByTestId("dq-tabela").locator("tbody tr")).toHaveCount(50);
    await page.getByTestId("dq-grupo").click(); await page.getByRole("option", { name: /^Grupo 2/ }).click();
    await expect(page.getByTestId("dq-contagem")).toHaveText(`${[...pares].filter((k) => k.startsWith("2:")).length} empresa × grupo`);
    await page.getByTestId(`dq-linha-2-${dec.dist}`).scrollIntoViewIfNeeded();
    await expect(page.getByTestId(`dq-n-2-${dec.dist}`)).toContainText(`${dec.conjuntos_da_empresa_no_grupo} de `);
    const cDec = page.getByTestId(`dq-dec-2-${dec.dist}`);
    await expect(cDec).toContainText(dec.n);
    await expect(cDec).toContainText(`${Math.round(dec.valor * 100)}%`);
    await expect(cDec).toContainText(/\dº de \d+/);
    await expect(page.getByTestId(`dq-fec-2-${dec.dist}`)).toContainText(fec.n);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("dq-csv").click()]);
    expect(dl.suggestedFilename()).toBe("confiabilidade_destaques_empresa_grupo_2025.csv");
    await cDec.getByRole("button").click();
    await expect.poll(() => params(page).get("aba")).toBe("comparar");
    expect(params(page).get("a")).toBe(`${dec.dist}-${dec.c}`);
    expect(params(page).get("b")).toBe(`${ex2.dist}-${ex2.c}`);
  });

  test("destaques filtrados por empresa mostram só os grupos dessa empresa", async ({ page, request }) => {
    const P = (await (await request.get("/data/confiabilidade/clusters/clusters.json")).json()) as { destaques: Array<{ cl: number; dist: number }> };
    const ind = (await (await request.get("/data/confiabilidade/indice.json")).json()) as { distribuidoras: Array<{ dist: number; nome: string }> };
    const dist = P.destaques[0].dist, nome = ind.distribuidoras.find((d) => d.dist === dist)!.nome;
    const grupos = new Set(P.destaques.filter((d) => d.dist === dist).map((d) => d.cl));
    await page.goto("/confiabilidade/?aba=grupos&ano=2025");
    await page.getByTestId("ag-destaques").scrollIntoViewIfNeeded();
    await page.getByTestId("dq-empresa").click();
    await page.getByRole("option", { name: new RegExp(`^${nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
    await expect(page.getByTestId("dq-tabela").locator("tbody tr")).toHaveCount(grupos.size);
    for (const g of grupos) await expect(page.getByTestId(`dq-linha-${g}-${dist}`)).toBeVisible();
  });

  test("Benchmarking continua com acesso à aba de grupos", async ({ page }) => {
    await page.goto("/confiabilidade/?aba=benchmarking&ano=2025");
    await page.getByTestId("bench-link-grupos").getByRole("button").click();
    await expect.poll(() => params(page).get("aba")).toBe("grupos");
  });

  test("@mobile grupos legíveis no celular, sem rolagem horizontal da página", async ({ page }) => {
    await page.goto("/confiabilidade/?aba=grupos&ano=2025");
    await expect(page.getByTestId("grupo-card-1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});

test.describe("Grupos comparáveis X/Y/Z (NUC-43)", () => {
  test("eixos trocam a visualização sem mudar os grupos; tabela paginada, busca e CSV do mesmo universo", async ({ page }) => {
    await page.goto("/confiabilidade/?aba=grupos&ano=2025");
    const sec = page.getByTestId("conf-grupos");
    await sec.scrollIntoViewIfNeeded();
    await expect(page.getByTestId("gc-grafico")).toBeVisible();
    const grupos0 = await page.getByTestId("gc-tabela").locator("tbody tr td:nth-child(2)").allInnerTexts();
    await page.getByTestId("gc-x").click(); await page.getByRole("option", { name: "Densidade (UC/km²)" }).click();
    await page.getByTestId("gc-y").click(); await page.getByRole("option", { name: "Religadores por 100 km MT" }).click();
    expect(await page.getByTestId("gc-tabela").locator("tbody tr td:nth-child(2)").allInnerTexts()).toEqual(grupos0);   // grupos não mudam
    await expect(page.getByTestId("gc-tabela").locator("tbody tr")).toHaveCount(50);
    await page.getByTestId("gc-mais").click();
    await expect(page.getByTestId("gc-tabela").locator("tbody tr")).toHaveCount(100);
    await expect(sec).toContainText("Visualização 2D");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("gc-csv").click()]);
    expect(dl.suggestedFilename()).toContain("grupos_comparaveis_2025");
  });
});

test.describe("Fatores associados por grupo (NUC-44)", () => {
  test("hipóteses nacionais preservadas e camada por grupo com amostra, IC e q-valor", async ({ page }) => {
    await page.goto("/confiabilidade/?aba=fatores");
    await expect(page.getByTestId("conf-hipoteses")).toBeVisible();
    const t = page.getByTestId("hc-tabela");
    await t.scrollIntoViewIfNeeded();
    await expect(t.locator("tbody tr").first()).toBeVisible();
    await expect(page.getByTestId("conf-hip-cluster")).toContainText("Benjamini–Hochberg");
  });
});


test.describe("NUC-43 — recortes auditáveis e seleção acessível", () => {
  test("Brasil / distribuidora: gráfico, tabela e CSV mantêm mesmo universo e respondem à busca", async ({ page, request }) => {
    const indice = (await (await request.get("/data/confiabilidade/indice.json")).json()) as { distribuidoras: Array<{dist:number;nome:string}> };
    const epb = indice.distribuidoras.find((d) => d.dist === 6600);
    expect(epb).toBeDefined();
    await page.goto("/confiabilidade/?aba=grupos&ano=2025");
    const sec = page.getByTestId("conf-grupos");
    await expect(sec.getByTestId("gc-grafico")).toBeVisible();
    await sec.getByTestId("gc-escopo").click();
    await page.getByRole("option", { name: "Distribuidora", exact: true }).click();
    await sec.getByTestId("gc-distribuidora").click();
    await page.getByRole("option", { name: epb!.nome, exact: true }).click();
    await expect(sec.getByTestId("gc-contagem")).not.toHaveText("0 conjuntos");
    const primeira = sec.getByTestId("gc-tabela").locator("tbody tr").first();
    await expect(primeira).toContainText(epb!.nome);
    const [dl] = await Promise.all([page.waitForEvent("download"), sec.getByTestId("gc-csv").click()]);
    const chunks: Buffer[] = [];
    for await (const chunk of (await dl.createReadStream())!) chunks.push(Buffer.from(chunk));
    const csv = Buffer.concat(chunks).toString("utf8");
    expect(csv.split("\n")[0]).toContain("dist");
    expect(csv.split("\n").slice(1).filter(Boolean).every((line) => line.startsWith("2025,6600,"))).toBe(true);
    await sec.getByTestId("gc-busca").fill("zzzz-nao-existe-cluster");
    await expect(sec.getByTestId("gc-contagem")).toHaveText("0 conjuntos");
    await expect(sec.getByTestId("gc-grafico")).toHaveCount(0);
  });

  test("nome do conjunto na tabela é acionável pelo teclado no Comparador A × B", async ({ page }) => {
    await page.goto("/confiabilidade/?aba=grupos&ano=2025");
    const linha = page.getByTestId("gc-tabela").locator("tbody tr").first();
    const botao = linha.getByRole("button", { name: /Comparar conjunto/ });
    await botao.focus();
    await botao.press("Enter");
    await expect.poll(() => params(page).get("aba")).toBe("comparar");
    await expect.poll(() => params(page).get("a")).toMatch(/^\d+-\d+$/);
  });
});

test.describe("v5 — excelência no seletor B, hipóteses ajustadas e metodologia validada (NUC-41/44/45)", () => {
  test.setTimeout(180_000);

  test("Empresa B oferece a excelência do grupo de A como conjunto REAL", async ({ page, request }) => {
    const p: Produto = await (await request.get("/data/confiabilidade/clusters/clusters.json")).json();
    const t = await (await request.get("/data/confiabilidade/clusters/conjuntos.json")).json();
    const ix = Object.fromEntries((t.campos as string[]).map((c, i) => [c, i]));
    const a = (t.linhas as unknown[][]).find((r) => r[ix.ano] === 2025 && r[ix.cl] === 3 && r[ix.des])!;
    const exc = p.excelencia["3"];
    expect(exc.validada).toBe(true);
    await page.goto(`/confiabilidade/?aba=comparar&ano=2025&a=${a[ix.dist]}-${a[ix.c]}`);
    await page.getByTestId("conf-b-dist").click();
    await page.getByRole("option", { name: /Excelência do grupo \(conjunto real\)/ }).click();
    await expect.poll(() => params(page).get("b")).toBe(`${exc.dist}-${exc.c}`);
    expect(params(page).get("bref")).toBeNull();
    await expect(page.getByTestId("conf-lado-b")).toContainText(exc.n!);
  });

  test("hipóteses por grupo: efeito ajustado, q ajustado, interação e H7 por grupo", async ({ page, request }) => {
    const h = await (await request.get("/data/confiabilidade/clusters/hipoteses.json")).json();
    expect(h.versao).toBe("hipoteses-cluster-2");
    await page.goto("/confiabilidade/?aba=fatores");
    const t = page.getByTestId("hc-tabela");
    await t.scrollIntoViewIfNeeded();
    await expect(t.locator("thead")).toContainText("Efeito ajustado");
    await expect(t.locator("thead")).toContainText("q ajustado");
    const r = (h.resultados as Array<{ grupo: number; hipotese: string; alvo: string; veredito: string }>).find((x) => x.grupo === 1 && x.hipotese === "H6a")!;
    await expect(page.getByTestId("hc-veredito-H6a")).toHaveText(r.veredito === "COMPATIVEL" ? "Compatível" : /.+/);
    await expect(page.getByTestId("hc-interacoes")).toBeVisible();
    await expect(page.getByTestId("hc-h7")).toBeVisible();
  });

  test("Metodologia: estabilidade, separação e reconciliação lidas do produto de validação", async ({ page, request }) => {
    const v = await (await request.get("/data/confiabilidade/clusters/validacao.json")).json();
    expect(v.reconciliacao.divergencias).toBe(0);
    await page.goto("/confiabilidade/?aba=metodologia");
    const est = page.getByTestId("conf-met-estabilidade");
    await est.scrollIntoViewIfNeeded();
    await expect(est).toContainText("Bootstrap");
    await expect(page.getByTestId("conf-met-separacao").locator("tbody tr")).toHaveCount(Object.keys(v.separacao.por_grupo).length);
    await expect(page.getByTestId("conf-metodologia")).toContainText("nenhuma divergência");
    await page.goto("/metodologia/#confiabilidade");
    await expect(page.getByTestId("metodologia-confiabilidade").getByRole("link", { name: /Confiabilidade → Metodologia/ })).toHaveAttribute("href", /aba=metodologia/);
  });
});


test("evolução: apuração parcial de A não gera delta anual nem razão sobre limite", async ({ page }) => {
  await page.goto("/confiabilidade/?aba=comparar&ano=2025&a=385-13449&b=391-17118&bref=ideal");
  const sec = page.getByTestId("conf-evolucao");
  await expect(sec.getByTestId("conf-evolucao-incomparavel")).toContainText("A: comparação temporal indisponível");
  const fec = sec.getByTestId("conf-evolucao-tabela").getByRole("row").filter({hasText:"FEC (interrupções)"});
  await expect(fec.locator("td").nth(3)).toHaveText("N/D");
});

test("links contextuais levam à seção da Metodologia sem repetir o método nas telas", async ({ page }) => {
  await page.goto("/confiabilidade/?aba=grupos");
  const grupos = page.getByTestId("conf-grupos");
  await expect(grupos).not.toContainText("ARI mediano");
  await grupos.getByTestId("conf-link-conf-met-grupos").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("aba")).toBe("metodologia");
  await expect(page.locator("#conf-met-grupos")).toBeInViewport();
  await page.goto("/confiabilidade/?aba=fatores");
  const hip = page.getByTestId("conf-hip-cluster");
  await hip.getByTestId("conf-link-conf-met-hipoteses").click();
  await expect(page.locator("#conf-met-hipoteses")).toBeInViewport();
});

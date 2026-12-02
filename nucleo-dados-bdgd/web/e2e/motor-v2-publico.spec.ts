import { expect, test } from "@playwright/test";

// Build com o portão aberto: o que o navegador recebe em /data/motor-v2/ é o perfil público do termo 08 e nada além.
// Confere os ARQUIVOS SERVIDOS (não só a tela): 114 distribuidoras, nenhuma série fora do escopo, nenhuma taxa de cenário
// bloqueado, nenhum total de extremos; e a interface não oferece o que foi excluído.
const EXCLUIDAS = ["consumidores|quantidade", "reguladores|potencia_kva", "trafo_dist|potencia_kva", "trafo_forca|potencia_kva", "trafo_medida|potencia_kva"];
const RE_TAXA = /-?\d+(?:[.,]\d+)?\s*a\.a\./;
type Serie = { objetivo: string; metrica: string; estado: string; cenarios: Record<string, number[] | null> | null; cenarios_status: Record<string, string> | null;
  plausibilidade: { cenarios: Record<string, { estado: string; g: number | null; g_pub: number | null }> } | null; cenarios_meta: { crescimento_log1p: Record<string, number | null> } | null };

test("perfil público: arquivos servidos sem consumidores, sem kVA, sem taxas de bloqueados e sem totais de extremos", async ({ page, request }) => {
  test.setTimeout(180_000);
  const r = await request.get("/data/motor-v2/indice.json");
  expect(r.ok()).toBe(true);
  const txt = await r.text();
  const ix = JSON.parse(txt);
  expect(ix.perfil).toBe("publicacao-experimental-termo-08/1");
  expect(ix.status_publicacao).toMatch(/EXPERIMENTAL_NAO_HOMOLOGADO/);
  expect(ix.objetivos).toHaveLength(25);
  expect(ix.objetivos.map((o: Serie) => `${o.objetivo}|${o.metrica}`).filter((k: string) => EXCLUIDAS.includes(k))).toEqual([]);
  expect(txt).not.toMatch(/"total_2030"\s*:|agregado_extremos|n_series_total/);
  expect(ix.escopo_publico.excluidas.map((o: Serie) => `${o.objetivo}|${o.metrica}`).sort()).toEqual([...EXCLUIDAS].sort());
  expect(ix.dists).toHaveLength(114);
  let bloqueados = 0;
  for (const d of ix.dists as { dist: number }[]) {
    const rd = await request.get(`/data/motor-v2/distribuidoras/${d.dist}.json`);
    expect(rd.ok(), `DIST ${d.dist}`).toBe(true);
    const t = await rd.text();
    expect(t, `DIST ${d.dist}`).not.toMatch(RE_TAXA);
    expect(t, `DIST ${d.dist}`).not.toMatch(/potencia_kva|consumidores_reconciliado|"objetivo":"consumidores"/);
    const j = JSON.parse(t);
    expect(j.perfil).toBe("publicacao-experimental-termo-08/1");
    expect(j.series).toHaveLength(25);
    for (const s of j.series as Serie[]) for (const c of ["Conservador", "Agressivo"]) {
      const x = s.plausibilidade?.cenarios?.[c];
      if (x && (x.estado === "BLOQUEADO" || !s.cenarios)) {
        bloqueados += 1;
        expect(x.g, `${d.dist} ${s.objetivo} ${c}`).toBeNull();
        expect(s.cenarios_meta?.crescimento_log1p?.[c.toLowerCase()] ?? null).toBeNull();
      }
    }
  }
  expect(bloqueados).toBeGreaterThan(200);

  await page.goto("/laboratorio-motor-v2/");
  const s = page.getByTestId("motor-v2").filter({ visible: true });
  await expect(s).toBeVisible();
  await expect(s.getByLabel("Ativo e métrica do Motor V2").locator("option")).toHaveCount(25);   // espera o índice carregar
  const opcoes = await s.getByLabel("Ativo e métrica do Motor V2").locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  expect(opcoes).toHaveLength(25);
  expect(opcoes.filter((v) => EXCLUIDAS.includes(v))).toEqual([]);
  await expect(s.getByTestId("motor-v2-escopo")).toContainText("Fora desta publicação");
  await s.getByTestId("motor-v2-contexto").locator("summary").first().click();   // NUC-35: cobertura/escopo recolhidos
  await s.getByTestId("motor-v2-escopo").locator("summary").click();
  await expect(s.getByTestId("motor-v2-escopo-dist-excluidas").locator("li")).toHaveCount(ix.escopo_publico.distribuidoras_sem_projecao.length);
  await expect(s.getByTestId("motor-v2-aviso")).toContainText("simulações condicionais");
});

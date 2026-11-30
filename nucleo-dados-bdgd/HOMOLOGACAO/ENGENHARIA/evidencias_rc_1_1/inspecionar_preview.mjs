// Inspeção automatizada do preview da candidata (checklist 05, partes automatizáveis).
// Uso: node inspecionar_preview.mjs <url_compartilhada_do_preview> <pasta_saida>
// A URL compartilhada (gerada pela Vercel para a conta do responsável) define o cookie de acesso ao preview protegido.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const require = createRequire("D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/package.json");
const { chromium } = require("@playwright/test");

const [share, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const base = new URL(share).origin;
const ROTAS = ["/", "/explorar/", "/matriz/", "/comparar/", "/evolucao/", "/previsoes/", "/metodologia/", "/confiabilidade/", "/laboratorio-motor-v2/"];
const res = { base, rotas: {}, laboratorio: {}, falhas: [] };
const falha = (m) => { res.falhas.push(m); console.log("FALHA:", m); };

const browser = await chromium.launch();
for (const [nome, vp] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, locale: "pt-BR" });
  const page = await ctx.newPage();
  const erros = [];
  page.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
  page.on("pageerror", (e) => erros.push(String(e)));
  await page.goto(share, { waitUntil: "networkidle" });
  for (const r of ROTAS) {
    erros.length = 0;
    const resp = await page.goto(base + r, { waitUntil: "networkidle", timeout: 90000 });
    await page.waitForTimeout(1500);
    const rol = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const chave = `${nome} ${r}`;
    res.rotas[chave] = { status: resp?.status(), rolagem_horizontal_px: rol, erros_console: [...erros] };
    if (resp?.status() !== 200) falha(`${chave}: HTTP ${resp?.status()}`);
    if (rol > 1) falha(`${chave}: rolagem horizontal de ${rol}px`);
    if (erros.length) falha(`${chave}: ${erros.length} erro(s) de console: ${erros[0].slice(0, 160)}`);
    await page.screenshot({ path: `${out}/${nome}${r.replace(/\//g, "_") || "_"}.png`, fullPage: false });
  }
  if (nome === "desktop") {
    // laboratório: números da tela contra o produto servido
    await page.goto(base + "/laboratorio-motor-v2/", { waitUntil: "networkidle" });
    const sec = page.getByTestId("motor-v2").filter({ visible: true });
    const aviso = await sec.getByTestId("motor-v2-aviso").innerText();
    res.laboratorio.aviso = aviso;
    if (!aviso.includes("Não representam previsões cientificamente homologadas")) falha("aviso público ausente no laboratório");
    await sec.getByLabel("Distribuidora ou grupo do Motor V2").selectOption("dist:6600");
    await sec.getByLabel("Ativo e métrica do Motor V2").selectOption("trafo_forca|potencia_kva");
    await sec.getByTestId("motor-v2-tabela").waitFor();
    const j = await page.evaluate(async () => (await fetch("/data/motor-v2/distribuidoras/6600.json")).json());
    const s = j.series.find((x) => x.objetivo === "trafo_forca" && x.metrica === "potencia_kva");
    const fmt = (v) => v == null ? "N/D" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    let conferidas = 0;
    for (const [i, ano] of [2026, 2027, 2028, 2029, 2030].entries()) {
      const tds = await sec.getByTestId("motor-v2-tabela").locator("tr", { has: page.locator(`th:text-is("${ano}")`) }).locator("td").allInnerTexts();
      const esperado = ["Conservador", "Moderado", "Agressivo"].filter((c) => s.cenarios[c]).map((c) => fmt(s.cenarios[c][i]));
      const tela = tds.slice(1).map((t) => t.replace(" *", ""));
      if (JSON.stringify(tela) !== JSON.stringify(esperado)) falha(`laboratório 6600 trafo_forca kVA ${ano}: tela ${tela} ≠ produto ${esperado}`); else conferidas += tela.length;
    }
    res.laboratorio.celulas_conferidas_6600_trafo_forca_kva = conferidas;
    res.laboratorio.nota_eq = (await sec.getByTestId("motor-v2-notas-decisoes").innerText()).includes("(EQ)");
    res.laboratorio.escopo = await sec.getByTestId("motor-v2-escopo").getAttribute("data-fora");
    await page.screenshot({ path: `${out}/laboratorio_dist6600_trafo_forca_kva.png`, fullPage: true });
    await sec.getByLabel("Distribuidora ou grupo do Motor V2").selectOption("grupo:energisa");
    await sec.getByLabel("Ativo e métrica do Motor V2").selectOption("postes|quantidade");
    await sec.getByTestId("motor-v2-tabela-grupo").waitFor();
    res.laboratorio.grupo_cabecalho = await sec.getByTestId("motor-v2-tabela-grupo").locator("thead th").allInnerTexts();
    res.laboratorio.grupo_agressivo_desativado = await sec.getByRole("radio", { name: /Agressivo/ }).isDisabled();
    if (!res.laboratorio.grupo_agressivo_desativado) falha("grupo: Agressivo deveria estar desativado");
    await page.screenshot({ path: `${out}/laboratorio_grupo_energisa_postes.png`, fullPage: true });
    res.laboratorio.indice_status = await page.evaluate(async () => (await fetch("/data/motor-v2/indice.json")).status);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/inspecao_preview.json`, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ base, falhas: res.falhas, laboratorio: res.laboratorio }, null, 1));
process.exit(res.falhas.length ? 1 : 0);

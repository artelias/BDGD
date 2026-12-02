// NUC-38: capturas do Explorar Ativos para comparação visual antes/depois, nas mesmas resoluções.
// Uso: node scripts/captura-explorar.mjs <base_url> <pasta_saida> [tema=dark|light]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [base, out, tema = "dark"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const PAGINAS = [
  ["transformadores-brasil", "/explorar/?ativo=transformadores"],
  ["transformadores-dist", "/explorar/?ativo=transformadores&escopo=dists&dists=7019"],
  ["subestacoes-brasil", "/explorar/?ativo=subestacoes"],
  ["subestacoes-equip-dist", "/explorar/?ativo=subestacoes&escopo=dists&dists=7019&vis=equipamento"],
  ["conjuntos-dist", "/explorar/?ativo=conjuntos&escopo=dists&dists=7019"],
  ["medidores-brasil", "/explorar/?ativo=medidores"],
];
const TAMANHOS = [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]];
const browser = await chromium.launch();
for (const [tam, viewport] of TAMANHOS) {
  const ctx = await browser.newContext({ viewport, colorScheme: tema, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const [nome, url] of PAGINAS) {
    await page.goto(base + url, { waitUntil: "networkidle", timeout: 120000 });
    await page.getByTestId("conceito-painel").waitFor({ timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${nome}-${tam}.png`, fullPage: false });
    console.log(`${out}/${nome}-${tam}.png`);
  }
  await ctx.close();
}
await browser.close();

// NUC-46/47 — medição de desempenho ANTES/DEPOIS (mesmo roteiro, mesma rede simulada). Sem dependência nova: Playwright + CDP.
// Uso: node scripts/medir-desempenho.mjs <base_url> <saida.json> [rotulo]
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const [base, saida, rotulo = "medicao"] = process.argv.slice(2);
// 4G (perfil "Fast 4G" do DevTools): 9 Mbps down, 1,5 Mbps up, 60 ms RTT
const REDE = { offline: false, latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 };
const PERFIS = [
  { nome: "desktop", viewport: { width: 1440, height: 900 }, cpu: 1 },
  { nome: "celular-intermediario", viewport: { width: 390, height: 844 }, cpu: 4, mobile: true },
];
// cada cenário: URL e o seletor que indica o resultado pronto para o usuário
const CENARIOS = [
  { id: "abrir-explorar-brasil", url: "/explorar/?ativo=transformadores", pronto: '[data-testid="valor-recorte"]' },
  { id: "municipio-brasil", url: "/explorar/?ativo=transformadores&u_mun=1302603", pronto: '[data-testid="valor-recorte"]' },
  { id: "analisar-por-subestacao-brasil", url: "/explorar/?ativo=transformadores&por=sub", pronto: '[data-testid="tabela-categorias"] tbody tr:nth-child(10)' },
  { id: "top10-menores-subestacao", url: "/explorar/?ativo=transformadores&por=sub&rk=menores", pronto: '[data-testid="tabela-categorias"] tbody tr:nth-child(10)' },
  { id: "inventario-nacional-subestacoes", url: "/explorar/?ativo=subestacoes&vis=equipamento", pronto: '[data-testid="inv-tabela"] tbody tr:nth-child(20)' },
  { id: "medidores-por-municipio-brasil", url: "/explorar/?ativo=medidores&por=municipio", pronto: '[data-testid="tabela-categorias"] tbody tr:nth-child(10)' },
  { id: "matriz", url: "/matriz/", pronto: '[data-testid^="total-"]' },
];

const browser = await chromium.launch();
const resultados = [];
for (const p of PERFIS) {
  for (const c of CENARIOS) {
    const ctx = await browser.newContext({ viewport: p.viewport, isMobile: !!p.mobile, hasTouch: !!p.mobile, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", REDE);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
    await cdp.send("Performance.enable");
    const reqs = new Map(); let bytes = 0, json = 0, jsonBytes = 0;
    cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, e.response.url));
    cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; const u = reqs.get(e.requestId) ?? ""; if (/\.json(\?|$)/.test(u)) { json++; jsonBytes += e.encodedDataLength; } });
    const t0 = Date.now();
    let ok = true, erro = null;
    try {
      await page.goto(base + c.url, { waitUntil: "commit", timeout: 180_000 });
      await page.waitForSelector(c.pronto, { timeout: 180_000 });
    } catch (e) { ok = false; erro = String(e).slice(0, 160); }
    const ms = Date.now() - t0;
    await page.waitForTimeout(1000);
    const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    resultados.push({ rotulo, perfil: p.nome, cenario: c.id, ok, erro, ms_ate_resultado: ms, requisicoes: reqs.size, json_carregados: json,
      mb_transferidos: +(bytes / 1048576).toFixed(2), mb_json: +(jsonBytes / 1048576).toFixed(2),
      cpu_script_s: +(m.ScriptDuration ?? 0).toFixed(2), cpu_tarefas_s: +(m.TaskDuration ?? 0).toFixed(2), heap_js_mb: +((m.JSHeapUsedSize ?? 0) / 1048576).toFixed(1) });
    console.log(JSON.stringify(resultados.at(-1)));
    await ctx.close();
  }
}
await browser.close();
writeFileSync(saida, JSON.stringify({ rotulo, base, rede: "4G simulada (9/1,5 Mbps, 60 ms)", gerado: new Date().toISOString(), resultados }, null, 1));

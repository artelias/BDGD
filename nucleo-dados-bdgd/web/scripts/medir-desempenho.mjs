// NUC-46/47 — medição de desempenho ANTES/DEPOIS (mesmo roteiro, mesma rede simulada). Sem dependência nova: Playwright + CDP.
// Uso: node scripts/medir-desempenho.mjs <base_url> <saida.json> [rotulo]
//   REPETICOES=n (padrão 3): cada cenário é aberto n vezes a frio (contexto novo, cache desligado); o resumo usa a MEDIANA.
//   CENARIOS=a,b (opcional): só os cenários pedidos.  DETALHE=1: grava a lista de JSONs (URL e bytes) de cada abertura.
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const [base, saida, rotulo = "medicao"] = process.argv.slice(2);
const REPETICOES = Number(process.env.REPETICOES ?? 3) || 3;
const DETALHE = process.env.DETALHE === "1";
// 4G (perfil "Fast 4G" do DevTools): 9 Mbps down, 1,5 Mbps up, 60 ms RTT
const REDE = { offline: false, latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 };
const PERFIS = [
  { nome: "desktop", viewport: { width: 1440, height: 900 }, cpu: 1 },
  { nome: "celular-intermediario", viewport: { width: 390, height: 844 }, cpu: 4, mobile: true },
];
const TAB10 = '[data-testid="tabela-categorias"] tbody tr:nth-child(10)';
// cada cenário: URL e o seletor que indica o resultado pronto para o usuário
const TODOS = [
  { id: "abrir-explorar-brasil", url: "/explorar/?ativo=transformadores", pronto: '[data-testid="valor-recorte"]' },
  { id: "municipio-brasil", url: "/explorar/?ativo=transformadores&u_mun=1302603", pronto: '[data-testid="valor-recorte"]' },
  { id: "analisar-por-subestacao-brasil", url: "/explorar/?ativo=transformadores&por=sub", pronto: TAB10 },
  { id: "top10-menores-subestacao", url: "/explorar/?ativo=transformadores&por=sub&rk=menores", pronto: TAB10 },
  { id: "analisar-por-alimentador-brasil", url: "/explorar/?ativo=transformadores&por=ctmt", pronto: TAB10 },
  { id: "analisar-por-conjunto-brasil", url: "/explorar/?ativo=transformadores&por=conj", pronto: TAB10 },
  { id: "urbana-por-subestacao-brasil", url: "/explorar/?ativo=transformadores&por=sub&u_area=UB", pronto: TAB10 },
  { id: "grupo-energisa-por-subestacao", url: "/explorar/?ativo=transformadores&por=sub&escopo=grupo:energisa", pronto: TAB10 },
  { id: "inventario-nacional-subestacoes", url: "/explorar/?ativo=subestacoes&vis=equipamento", pronto: '[data-testid="inv-tabela"] tbody tr:nth-child(20)' },
  { id: "medidores-por-municipio-brasil", url: "/explorar/?ativo=medidores&por=municipio", pronto: TAB10 },
  { id: "medidores-por-subestacao-brasil", url: "/explorar/?ativo=medidores&por=sub", pronto: TAB10 },
  { id: "matriz", url: "/matriz/", pronto: '[data-testid^="total-"]' },
  // Explorar Infraestrutura (03/12): rankings por indicador do cartão Todos e o detalhe por equipamento
  { id: "alimentadores-brasil-todos", url: "/explorar/?ativo=alimentadores", pronto: '[data-testid="valor-recorte"]' },
  { id: "indicador-alimentadores-brasil", url: "/explorar/?ativo=alimentadores&ind=consumidores_por_km_mt", pronto: '[data-testid="ind-tabela"] tbody tr:nth-child(10)' },
  { id: "indicador-subestacoes-brasil", url: "/explorar/?ativo=subestacoes&ind=consumidores_por_alimentador&ind_rk=menores", pronto: '[data-testid="ind-tabela"] tbody tr:nth-child(10)' },
  { id: "indicador-conjuntos-brasil", url: "/explorar/?ativo=conjuntos&ind=consumidores_por_km2", pronto: '[data-testid="ind-tabela"] tbody tr:nth-child(10)' },
  // candidata v3: Confiabilidade (abertura e nova aba Grupos comparáveis)
  { id: "confiabilidade-brasil", url: "/confiabilidade/", pronto: '[data-testid="conf-brasil-comparaveis"]' },
  { id: "investimentos-visao", url: "/investimentos/", pronto: '[data-testid="cobertura-nacional-resumo"]' },
  { id: "patrimonial-panorama", url: "/inteligencia-patrimonial/", pronto: '[data-testid="carteira-tabela"] tbody tr:nth-child(21)' },
  { id: "confiabilidade-comparar-evolucao", url: "/confiabilidade/?aba=comparar&ano=2025&a=6600-13685&bref=ideal", pronto: '[data-testid="conf-evolucao-tabela"] tbody tr' },
  { id: "confiabilidade-fatores", url: "/confiabilidade/?aba=fatores", pronto: '[data-testid="hc-tabela"] tbody tr' },
  { id: "confiabilidade-grupos", url: "/confiabilidade/?aba=grupos&ano=2025", pronto: '[data-testid="gc-tabela"] tbody tr:nth-child(10)' },
  { id: "inventario-nacional-alimentadores", url: "/explorar/?ativo=alimentadores&vis=equipamento", pronto: '[data-testid="inv-tabela"] tbody tr:nth-child(20)' },
];
const pedidos = (process.env.CENARIOS ?? "").split(",").filter(Boolean);
const CENARIOS = pedidos.length ? TODOS.filter((c) => pedidos.includes(c.id)) : TODOS;

const mediana = (xs) => { const a = [...xs].sort((x, y) => x - y); const n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
const r2 = (x) => +x.toFixed(2);

async function abrir(browser, p, c) {
  const ctx = await browser.newContext({ viewport: p.viewport, isMobile: !!p.mobile, hasTouch: !!p.mobile, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", REDE);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
  await cdp.send("Performance.enable");
  const reqs = new Map(), inicio = new Map(); let bytes = 0, json = 0, jsonBytes = 0, maior = 0, t0j = Infinity, t1j = 0;
  const lista = [];
  cdp.on("Network.requestWillBeSent", (e) => inicio.set(e.requestId, e.timestamp));
  cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, e.response.url));
  cdp.on("Network.loadingFinished", (e) => {
    bytes += e.encodedDataLength;
    const u = reqs.get(e.requestId) ?? "";
    if (/\.json(\?|$)/.test(u)) {
      json++; jsonBytes += e.encodedDataLength; maior = Math.max(maior, e.encodedDataLength);
      t0j = Math.min(t0j, inicio.get(e.requestId) ?? e.timestamp); t1j = Math.max(t1j, e.timestamp);
      if (DETALHE) lista.push([u.replace(/^https?:\/\/[^/]+/, ""), e.encodedDataLength]);
    }
  });
  const t0 = Date.now();
  let ok = true, erro = null;
  try {
    await page.goto(base + c.url, { waitUntil: "commit", timeout: 180_000 });
    await page.waitForSelector(c.pronto, { timeout: 180_000 });
  } catch (e) { ok = false; erro = String(e).slice(0, 160); }
  const ms = Date.now() - t0;
  await page.waitForTimeout(1000);
  const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  await ctx.close();
  return { ok, erro, ms_ate_resultado: ms, requisicoes: reqs.size, json_carregados: json,
    mb_transferidos: r2(bytes / 1048576), mb_json: r2(jsonBytes / 1048576), maior_json_mb: r2(maior / 1048576),
    rede_json_s: json ? r2(t1j - t0j) : 0,
    cpu_script_s: r2(m.ScriptDuration ?? 0), cpu_tarefas_s: r2(m.TaskDuration ?? 0),
    render_s: r2((m.LayoutDuration ?? 0) + (m.RecalcStyleDuration ?? 0)), heap_js_mb: +((m.JSHeapUsedSize ?? 0) / 1048576).toFixed(1),
    ...(DETALHE ? { jsons: lista } : {}) };
}

const browser = await chromium.launch();
const resultados = [];
const CAMPOS = ["ms_ate_resultado", "requisicoes", "json_carregados", "mb_transferidos", "mb_json", "maior_json_mb", "rede_json_s", "cpu_script_s", "cpu_tarefas_s", "render_s", "heap_js_mb"];
for (const p of PERFIS) {
  for (const c of CENARIOS) {
    const runs = [];
    for (let i = 0; i < REPETICOES; i++) runs.push(await abrir(browser, p, c));
    const med = Object.fromEntries(CAMPOS.map((k) => [k, r2(mediana(runs.map((r) => r[k])))]));
    resultados.push({ rotulo, perfil: p.nome, cenario: c.id, ok: runs.every((r) => r.ok), erro: runs.find((r) => r.erro)?.erro ?? null, repeticoes: REPETICOES, ...med, execucoes: runs });
    console.log(JSON.stringify({ perfil: p.nome, cenario: c.id, ok: runs.every((r) => r.ok), ...med }));
  }
}
await browser.close();
writeFileSync(saida, JSON.stringify({ rotulo, base, rede: "4G simulada (9/1,5 Mbps, 60 ms), cache desligado, abertura a frio", repeticoes: REPETICOES, gerado: new Date().toISOString(), resultados }, null, 1));

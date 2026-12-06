// Missão master (06/12/2026) — diagnóstico de desempenho de TODAS as telas, desktop e celular, antes/depois.
// Sem dependência nova: Playwright + CDP + servidor estático próprio com compressão Brotli/gzip (como a CDN da Vercel).
//
// Uso: node scripts/medir-missao.mjs <pasta out> <saida.json> [rotulo]
//   REPETICOES=n (padrão 3) · CENARIOS=a,b · PERFIS=desktop,celular · PORTA=3299
//   COMPARAR=<pasta out B>:<saida B.json>:<rotulo B> — A/B INTERCALADO: cada repetição abre o build A e logo depois o build B (mesma
//   condição da máquina para os dois; sem isso, a deriva entre execuções separadas chega a ±15% no celular).
//
// Por abertura (contexto novo, cache HTTP desligado, rede 4G simulada):
//   ms_ate_resultado — do goto até o seletor que indica o resultado pronto para o usuário;
//   lcp_ms           — Largest Contentful Paint (PerformanceObserver, buffered);
//   tbt_ms           — Σ (long task − 50 ms) até o resultado: bloqueio da thread principal (proxy de responsividade/INP);
//   requisicoes, mb_transferidos (comprimido), mb_descomprimido, json_carregados, mb_json (comprimido), heap_js_mb, cpu_script_s.
// Troca de filtro (cenários com `troca`): na MESMA página já carregada, navegação do cliente para outra URL
// (window.next.router.push) com cache aquecido; mede até o seletor do novo resultado.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { brotliCompressSync, gzipSync, constants as Z } from "node:zlib";
import { extname, join, normalize, resolve, sep } from "node:path";
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const [pasta = "out", saida = "medicao.json", rotulo = "medicao"] = process.argv.slice(2);
const REPETICOES = Number(process.env.REPETICOES ?? 3) || 3;
const PORTA = Number(process.env.PORTA ?? 3299);
const BASE = `http://127.0.0.1:${PORTA}`;

// ---------- servidor estático com compressão (cache em memória) ----------
const raiz = resolve(pasta);
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".gz": "application/gzip", ".geojson": "application/geo+json", ".csv": "text/csv; charset=utf-8",
  ".webmanifest": "application/manifest+json", ".pbf": "application/x-protobuf", ".wasm": "application/wasm" };
const COMPRIMIVEL = new Set([".html", ".js", ".css", ".json", ".txt", ".svg", ".geojson", ".csv", ".webmanifest"]);
const cache = new Map();
async function localizar(raiz, caminho) {
  const alvo = resolve(join(raiz, normalize(decodeURIComponent(caminho))));
  if (alvo !== raiz && !alvo.startsWith(raiz + sep)) return null;
  try { const st = await stat(alvo); return st.isDirectory() ? localizar(raiz, join(caminho, "index.html")) : alvo; } catch { return null; }
}
function servidorDe(raiz, BASE) { return createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  let arq = await localizar(raiz, url.pathname);
  let status = 200;
  if (!arq) { arq = join(raiz, "404.html"); status = 404; }
  const ext = extname(arq);
  const ae = String(req.headers["accept-encoding"] ?? "");
  const enc = COMPRIMIVEL.has(ext) ? (ae.includes("br") ? "br" : ae.includes("gzip") ? "gzip" : null) : null;
  const chave = `${arq}|${enc}`;
  let corpo = cache.get(chave);
  if (!corpo) {
    const bruto = await readFile(arq);
    corpo = enc === "br" ? brotliCompressSync(bruto, { params: { [Z.BROTLI_PARAM_QUALITY]: 5 } }) : enc === "gzip" ? gzipSync(bruto, { level: 6 }) : bruto;
    cache.set(chave, corpo);
  }
  const cc = url.pathname.startsWith("/_next/static/") ? "public, max-age=31536000, immutable"
    : url.pathname.startsWith("/data/") ? "public, max-age=3600, stale-while-revalidate=86400" : "public, max-age=0, must-revalidate";
  res.writeHead(status, { "content-type": TIPOS[ext] ?? "application/octet-stream", "cache-control": cc, ...(enc ? { "content-encoding": enc, vary: "accept-encoding" } : {}) });
  res.end(corpo);
}); }
const B2 = (process.env.COMPARAR ?? "").split(":");
const builds = [{ raiz, base: BASE, saida, rotulo, res: [] }];
if (B2[0]) builds.push({ raiz: resolve(B2[0]), base: `http://127.0.0.1:${PORTA + 1}`, saida: B2[1], rotulo: B2[2] ?? "B", res: [] });
const servidores = builds.map((b, i) => servidorDe(b.raiz, b.base));
await Promise.all(servidores.map((sv, i) => new Promise((ok) => sv.listen(PORTA + i, "127.0.0.1", ok))));

// ---------- perfis e cenários ----------
const REDE = { offline: false, latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 };
const TODOS_PERFIS = [
  { nome: "desktop", viewport: { width: 1440, height: 900 }, cpu: 1 },
  { nome: "celular", viewport: { width: 390, height: 844 }, cpu: 4, mobile: true },
];
const pf = (process.env.PERFIS ?? "").split(",").filter(Boolean);
const PERFIS = pf.length ? TODOS_PERFIS.filter((p) => pf.includes(p.nome)) : TODOS_PERFIS;
const TAB10 = '[data-testid="tabela-categorias"] tbody tr:nth-child(10)';
const VALOR = '[data-testid="valor-recorte"]';
const TODOS = [
  { id: "panorama-brasil", url: "/", pronto: '[data-testid="ranking-list"] li' },
  { id: "panorama-grupo", url: "/?grupo=energisa", pronto: '[data-testid="ranking-list"] li' },
  { id: "panorama-dist", url: "/?dist=26", pronto: '[data-testid="dist-title"]' },
  { id: "explorar-brasil", url: "/explorar/?ativo=transformadores", pronto: VALOR,
    troca: { url: "/explorar/?ativo=transformadores&escopo=grupo:energisa", pronto: VALOR, muda: VALOR } },
  { id: "explorar-grupo", url: "/explorar/?ativo=transformadores&escopo=grupo:energisa", pronto: VALOR },
  { id: "explorar-dist", url: "/explorar/?ativo=transformadores&escopo=dist:6600", pronto: VALOR },
  { id: "explorar-por-sub-brasil", url: "/explorar/?ativo=transformadores&por=sub", pronto: TAB10 },
  { id: "explorar-por-ctmt-brasil", url: "/explorar/?ativo=transformadores&por=ctmt", pronto: TAB10 },
  { id: "explorar-epb-mun-sub-por-ctmt", url: "/explorar/?ativo=trafo_dist&escopo=dist:6600&u_mun=2507507&por=ctmt", pronto: '[data-testid="tabela-categorias"] tbody tr' },
  { id: "explorar-inventario-sub-brasil", url: "/explorar/?ativo=subestacoes&vis=equipamento", pronto: '[data-testid="inv-tabela"] tbody tr:nth-child(20)' },
  { id: "explorar-indicador-conj", url: "/explorar/?ativo=conjuntos&ind=consumidores_por_km2", pronto: '[data-testid="ind-tabela"] tbody tr:nth-child(10)' },
  { id: "matriz-brasil", url: "/matriz/", pronto: '[data-testid^="total-"]' },
  { id: "matriz-filtro-sub", url: "/matriz/?dists=26&ativos=trafo_dist&u_sub=26:100535423", pronto: '[data-testid^="total-"]' },
  { id: "comparador-grupos", url: "/comparar/?a=grupo:energisa&b=grupo:equatorial", pronto: '[data-testid="comparar-tabela"] tbody tr' },
  { id: "comparador-dists", url: "/comparar/?a=dist:6600&b=dist:390", pronto: '[data-testid="comparar-tabela"] tbody tr' },
  { id: "evolucao", url: "/evolucao/?ativo=consumidores", pronto: '[data-testid="evo-tabela"] tbody tr' },
  { id: "confiabilidade", url: "/confiabilidade/", pronto: '[data-testid="conf-brasil-comparaveis"]' },
  { id: "confiabilidade-grupos", url: "/confiabilidade/?aba=grupos&ano=2025", pronto: '[data-testid="gc-tabela"] tbody tr:nth-child(10)' },
  { id: "previsoes", url: "/previsoes/", pronto: '[data-testid="motor-v2-tabela"] tbody tr' },
  { id: "publicacoes-catalogo", url: "/auditoria-publicacoes/", pronto: '[data-testid="auditoria-publicacoes"] tbody tr' },
];
const pedidos = (process.env.CENARIOS ?? "").split(",").filter(Boolean);
const CENARIOS = pedidos.length ? TODOS.filter((c) => pedidos.includes(c.id)) : TODOS;

const mediana = (xs) => { const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); const n = a.length; if (!n) return null; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
const r2 = (x) => (x == null ? null : +x.toFixed(2));

const OBS = () => {
  window.__perf = { lcp: 0, longs: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp = Math.max(window.__perf.lcp, e.startTime); }).observe({ type: "largest-contentful-paint", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.longs.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch {}
};

async function abrir(browser, p, c, BASE) {
  const ctx = await browser.newContext({ viewport: p.viewport, isMobile: !!p.mobile, hasTouch: !!p.mobile, deviceScaleFactor: 1 });
  await ctx.addInitScript(OBS);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", REDE);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
  await cdp.send("Performance.enable");
  const urls = new Map(); let bytes = 0, bruto = 0, json = 0, jsonBytes = 0, nreq = 0;
  cdp.on("Network.requestWillBeSent", () => { nreq++; });
  cdp.on("Network.responseReceived", (e) => urls.set(e.requestId, e.response.url));
  cdp.on("Network.dataReceived", (e) => { bruto += e.dataLength; });
  cdp.on("Network.loadingFinished", (e) => {
    bytes += e.encodedDataLength;
    if (/\.json(\?|$)/.test(urls.get(e.requestId) ?? "")) { json++; jsonBytes += e.encodedDataLength; }
  });
  const t0 = Date.now();
  let ok = true, erro = null;
  try {
    await page.goto(BASE + c.url, { waitUntil: "commit", timeout: 180_000 });
    await page.waitForSelector(c.pronto, { timeout: 180_000 });
  } catch (e) { ok = false; erro = String(e).slice(0, 200); }
  const ms = Date.now() - t0;
  const fim = await page.evaluate(() => performance.now()).catch(() => 0);
  await page.waitForTimeout(800);
  const pv = await page.evaluate(() => window.__perf).catch(() => ({ lcp: 0, longs: [] }));
  const tbt = pv.longs.filter(([s]) => s <= fim).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
  const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const r = { ok, erro, ms_ate_resultado: ms, lcp_ms: Math.round(pv.lcp), tbt_ms: Math.round(tbt), requisicoes: nreq, json_carregados: json,
    mb_transferidos: r2(bytes / 1048576), mb_descomprimido: r2(bruto / 1048576), mb_json: r2(jsonBytes / 1048576),
    cpu_script_s: r2(m.ScriptDuration ?? 0), heap_js_mb: +((m.JSHeapUsedSize ?? 0) / 1048576).toFixed(1) };
  // troca de filtro com cache aquecido, na mesma página (navegação do cliente)
  if (ok && c.troca) {
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
    const antes = await page.locator(c.troca.muda).first().innerText().catch(() => "");
    const n0 = nreq;
    const t1 = Date.now();
    const via = await page.evaluate((u) => { const rt = window.next?.router; if (rt?.push) { rt.push(u); return "router"; } history.pushState(null, "", u); dispatchEvent(new PopStateEvent("popstate")); return "history"; }, c.troca.url);
    try {
      await page.waitForFunction(([sel, a]) => { const el = document.querySelector(sel); return el && el.textContent && el.textContent !== a; }, [c.troca.muda, antes], { timeout: 60_000 });
      r.troca_ms = Date.now() - t1; r.troca_via = via; r.troca_requisicoes = nreq - n0;
    } catch (e) { r.troca_ms = null; r.troca_erro = String(e).slice(0, 120); r.troca_via = via; }
  }
  await ctx.close();
  return r;
}

const CAMPOS = ["ms_ate_resultado", "lcp_ms", "tbt_ms", "requisicoes", "json_carregados", "mb_transferidos", "mb_descomprimido", "mb_json", "cpu_script_s", "heap_js_mb", "troca_ms", "troca_requisicoes"];
const browser = await chromium.launch(process.env.CI ? { channel: "chrome" } : {});
try {
  for (const p of PERFIS) {
    for (const c of CENARIOS) {
      const runs = builds.map(() => []);
      for (let i = 0; i < REPETICOES; i++) for (let k = 0; k < builds.length; k++) runs[k].push(await abrir(browser, p, c, builds[k].base));
      builds.forEach((b, k) => {
        const med = Object.fromEntries(CAMPOS.map((x) => [x, r2(mediana(runs[k].map((r) => r[x])))]).filter(([, v]) => v != null));
        const linha = { rotulo: b.rotulo, perfil: p.nome, cenario: c.id, url: c.url, ok: runs[k].every((r) => r.ok), erro: runs[k].find((r) => r.erro)?.erro ?? null, repeticoes: REPETICOES, ...med, execucoes: runs[k] };
        b.res.push(linha);
        const { execucoes, ...resumo } = linha; void execucoes;
        console.log(JSON.stringify(resumo));
      });
    }
  }
} finally {
  await browser.close();
  servidores.forEach((sv) => sv.close());
}
for (const b of builds)
  writeFileSync(b.saida, JSON.stringify({ rotulo: b.rotulo, pasta: b.raiz, rede: "4G simulada (9/1,5 Mbps, 60 ms RTT), cache desligado, abertura a frio; Brotli q5 no servidor", intercalado: builds.length > 1, repeticoes: REPETICOES, gerado: new Date().toISOString(), resultados: b.res }, null, 1));

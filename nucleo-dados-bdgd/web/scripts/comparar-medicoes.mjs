// Tabela antes × depois a partir de dois (ou mais) JSON do medir-missao.mjs: node scripts/comparar-medicoes.mjs antes.json depois.json [antes-extra.json ...]
// Os arquivos extras de "antes" substituem cenários do primeiro (ex.: cenário remedido com seletor corrigido).
import { readFileSync } from "node:fs";

const [a, d, ...extras] = process.argv.slice(2);
const ler = (f) => JSON.parse(readFileSync(f, "utf8")).resultados;
const chave = (r) => `${r.perfil}|${r.cenario}`;
const antes = new Map(ler(a).map((r) => [chave(r), r]));
for (const e of extras) for (const r of ler(e)) antes.set(chave(r), r);
const depois = ler(d);
const s = (x, n = 2) => (x == null ? "—" : (+x).toFixed(n).replace(".", ","));
const pct = (x, y) => (x && y != null ? `${(((x - y) / x) * 100).toFixed(0)}%` : "—");
for (const perfil of ["desktop", "celular"]) {
  console.log(`\n### ${perfil === "desktop" ? "Desktop (1440×900, CPU 1×)" : "Celular (390×844, CPU 4× mais lenta)"}\n`);
  console.log("| Tela | Tempo antes (s) | Tempo depois (s) | Melhoria | LCP antes → depois (s) | Bloqueio da thread antes → depois (ms) | MB antes | MB depois | Requisições antes → depois | ok |");
  console.log("|---|---:|---:|---:|---|---|---:|---:|---|---|");
  for (const r of depois.filter((x) => x.perfil === perfil)) {
    const b = antes.get(chave(r));
    if (!b) continue;
    console.log(`| ${r.cenario} | ${s(b.ms_ate_resultado / 1000)} | ${s(r.ms_ate_resultado / 1000)} | ${pct(b.ms_ate_resultado, r.ms_ate_resultado)} | ${s(b.lcp_ms / 1000)} → ${s(r.lcp_ms / 1000)} | ${s(b.tbt_ms, 0)} → ${s(r.tbt_ms, 0)} | ${s(b.mb_transferidos)} | ${s(r.mb_transferidos)} | ${b.requisicoes} → ${r.requisicoes} | ${b.ok && r.ok ? "sim" : "NÃO"} |`);
  }
}

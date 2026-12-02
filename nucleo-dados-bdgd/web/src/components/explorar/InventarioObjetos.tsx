"use client";
import { ArrowDown, Download, Info, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { downloadText, EmptyState, LoadingBlock, useToast } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { displayName, type Dataset } from "@/lib/dataset";
import { useInventario } from "@/lib/data-context";
import { fmt } from "@/lib/format";
import { useQueryState } from "@/lib/url-state";
import { niveisAtivos, ROTULO_UNIVERSAL, selecaoPorDist, UNIVERSAL_VAZIO, type FiltroUniversal } from "@/lib/filtros-universais";
import s from "./explorar.module.css";

export type Tipo = "sub" | "ctmt" | "ctat" | "conj";
export const TITULO: Record<Tipo, string> = { sub: "Subestações", ctmt: "Alimentadores", ctat: "Circuitos de alta tensão", conj: "Conjuntos" };
const SINGULAR: Record<Tipo, string> = { sub: "subestação", ctmt: "alimentador", ctat: "circuito", conj: "conjunto" };
/** rótulo, unidade e casas: contagens por vínculo oficial deduplicado (equipamento -> instalação -> objeto) */
export const METRICAS: Array<[string, string, "itens" | "km" | "kVA"]> = [
  ["consumidores", "Unidades consumidoras ativas", "itens"], ["alimentadores", "Alimentadores", "itens"], ["subestacoes", "Subestações que atendem", "itens"],
  ["trafo_dist", "Transformadores de distribuição", "itens"], ["trafo_dist_kva", "Potência dos transformadores de distribuição", "kVA"], ["trafo_forca", "Transformadores de força", "itens"],
  ["rede_mt_km", "Rede de média tensão", "km"], ["rede_bt_km", "Rede de baixa tensão", "km"], ["rede_at_km", "Rede de alta tensão", "km"], ["ramais_km", "Ramais de ligação", "km"],
  ["chaves", "Chaves", "itens"], ["religadores", "Religadores", "itens"], ["disjuntores", "Disjuntores", "itens"], ["reguladores", "Reguladores", "itens"],
  ["bancos_capacitores", "Bancos de capacitores", "itens"], ["iluminacao", "Pontos de iluminação pública", "itens"], ["geradores", "Geradores ativos", "itens"],
  ["barramentos", "Barramentos", "itens"], ["bays", "Bays", "itens"],
];
export const ESPECIAL: Record<string, string> = { SEM_VINCULO: "Código sem cadastro correspondente", SEM_CODIGO: "Sem código informado", NA: "Sem o campo de vínculo" };
const COLUNAS: Record<Tipo, string[]> = {
  sub: ["alimentadores", "consumidores", "trafo_dist", "trafo_forca", "religadores", "chaves", "rede_mt_km"],
  ctmt: ["consumidores", "trafo_dist", "rede_mt_km", "rede_bt_km", "religadores", "chaves", "reguladores"],
  ctat: ["rede_at_km", "consumidores", "geradores"],
  conj: ["consumidores", "subestacoes", "alimentadores", "trafo_dist", "rede_mt_km", "rede_bt_km", "religadores"],
};
/** NUC-34: além das colunas de referência (na ordem acima), todas as demais medidas que o inventário publica para o objeto. */
const colunasDe = (tipo: Tipo, cols: string[]) => [...COLUNAS[tipo], ...METRICAS.map(([c]) => c).filter((c) => !COLUNAS[tipo].includes(c))].filter((c) => cols.includes(c));
const medidaDe = (un: string) => (un === "km" ? "extensao_km" : un === "kVA" ? "potencia_kva" : "quantidade") as "extensao_km" | "potencia_kva" | "quantidade";
/** Codex R4 #2: contagens de códigos DISTINTOS por objeto que se repetem entre objetos (um alimentador atende vários conjuntos):
 *  a soma entre linhas não é a contagem da distribuidora; total e participação ficam N/D com motivo. */
const NAO_ADITIVAS: Partial<Record<Tipo, Set<string>>> = { conj: new Set(["subestacoes", "alimentadores"]) };
const MOTIVO_NAO_ADITIVA = "não aditivo: o mesmo código aparece em vários conjuntos";
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Como o recorte universal se aplica à lista de objetos: pelo próprio código (mesmo nível) ou pelo campo SUB do próprio alimentador. */
type RecorteLista = { chaves?: Map<number, Set<string>>; subs?: Map<number, Set<string>>; bloqueio?: string; nota?: string } | null;
export function recorteLista(tipo: Tipo, u: FiltroUniversal): RecorteLista {
  const niveis = niveisAtivos(u);
  if (u.area.length || u.municipio.length) return { bloqueio: `A lista de ${TITULO[tipo].toLowerCase()} não tem município nem localização publicados; remova o recorte territorial para listá-los.` };
  if (!niveis.length) return null;
  if (niveis.length > 1) return { bloqueio: "Cruzamento entre níveis de infraestrutura sem fonte exata no pacote." };
  const n = niveis[0];
  if (n === tipo) return { chaves: selecaoPorDist(u[n]), nota: `Somente ${TITULO[tipo].toLowerCase()} escolhidos no recorte universal.` };
  if (tipo === "ctmt" && n === "sub") return { subs: selecaoPorDist(u.sub), nota: "Alimentadores cujo cadastro (CTMT.SUB) aponta para a subestação escolhida." };
  return { bloqueio: `Sem vínculo publicado entre ${TITULO[tipo].toLowerCase()} e ${ROTULO_UNIVERSAL[n].toLowerCase()}: a lista não é recortada.` };
}

export function InventarioObjetos({ ds, tipo, dists: distsEscopo, u = UNIVERSAL_VAZIO }: { ds: Dataset; tipo: Tipo; dists: number[]; u?: FiltroUniversal }) {
  const [distQ, setDistQ] = useQueryState("inv_dist");
  const rl = recorteLista(tipo, u);
  const donas = rl?.chaves ?? rl?.subs;
  const dists = donas ? distsEscopo.filter((d) => donas.has(d)) : distsEscopo;
  const dist = dists.includes(Number(distQ)) ? Number(distQ) : dists.length === 1 ? dists[0] : null;
  return (
    <section className={s.inv} aria-labelledby="inv-titulo" data-testid="inventario">
      <div className={s.analysisHead}>
        <div>
          <h3 className="headline" id="inv-titulo" style={{ fontSize: "1rem" }}>{TITULO[tipo]} e ativos associados</h3>
          <p className="caption" style={{ marginTop: 2, maxWidth: "70ch", lineHeight: 1.5 }}>Cada {SINGULAR[tipo]} com os ativos ligados a ele pelos vínculos oficiais da BDGD. Equipamentos chegam pela instalação em que estão montados, contados uma única vez.</p>
        </div>
        {dists.length > 1 && (
          <Picker label="Distribuidora" value={dist !== null ? String(dist) : null} compact width={260} testId="inv-dist"
            options={dists.map((d) => ds.dist(d)!).map((d) => ({ value: String(d.dist), label: displayName(d), meta: `DIST ${d.dist}` }))} onChange={(v) => setDistQ(v)} />
        )}
      </div>
      {rl?.bloqueio ? <EmptyState title="Recorte universal não aplicável a esta lista" tone="warn">{rl.bloqueio}</EmptyState>
        : dist === null ? <EmptyState title={`Escolha uma distribuidora`}>A lista de {TITULO[tipo].toLowerCase()} é aberta por distribuidora.</EmptyState>
        : <Tabela ds={ds} tipo={tipo} dist={dist} chaves={rl?.chaves?.get(dist)} subs={rl?.subs?.get(dist)} nota={rl?.nota} />}
    </section>
  );
}

function Tabela({ ds, tipo, dist, chaves, subs, nota }: { ds: Dataset; tipo: Tipo; dist: number; chaves?: Set<string>; subs?: Set<string>; nota?: string }) {
  const toast = useToast();
  const inv = useInventario(dist);
  const [q, setQ] = useState("");
  const [ord, setOrd] = useState<string>(COLUNAS[tipo][0]);
  const [selQ, setSel] = useQueryState("inv");
  // NUC-34 (Conjuntos): comparar um mesmo ativo entre conjuntos; padrão = todos os ativos (tabela multicoluna intacta)
  const [ativoQ, setAtivoQ] = useQueryState("inv_ativo");
  const t = inv.data?.[tipo];
  const subNome = useMemo(() => new Map((inv.data?.sub?.rows ?? []).map((r) => [String(r[0]), String(r[1] ?? "")])), [inv.data]);
  // todas as linhas do recorte (sem a busca textual): base dos denominadores de participação (Codex R4 #3)
  const todas = useMemo(() => {
    if (!t) return [];
    const ci = (c: string) => t.cols.indexOf(c);
    return t.rows.map((r) => ({ chave: String(r[ci("chave")]), nome: String(r[ci("nome")] ?? ""), r, get: (c: string) => (ci(c) >= 0 ? (r[ci(c)] as number | null) : null) }))
      .filter((x) => (!chaves || chaves.has(x.chave)) && (!subs || subs.has(String(x.r[ci("sub")]))));
  }, [t, chaves, subs]);
  const linhas = useMemo(() => {
    if (!t) return [];
    const tt = norm(q.trim());
    const out = todas.filter((x) => !tt || norm(`${x.nome} ${x.chave}`).includes(tt));
    const esp = (x: { chave: string }) => (x.chave in ESPECIAL ? 1 : 0);
    const chaveOrd = tipo === "conj" && ativoQ && t.cols.includes(ativoQ) ? ativoQ : ord;
    out.sort((a, b) => esp(a) - esp(b) || ((b.get(chaveOrd) ?? -1) - (a.get(chaveOrd) ?? -1)) || a.nome.localeCompare(b.nome));
    return out;
  }, [t, todas, q, ord, tipo, ativoQ]);
  if (inv.loading) return <LoadingBlock lines={4} label="Carregando inventário" />;
  if (inv.error || !t) return <EmptyState title="Inventário indisponível" tone="warn">{inv.error ?? `Esta distribuidora não tem ${TITULO[tipo].toLowerCase()} cadastrados.`}</EmptyState>;
  const sel = linhas.find((x) => x.chave === selQ) ?? null;
  const cols = colunasDe(tipo, t.cols);
  const naoAd = NAO_ADITIVAS[tipo] ?? new Set<string>();
  const ativoSel = tipo === "conj" && ativoQ && cols.includes(ativoQ) && !naoAd.has(ativoQ) ? ativoQ : null;
  /* Totalizadores por coluna (NUC-34): somados sobre TODAS as linhas da lista (não só as 400 exibidas), separando os objetos com
   * vínculo dos registros sem código / com código sem cadastro. Cada coluna tem a sua unidade; não existe total geral entre colunas. */
  const reais = linhas.filter((x) => !(x.chave in ESPECIAL));
  const especiais = linhas.filter((x) => x.chave in ESPECIAL);
  const somaCol = (xs: typeof linhas, c: string) => { let v = 0, n = 0; for (const x of xs) { const y = x.get(c); if (typeof y === "number") { v += y; n++; } } return n ? v : null; };
  const totEsp = Object.fromEntries(cols.map((c) => [c, somaCol(especiais, c)]));
  // nulo no inventário = nenhum registro agrupado na chave; se só há registros sem vínculo, o total vinculado é zero comprovado
  const totVin = Object.fromEntries(cols.map((c) => { const v = somaCol(reais, c); return [c, v === null && totEsp[c] !== null ? 0 : v]; }));
  // denominador da participação: mesmo ativo em TODAS as linhas do recorte (com e sem vínculo), independente da busca
  const denPart = ativoSel ? (somaCol(todas, ativoSel) ?? 0) : 0;
  const cob = (c: string) => { const a = totVin[c], b = totEsp[c]; return a !== null && b !== null && a + b > 0 ? a / (a + b) : a !== null && b === null ? 1 : null; };
  const pctTxt = (x: number | null) => (x === null ? "N/D" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
  const meta = (c: string) => METRICAS.find((x) => x[0] === c)!;
  const nomeDe = (x: { chave: string; nome: string }) => ESPECIAL[x.chave] ?? (x.nome || x.chave);
  const exportCSV = () => {
    const nome = `bdgd_2025-12-31_inventario_${tipo}_${dist}.csv`;
    const header = ["data_base", "dist", "codigo", "nome", ...t.cols.filter((c) => !["chave", "nome"].includes(c))];
    const esc = (v: unknown) => { const s2 = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s2) ? `"${s2.replace(/"/g, '""')}"` : s2; };
    downloadText(nome, [header.join(","), ...linhas.map(({ r }) => ["2025-12-31", dist, r[t.cols.indexOf("chave")], r[t.cols.indexOf("nome")], ...t.cols.filter((c) => !["chave", "nome"].includes(c)).map((c) => r[t.cols.indexOf(c)])].map(esc).join(","))].join("\n"));
    toast(`${nome} exportado`);
  };
  return (
    <>
      <div className={s.invTools}>
        <label className={s.searchMini}><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar ${SINGULAR[tipo]} por nome ou código`} aria-label={`Buscar ${SINGULAR[tipo]}`} data-testid="inv-busca" />{q && <button onClick={() => setQ("")} aria-label="Limpar"><X size={13} /></button>}</label>
        <span className="caption" data-testid="inv-contagem">{reais.length} {TITULO[tipo].toLowerCase()}{nota ? ` · ${nota}` : ""}</span>
        {tipo === "conj" && (
          <Picker label="Ativo" value={ativoSel ?? "__todos"} compact width={260} testId="inv-ativo"
            options={[{ value: "__todos", label: "Todos os ativos" }, ...cols.filter((c) => !naoAd.has(c)).map((c) => ({ value: c, label: meta(c)[1], meta: meta(c)[2] }))]} onChange={(v) => setAtivoQ(v === "__todos" ? null : v)} />
        )}
        <span style={{ flex: 1 }} />
        <Button size="sm" onClick={exportCSV} disabled={!linhas.length} data-testid="inv-csv"><Download size={13} /> CSV</Button>
      </div>
      <div className={s.invWrap} tabIndex={0} role="region" aria-label={`Tabela de ${TITULO[tipo].toLowerCase()}`}>
        <table className={s.invTable} data-testid="inv-tabela">
          <thead>
            <tr>
              <th scope="col">{SINGULAR[tipo][0].toUpperCase() + SINGULAR[tipo].slice(1)}</th>
              {tipo === "ctmt" && <th scope="col">Subestação</th>}
              {ativoSel && <th scope="col" data-testid="inv-part-cab">Participação em {meta(ativoSel)[1].toLowerCase()}</th>}
              {cols.map((c) => (
                <th key={c} scope="col" aria-sort={(ativoSel ?? ord) === c ? "descending" : "none"}>
                  <button type="button" onClick={() => { setOrd(c); if (ativoSel) setAtivoQ(null); }}>{(ativoSel ?? ord) === c && <ArrowDown size={11} aria-hidden />}{meta(c)[1]}{meta(c)[2] !== "itens" ? ` (${meta(c)[2]})` : ""}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.slice(0, 400).map((x) => (
              <tr key={x.chave} aria-selected={sel?.chave === x.chave} onClick={() => setSel(sel?.chave === x.chave ? null : x.chave)} tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(sel?.chave === x.chave ? null : x.chave); } }}>
                <td><span className={s.invName} title={nomeDe(x)}>{nomeDe(x)}</span>{!(x.chave in ESPECIAL) && <span className={s.code} style={{ marginLeft: 0 }}>{x.chave}</span>}</td>
                {tipo === "ctmt" && <td style={{ textAlign: "left" }}>{subNome.get(String(x.get("sub") ?? x.r[t.cols.indexOf("sub")])) || <span className="faint">—</span>}</td>}
                {ativoSel && <td>{(() => { const v = x.get(ativoSel); return typeof v === "number" && denPart > 0 ? pctTxt(v / denPart) : <span className="faint">—</span>; })()}</td>}
                {cols.map((c) => <td key={c}>{x.get(c) === null ? <span className="faint" title="nenhum registro vinculado">—</span> : fmt(x.get(c), medidaDe(meta(c)[2]))}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot data-testid="inv-totais">
            <tr>
              <th scope="row">Total de {reais.length} {TITULO[tipo].toLowerCase()} com vínculo</th>
              {tipo === "ctmt" && <td />}
              {ativoSel && <td>{totVin[ativoSel] !== null ? pctTxt(cob(ativoSel)) : "N/D"}</td>}
              {cols.map((c) => <td key={c} data-testid={`inv-total-${c}`} title={naoAd.has(c) ? MOTIVO_NAO_ADITIVA : totVin[c] === null ? "nenhum registro deste ativo na distribuidora" : undefined}>{naoAd.has(c) ? <>N/D<span className="sr-only">: {MOTIVO_NAO_ADITIVA}</span></> : totVin[c] === null ? "N/D" : fmt(totVin[c], medidaDe(meta(c)[2]))}</td>)}
            </tr>
            {especiais.length > 0 && (
              <tr>
                <th scope="row">Sem vínculo identificável ({especiais.map((x) => ESPECIAL[x.chave].toLowerCase()).join("; ")})</th>
                {tipo === "ctmt" && <td />}
                {ativoSel && <td />}
                {cols.map((c) => <td key={c} data-testid={`inv-semvinculo-${c}`}>{naoAd.has(c) || totEsp[c] === null ? <span className="faint">—</span> : fmt(totEsp[c], medidaDe(meta(c)[2]))}</td>)}
              </tr>
            )}
            <tr>
              <th scope="row">Cobertura do vínculo</th>
              {tipo === "ctmt" && <td />}
              {ativoSel && <td />}
              {cols.map((c) => <td key={c} data-testid={`inv-cobertura-${c}`}>{naoAd.has(c) ? "N/D" : pctTxt(cob(c))}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
      {linhas.length > 400 && <p className="caption" style={{ marginTop: 6 }} data-testid="inv-truncado">Mostrando as 400 primeiras linhas pela ordenação, de {linhas.length}; os totais acima somam a lista completa. Use a busca ou o CSV para ver todas.</p>}
      <p className={s.note} data-testid="inv-nota-totais"><Info size={13} aria-hidden /><span>Totais por coluna, cada um na sua unidade (não há total geral entre colunas){q ? ", somando só as linhas da busca" : ""}. “Sem vínculo identificável” reúne registros sem código informado ou com código sem cadastro correspondente, que não são atribuídos a {TITULO[tipo].toLowerCase()} existentes; “—” indica nenhum registro vinculado ao objeto; N/D no total, nenhum registro do ativo na distribuidora.{naoAd.size ? ` ${[...naoAd].filter((c) => cols.includes(c)).map((c) => meta(c)[1]).join(" e ")}: contagem distinta por ${SINGULAR[tipo]}, ${MOTIVO_NAO_ADITIVA}; sem total nem participação.` : ""}{ativoSel ? ` Participação: ${meta(ativoSel)[1].toLowerCase()} do ${SINGULAR[tipo]} ÷ total do mesmo ativo na distribuidora (com e sem vínculo), independente da busca.` : ""}</span></p>
      {sel && (
        <div className={s.detail} data-testid="inv-detalhe" aria-live="polite">
          <div className="headline" style={{ fontSize: "1rem" }}>{nomeDe(sel)} {!(sel.chave in ESPECIAL) && <span className={s.code}>{sel.chave}</span>}</div>
          {tipo === "ctmt" && <div className="caption">Subestação: {subNome.get(String(sel.get("sub") ?? sel.r[t.cols.indexOf("sub")])) || "—"} · Tensão: {String(sel.r[t.cols.indexOf("ten_nom")] ?? "—")}</div>}
          {tipo === "ctat" && <div className="caption">Tensão: {String(sel.r[t.cols.indexOf("ten_nom")] ?? "—")}</div>}
          {tipo === "sub" && t.cols.includes("pos") && <div className="caption">Propriedade: {String(sel.r[t.cols.indexOf("pos")] ?? "—")}</div>}
          <div className={s.detailGrid}>
            {METRICAS.filter(([c]) => t.cols.includes(c)).map(([c, label, un]) => (
              <div key={c} className={s.detailItem}>
                <div className={s.detailLabel}>{label}</div>
                <div className={s.detailValue}>{fmt(sel.get(c), un === "km" ? "extensao_km" : un === "kVA" ? "potencia_kva" : "quantidade")}{un !== "itens" && <span className="caption"> {un}</span>}</div>
              </div>
            ))}
          </div>
          <p className={s.note}><Info size={13} aria-hidden /><span>Contagens por vínculo oficial (alimentador, subestação ou conjunto informado no registro; equipamentos via a instalação vinculada). Zero significa nenhum registro vinculado.</span></p>
        </div>
      )}
    </>
  );
}

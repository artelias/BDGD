"use client";
import { ArrowDown, Download, Info, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { downloadText, EmptyState, LoadingBlock, useToast } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { displayName, type Dataset } from "@/lib/dataset";
import { useAsset, useInventario } from "@/lib/data-context";
import { useInventarioNacional } from "@/lib/filtros-universais-hooks";
import type { InventarioData } from "@/lib/types";
import { fmt, fmtMedida, ND } from "@/lib/format";
import { useQueryState } from "@/lib/url-state";
import { niveisAtivos, ROTULO_UNIVERSAL, selecaoPorDist, UNIVERSAL_VAZIO, type FiltroUniversal } from "@/lib/filtros-universais";
import s from "./explorar.module.css";

export type Tipo = "sub" | "ctmt" | "ctat" | "conj";
export const TITULO: Record<Tipo, string> = { sub: "Subestações", ctmt: "Alimentadores", ctat: "Circuitos de alta tensão", conj: "Conjuntos" };
const SINGULAR: Record<Tipo, string> = { sub: "subestação", ctmt: "alimentador", ctat: "circuito", conj: "conjunto" };
/** rótulo, unidade e casas: contagens por vínculo oficial deduplicado (equipamento -> instalação -> objeto) */
export const METRICAS: Array<[string, string, "itens" | "km" | "kVA" | "m²" | "km²"]> = [
  ["consumidores", "Unidades consumidoras ativas", "itens"], ["alimentadores", "Alimentadores", "itens"], ["subestacoes", "Subestações que atendem", "itens"],
  ["trafo_dist", "Transformadores de distribuição", "itens"], ["trafo_dist_kva", "Potência dos transformadores de distribuição", "kVA"], ["trafo_forca", "Transformadores de força", "itens"],
  ["rede_mt_km", "Rede de média tensão", "km"], ["rede_bt_km", "Rede de baixa tensão", "km"], ["rede_at_km", "Rede de alta tensão", "km"], ["ramais_km", "Ramais de ligação", "km"],
  ["chaves", "Chaves", "itens"], ["religadores", "Religadores", "itens"], ["disjuntores", "Disjuntores", "itens"], ["reguladores", "Reguladores", "itens"],
  ["bancos_capacitores", "Bancos de capacitores", "itens"], ["iluminacao", "Pontos de iluminação pública", "itens"], ["geradores", "Geradores ativos", "itens"],
  ["barramentos", "Barramentos", "itens"], ["bays", "Bays", "itens"],
  // NUC-48: geometria original, calculada offline (etl/bdgd2025/94_area_objetos.py); área OCUPADA pela instalação, não área atendida
  ["area_m2", "Área da instalação (polígono SUB)", "m²"], ["area_km2", "Área do conjunto (polígono CONJ)", "km²"],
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
/** Colunas de área (NUC-48): atributo do próprio objeto, não contagem; N/D vem com o motivo publicado e o alerta acompanha o valor. */
const AREA = new Set(["area_m2", "area_km2"]);
/** Codex R4 #2: contagens de códigos DISTINTOS por objeto que se repetem entre objetos (um alimentador atende vários conjuntos):
 *  a soma entre linhas não é a contagem da distribuidora; total e participação ficam N/D com motivo. */
export const NAO_ADITIVAS: Partial<Record<Tipo, Set<string>>> = { conj: new Set(["subestacoes", "alimentadores"]) };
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

/** Linhas no formato nacional ([dist, ...colunas]) a partir de um inventário por DIST (mesma tabela, a DIST na frente). */
type Fonte = { cols: string[]; rows: Array<Array<string | number | null>> };
function fonteDaDist(inv: InventarioData | undefined, tipo: Tipo, dist: number, attr?: AtributosObjeto): Fonte | null {
  const t = inv?.[tipo];
  if (!t) return null;
  // atributo geométrico publicado (NUC-48): consulta pela chave (DIST, código); nada é calculado aqui
  if (!attr) return { cols: ["dist", ...t.cols], rows: t.rows.map((r) => [dist, ...r]) };
  const ic = t.cols.indexOf("chave");
  const val = new Map(attr.rows.filter((r) => r[0] === dist).map((r) => [String(r[1]), r[2]]));
  return { cols: ["dist", ...t.cols, attr.campos[2]], rows: t.rows.map((r) => [dist, ...r, val.get(String(r[ic])) ?? null]) };
}
interface AtributosObjeto { versao: string; campos: string[]; rows: Array<[number, string, number | null, string | null, (string | null)?]> }
/** acrescenta area_motivo e area_alerta (por chave DIST, código) às linhas que têm a coluna de área */
function comMotivoArea(f: Fonte | null, attr?: AtributosObjeto): Fonte | null {
  if (!f || !attr) return f;
  const ic = f.cols.indexOf("chave");
  const m = new Map(attr.rows.map((r) => [chaveLinha(r[0], String(r[1])), r]));
  return { cols: [...f.cols, "area_motivo", "area_alerta"], rows: f.rows.map((r) => { const a = m.get(chaveLinha(r[0] as number, String(r[ic]))); return [...r, a?.[3] ?? null, a?.[4] ?? null]; }) };
}
const chaveLinha = (d: number, chave: string) => `${d}:${chave}`;
/** NUC-49: município calculado espacialmente (offline, malha IBGE 2025); rótulo pelo critério de cada tipo de objeto */
const ROTULO_MUN: Record<Tipo, string> = { sub: "Município da instalação", ctmt: "Município predominante (km de rede MT)", ctat: "Município predominante (km de rede AT)", conj: "Município predominante (área)" };
interface MunicipioObjeto { campos: string[]; rows: Array<[number, string, string | null, number | null, ...unknown[]]>; nomes: Record<string, string>; criterio: string }

/** NUC-34/38 — inventário Por equipamento no escopo escolhido no topo da tela: Brasil e Grupo listam os objetos de TODAS as
 *  distribuidoras do escopo (arquivo nacional por tipo, sem baixar os 99 inventários), com a coluna Distribuidora; Distribuidora
 *  lista só a dela. O seletor de distribuidora é refinamento OPCIONAL, nunca pré-requisito. Identidade de cada linha: (DIST, código). */
export function InventarioObjetos({ ds, tipo, dists: distsEscopo, u = UNIVERSAL_VAZIO }: { ds: Dataset; tipo: Tipo; dists: number[]; u?: FiltroUniversal }) {
  const [distQ, setDistQ] = useQueryState("inv_dist");
  const rl = recorteLista(tipo, u);
  const donas = rl?.chaves ?? rl?.subs;
  const dists = donas ? distsEscopo.filter((d) => donas.has(d)) : distsEscopo;
  const refinada = dists.includes(Number(distQ)) ? Number(distQ) : null;
  const visiveis = refinada !== null ? [refinada] : dists;
  const uma = visiveis.length === 1 ? visiveis[0] : null;
  // uma DIST: o inventário dela; várias: o arquivo nacional do tipo (e o de subestações, para o nome da SE do alimentador)
  const inv = useInventario(uma);
  // NUC-48: atributos de área (valor, motivo do N/D e alerta) em Brasil, grupo e distribuidora; o arquivo é nacional
  const attr = useAsset<AtributosObjeto>(tipo === "sub" || tipo === "conj" ? `inventario/atributos/${tipo}.json` : null);
  const munAttr = useAsset<MunicipioObjeto>(uma !== null ? `inventario/atributos/${tipo}_municipio.json` : null);
  // NUC-49: subestação — municípios ATENDIDOS (rede MT dos alimentadores da SE), coluna separada do município da instalação
  const munAtend = useAsset<MunicipioObjeto>(uma !== null && tipo === "sub" ? "inventario/atributos/sub_municipio_atendido.json" : null);
  const nac = useInventarioNacional(uma === null && dists.length ? tipo : null);
  const nacSub = useInventarioNacional(uma === null && dists.length && tipo === "ctmt" ? "sub" : null);
  const chaveVis = visiveis.join(",");
  const fonte = useMemo<Fonte | null>(() => {
    if (uma !== null) {
      let f = fonteDaDist(inv.data, tipo, uma, attr.data);
      // consulta por chave (DIST, código) dos produtos espaciais publicados; ausente -> nada é inferido
      for (const [m, c1, c2] of [[munAttr.data, "mun_espacial", "mun_espacial_fracao"], [munAtend.data, "mun_atendido", "mun_atendido_fracao"]] as const) {
        if (!f || !m) continue;
        const ic = f.cols.indexOf("chave");
        const val = new Map(m.rows.filter((r) => r[0] === uma).map((r) => [String(r[1]), [r[2] ? m.nomes[r[2]] ?? r[2] : null, r[3]] as const]));
        f = { cols: [...f.cols, c1, c2], rows: f.rows.map((r) => { const v = val.get(String(r[ic])); return [...r, v?.[0] ?? null, v?.[1] ?? null]; }) };
      }
      return comMotivoArea(f, attr.data);
    }
    if (!nac.data) return null;
    const S = new Set(chaveVis.split(",").map(Number));
    return comMotivoArea({ cols: nac.data.cols, rows: nac.data.rows.filter((r) => S.has(r[0] as number)) }, attr.data);
  }, [uma, inv.data, attr.data, munAttr.data, munAtend.data, nac.data, tipo, chaveVis]);
  const subNome = useMemo(() => {
    const m = new Map<string, string>();
    if (uma !== null) for (const r of inv.data?.sub?.rows ?? []) m.set(chaveLinha(uma, String(r[0])), String(r[1] ?? ""));
    else if (nacSub.data) { const ic = nacSub.data.cols.indexOf("chave"), inome = nacSub.data.cols.indexOf("nome"); for (const r of nacSub.data.rows) m.set(chaveLinha(r[0] as number, String(r[ic])), String(r[inome] ?? "")); }
    return m;
  }, [uma, inv.data, nacSub.data]);
  const carregando = (uma !== null ? inv.loading : nac.loading) || attr.loading;
  const erro = uma !== null ? inv.error : nac.error;
  return (
    <section className={s.inv} aria-labelledby="inv-titulo" data-testid="inventario">
      <div className={s.analysisHead}>
        <div>
          <h3 className="headline" id="inv-titulo" style={{ fontSize: "1rem" }}>{TITULO[tipo]} e ativos associados</h3>
          <p className="caption" style={{ marginTop: 2, maxWidth: "70ch", lineHeight: 1.5 }}>Cada {SINGULAR[tipo]} com os ativos ligados a ele pelos vínculos oficiais da BDGD. Equipamentos chegam pela instalação em que estão montados, contados uma única vez.{dists.length > 1 ? ` Lista das ${dists.length} distribuidoras do escopo; cada linha é identificada pela distribuidora e pelo código.` : ""}</p>
        </div>
        {dists.length > 1 && (
          <Picker label="Distribuidora" value={refinada !== null ? String(refinada) : "__todas"} compact width={260} testId="inv-dist"
            options={[{ value: "__todas", label: `Todas do escopo (${dists.length})` }, ...dists.map((d) => ds.dist(d)).filter((d): d is NonNullable<typeof d> => !!d).map((d) => ({ value: String(d.dist), label: displayName(d), meta: `DIST ${d.dist}` }))]}
            onChange={(v) => setDistQ(v === "__todas" ? null : v)} />
        )}
      </div>
      {rl?.bloqueio ? <EmptyState title="Recorte universal não aplicável a esta lista" tone="warn">{rl.bloqueio}</EmptyState>
        : !dists.length ? <EmptyState title="Nenhuma distribuidora no recorte">Nenhuma distribuidora do escopo contém o recorte universal escolhido.</EmptyState>
        : carregando ? <LoadingBlock lines={4} label={uma !== null ? "Carregando inventário" : `Carregando o inventário de ${visiveis.length} distribuidoras`} />
        : erro || !fonte ? <EmptyState title="Inventário indisponível" tone="warn">{erro ?? `${uma !== null ? "Esta distribuidora não tem" : "As distribuidoras do escopo não têm"} ${TITULO[tipo].toLowerCase()} cadastrados.`}</EmptyState>
        : <Tabela ds={ds} tipo={tipo} fonte={fonte} multi={uma === null} subNome={subNome} chaves={rl?.chaves} subs={rl?.subs} nota={rl?.nota} nDists={visiveis.length} />}
    </section>
  );
}

const PAGINA = 100;
const ESQ = { textAlign: "left", position: "static" } as const;

function Tabela({ ds, tipo, fonte: t, multi, subNome, chaves, subs, nota, nDists }: { ds: Dataset; tipo: Tipo; fonte: Fonte; multi: boolean; subNome: Map<string, string>; chaves?: Map<number, Set<string>>; subs?: Map<number, Set<string>>; nota?: string; nDists: number }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [ord, setOrd] = useState<string>(COLUNAS[tipo][0]);
  const [n, setN] = useState(PAGINA);
  const [selQ, setSel] = useQueryState("inv");
  // NUC-34 (Conjuntos): comparar um mesmo ativo entre conjuntos; padrão = todos os ativos (tabela multicoluna intacta)
  const [ativoQ, setAtivoQ] = useQueryState("inv_ativo");
  const sigla = (d: number) => (ds.dist(d) ? displayName(ds.dist(d)!) : `DIST ${d}`);
  // todas as linhas do recorte (sem a busca textual): base dos denominadores de participação (Codex R4 #3)
  const todas = useMemo(() => {
    const ci = (c: string) => t.cols.indexOf(c);
    return t.rows.map((r) => {
      const dist = r[0] as number, chave = String(r[ci("chave")]);
      return { dist, chave, id: chaveLinha(dist, chave), nome: String(r[ci("nome")] ?? ""), r, get: (c: string) => (ci(c) >= 0 ? (r[ci(c)] as number | null) : null) };
    }).filter((x) => (!chaves || chaves.get(x.dist)?.has(x.chave)) && (!subs || subs.get(x.dist)?.has(String(x.r[ci("sub")]))));
  }, [t, chaves, subs]);
  const linhas = useMemo(() => {
    const tt = norm(q.trim());
    const nomeDist = (d: number) => (ds.dist(d) ? displayName(ds.dist(d)!) : "");
    const out = todas.filter((x) => !tt || norm(`${x.nome} ${x.chave}${multi ? ` ${nomeDist(x.dist)} ${x.dist}` : ""}`).includes(tt));
    const esp = (x: { chave: string }) => (x.chave in ESPECIAL ? 1 : 0);
    const chaveOrd = tipo === "conj" && ativoQ && t.cols.includes(ativoQ) ? ativoQ : ord;
    out.sort((a, b) => esp(a) - esp(b) || ((b.get(chaveOrd) ?? -1) - (a.get(chaveOrd) ?? -1)) || a.nome.localeCompare(b.nome));
    return out;
  }, [t, todas, q, ord, tipo, ativoQ, multi, ds]);
  // seleção na URL: "<dist>:<código>"; links antigos (só o código) continuam valendo numa única distribuidora
  const sel = linhas.find((x) => x.id === selQ) ?? (!multi ? linhas.find((x) => x.chave === selQ) : undefined) ?? null;
  const cols = colunasDe(tipo, t.cols);
  const naoAd = NAO_ADITIVAS[tipo] ?? new Set<string>();
  const ativoSel = tipo === "conj" && ativoQ && cols.includes(ativoQ) && !naoAd.has(ativoQ) ? ativoQ : null;
  /* Totalizadores por coluna (NUC-34/38): somados sobre TODAS as linhas do escopo filtrado (não só as exibidas), separando os objetos
   * com vínculo dos registros sem código / com código sem cadastro. Cada coluna tem a sua unidade; não existe total geral entre colunas. */
  const reais = linhas.filter((x) => !(x.chave in ESPECIAL));
  const especiais = linhas.filter((x) => x.chave in ESPECIAL);
  const somaCol = (xs: typeof linhas, c: string) => { let v = 0, k = 0; for (const x of xs) { const y = x.get(c); if (typeof y === "number") { v += y; k++; } } return k ? v : null; };
  const totEsp = Object.fromEntries(cols.map((c) => [c, somaCol(especiais, c)]));
  // nulo no inventário = nenhum registro agrupado na chave; se só há registros sem vínculo, o total vinculado é zero comprovado
  const totVin = Object.fromEntries(cols.map((c) => { const v = somaCol(reais, c); return [c, v === null && totEsp[c] !== null ? 0 : v]; }));
  // denominador da participação: mesmo ativo em TODAS as linhas do recorte (com e sem vínculo), independente da busca
  const denPart = ativoSel ? (somaCol(todas, ativoSel) ?? 0) : 0;
  const cob = (c: string) => { const a = totVin[c], b = totEsp[c]; return a !== null && b !== null && a + b > 0 ? a / (a + b) : a !== null && b === null ? 1 : null; };
  const pctTxt = (x: number | null) => (x === null ? "N/D" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
  const meta = (c: string) => METRICAS.find((x) => x[0] === c)!;
  const iMot = t.cols.indexOf("area_motivo"), iAl = t.cols.indexOf("area_alerta");
  const motivoArea = (x: { r: Array<string | number | null> }) => (iMot >= 0 ? (x.r[iMot] as string | null) : null);
  const alertaArea = (x: { r: Array<string | number | null> }) => (iAl >= 0 ? (x.r[iAl] as string | null) : null);
  /** célula de medida: área com N/D + motivo e alerta visível; demais medidas como antes ("—" = nenhum registro vinculado) */
  const celula = (x: (typeof linhas)[number], c: string) => {
    const v = x.get(c);
    if (AREA.has(c)) {
      const mot = motivoArea(x), al = alertaArea(x);
      if (v === null) return <span className="faint" title={mot ?? "sem polígono publicado"} data-testid="inv-area-nd">{ND}<span className="sr-only">: {mot ?? "sem polígono publicado"}</span></span>;
      return <>{fmtMedida(v, meta(c)[2])}{al && <span title={al} data-testid="inv-area-alerta" style={{ marginLeft: 4, color: "var(--warn, #b45309)" }}>⚠<span className="sr-only">: {al}</span></span>}</>;
    }
    return v === null ? <span className="faint" title="nenhum registro vinculado">—</span> : fmtMedida(v, meta(c)[2]);
  };
  const nomeDe = (x: { chave: string; nome: string }) => ESPECIAL[x.chave] ?? (x.nome || x.chave);
  const subDe = (x: { dist: number; r: Array<string | number | null> }) => subNome.get(chaveLinha(x.dist, String(x.r[t.cols.indexOf("sub")])));
  // NUC-49: colunas de município calculado espacialmente (instalação/predominante e, na SE, atendido), quando publicadas
  const colsMun = ([["mun_espacial", "mun_espacial_fracao", ROTULO_MUN[tipo]], ["mun_atendido", "mun_atendido_fracao", "Município predominante atendido (km de rede MT dos alimentadores)"]] as const)
    .map(([c, cf, rot]) => ({ i: t.cols.indexOf(c), iF: t.cols.indexOf(cf), rot, c })).filter((x) => x.i >= 0);
  const munDe = (x: { r: Array<string | number | null> }, k: (typeof colsMun)[number]) => {
    const n = x.r[k.i], f = k.iF >= 0 ? x.r[k.iF] : null;
    return n ? `${n}${typeof f === "number" && f < 0.9995 ? ` · ${(f * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : ""}` : null;
  };
  const exportCSV = () => {
    const distsCsv = [...new Set(linhas.map((x) => x.dist))];
    const nome = `bdgd_2025-12-31_inventario_${tipo}_${distsCsv.length === 1 ? distsCsv[0] : `${distsCsv.length}-distribuidoras`}.csv`;
    const extra = t.cols.filter((c) => !["dist", "chave", "nome"].includes(c));
    const header = ["data_base", "dist", "distribuidora", "codigo", "nome", ...extra];
    const esc = (v: unknown) => { const s2 = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s2) ? `"${s2.replace(/"/g, '""')}"` : s2; };
    downloadText(nome, [header.join(","), ...linhas.map(({ r, dist }) => ["2025-12-31", dist, sigla(dist), r[t.cols.indexOf("chave")], r[t.cols.indexOf("nome")], ...extra.map((c) => r[t.cols.indexOf(c)])].map(esc).join(","))].join("\n"));
    toast(`${nome} exportado`);
  };
  return (
    <>
      <div className={s.invTools}>
        <label className={s.searchMini}><Search size={14} aria-hidden /><input value={q} onChange={(e) => { setQ(e.target.value); setN(PAGINA); }} placeholder={`Buscar ${SINGULAR[tipo]} por nome ou código${multi ? " ou distribuidora" : ""}`} aria-label={`Buscar ${SINGULAR[tipo]}`} data-testid="inv-busca" />{q && <button onClick={() => setQ("")} aria-label="Limpar"><X size={13} /></button>}</label>
        <span className="caption" data-testid="inv-contagem">{reais.length.toLocaleString("pt-BR")} {TITULO[tipo].toLowerCase()}{multi ? ` de ${new Set(reais.map((x) => x.dist)).size} distribuidoras` : ""}{nota ? ` · ${nota}` : ""}</span>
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
              {multi && <th scope="col">Distribuidora</th>}
              <th scope="col" style={multi ? ESQ : undefined}>{SINGULAR[tipo][0].toUpperCase() + SINGULAR[tipo].slice(1)}</th>
              {tipo === "ctmt" && <th scope="col">Subestação</th>}
              {ativoSel && <th scope="col" data-testid="inv-part-cab">Participação em {meta(ativoSel)[1].toLowerCase()}</th>}
              {cols.map((c) => (
                <th key={c} scope="col" aria-sort={(ativoSel ?? ord) === c ? "descending" : "none"}>
                  <button type="button" onClick={() => { setOrd(c); if (ativoSel) setAtivoQ(null); }}>{(ativoSel ?? ord) === c && <ArrowDown size={11} aria-hidden />}{meta(c)[1]}{meta(c)[2] !== "itens" ? ` (${meta(c)[2]})` : ""}</button>
                </th>
              ))}
              {/* NUC-49: município ao fim da linha, depois das colunas originais (NUC-34), que mantêm a posição */}
              {colsMun.map((k) => <th key={k.c} scope="col" style={{ textAlign: "left" }} data-testid={k.c === "mun_espacial" ? "inv-mun-cab" : "inv-mun-atendido-cab"}>{k.rot}</th>)}
            </tr>
          </thead>
          <tbody>
            {linhas.slice(0, n).map((x) => (
              <tr key={x.id} aria-selected={sel?.id === x.id} onClick={() => setSel(sel?.id === x.id ? null : x.id)} tabIndex={0} data-testid={multi ? `inv-linha-${x.id}` : undefined}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(sel?.id === x.id ? null : x.id); } }}>
                {multi && <td title={`DIST ${x.dist}`}>{sigla(x.dist)}</td>}
                <td style={multi ? ESQ : undefined}><span className={s.invName} title={nomeDe(x)}>{nomeDe(x)}</span>{!(x.chave in ESPECIAL) && <span className={s.code} style={{ marginLeft: 0 }}>{x.chave}</span>}</td>
                {tipo === "ctmt" && <td style={{ textAlign: "left" }}>{subDe(x) || <span className="faint">—</span>}</td>}
                {ativoSel && <td>{(() => { const v = x.get(ativoSel); return typeof v === "number" && denPart > 0 ? pctTxt(v / denPart) : <span className="faint">—</span>; })()}</td>}
                {cols.map((c) => <td key={c}>{celula(x, c)}</td>)}
                {colsMun.map((k) => <td key={k.c} style={{ textAlign: "left" }}>{munDe(x, k) ?? <span className="faint">—</span>}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot data-testid="inv-totais">
            <tr>
              {multi && <td />}
              <th scope="row" style={multi ? ESQ : undefined}>Total de {reais.length.toLocaleString("pt-BR")} {TITULO[tipo].toLowerCase()} com vínculo{multi ? ` (${nDists} distribuidoras)` : ""}</th>
              {tipo === "ctmt" && <td />}
              {ativoSel && <td>{totVin[ativoSel] !== null ? pctTxt(cob(ativoSel)) : "N/D"}</td>}
              {cols.map((c) => <td key={c} data-testid={`inv-total-${c}`} title={naoAd.has(c) ? MOTIVO_NAO_ADITIVA : totVin[c] === null ? `nenhum registro deste ativo ${multi ? "nas distribuidoras do escopo" : "na distribuidora"}` : undefined}>{naoAd.has(c) ? <>N/D<span className="sr-only">: {MOTIVO_NAO_ADITIVA}</span></> : totVin[c] === null ? "N/D" : fmtMedida(totVin[c], meta(c)[2])}</td>)}
              {colsMun.map((k) => <td key={k.c} />)}
            </tr>
            {especiais.length > 0 && (
              <tr>
                {multi && <td />}
                <th scope="row" style={multi ? ESQ : undefined}>Sem vínculo identificável ({[...new Set(especiais.map((x) => ESPECIAL[x.chave].toLowerCase()))].join("; ")})</th>
                {tipo === "ctmt" && <td />}
                {ativoSel && <td />}
                {cols.map((c) => <td key={c} data-testid={`inv-semvinculo-${c}`}>{naoAd.has(c) || totEsp[c] === null ? <span className="faint">—</span> : fmtMedida(totEsp[c], meta(c)[2])}</td>)}
                {colsMun.map((k) => <td key={k.c} />)}
              </tr>
            )}
            <tr>
              {multi && <td />}
              <th scope="row" style={multi ? ESQ : undefined}>Cobertura do vínculo</th>
              {tipo === "ctmt" && <td />}
              {ativoSel && <td />}
              {cols.map((c) => <td key={c} data-testid={`inv-cobertura-${c}`} title={AREA.has(c) ? "objetos com área válida ÷ objetos listados" : undefined}>{naoAd.has(c) ? "N/D" : AREA.has(c) ? pctTxt(reais.length ? reais.filter((x) => x.get(c) !== null).length / reais.length : null) : pctTxt(cob(c))}</td>)}
              {colsMun.map((k) => <td key={k.c} />)}
            </tr>
          </tfoot>
        </table>
      </div>
      {linhas.length > n && <p className="caption" style={{ marginTop: 6 }} data-testid="inv-truncado">Mostrando {n.toLocaleString("pt-BR")} de {linhas.length.toLocaleString("pt-BR")} linhas pela ordenação; os totais acima somam a lista completa. <button type="button" className={s.linkBtn} onClick={() => setN(n + PAGINA)} data-testid="inv-mais">Mostrar mais {PAGINA}</button> · <button type="button" className={s.linkBtn} onClick={() => setN(linhas.length)}>Mostrar todas</button> · a busca e o CSV alcançam todas.</p>}
      <p className={s.note} data-testid="inv-nota-totais"><Info size={13} aria-hidden /><span>Totais por coluna, cada um na sua unidade (não há total geral entre colunas){multi ? `, somando as ${nDists} distribuidoras listadas` : ""}{q ? ", só as linhas da busca" : ""}. “Sem vínculo identificável” reúne registros sem código informado ou com código sem cadastro correspondente, que não são atribuídos a {TITULO[tipo].toLowerCase()} existentes; “—” indica nenhum registro vinculado ao objeto; N/D no total, nenhum registro do ativo{multi ? " no escopo" : " na distribuidora"}.{naoAd.size ? ` ${[...naoAd].filter((c) => cols.includes(c)).map((c) => meta(c)[1]).join(" e ")}: contagem distinta por ${SINGULAR[tipo]}, ${MOTIVO_NAO_ADITIVA}; sem total nem participação.` : ""}{ativoSel ? ` Participação: ${meta(ativoSel)[1].toLowerCase()} do ${SINGULAR[tipo]} ÷ total do mesmo ativo ${multi ? "no escopo listado" : "na distribuidora"} (com e sem vínculo), independente da busca.` : ""}</span></p>
      {sel && (
        <div className={s.detail} data-testid="inv-detalhe" aria-live="polite">
          <div className="headline" style={{ fontSize: "1rem" }}>{nomeDe(sel)} {!(sel.chave in ESPECIAL) && <span className={s.code}>{sel.chave}</span>}</div>
          {multi && <div className="caption">Distribuidora: {sigla(sel.dist)} (DIST {sel.dist})</div>}
          {tipo === "ctmt" && <div className="caption">Subestação: {subDe(sel) || "—"} · Tensão: {String(sel.r[t.cols.indexOf("ten_nom")] ?? "—")}</div>}
          {tipo === "ctat" && <div className="caption">Tensão: {String(sel.r[t.cols.indexOf("ten_nom")] ?? "—")}</div>}
          {tipo === "sub" && t.cols.includes("pos") && <div className="caption">Propriedade: {String(sel.r[t.cols.indexOf("pos")] ?? "—")}</div>}
          <div className={s.detailGrid}>
            {METRICAS.filter(([c]) => t.cols.includes(c)).map(([c, label, un]) => (
              <div key={c} className={s.detailItem}>
                <div className={s.detailLabel}>{label}</div>
                <div className={s.detailValue} data-testid={`inv-detalhe-${c}`}>{fmtMedida(sel.get(c), un)}{un !== "itens" && sel.get(c) !== null && <span className="caption"> {un}</span>}</div>
                {AREA.has(c) && (motivoArea(sel) || alertaArea(sel)) && <div className="caption" data-testid="inv-detalhe-area-nota">{motivoArea(sel) ?? alertaArea(sel)}</div>}
              </div>
            ))}
          </div>
          <p className={s.note}><Info size={13} aria-hidden /><span>Contagens por vínculo oficial (alimentador, subestação ou conjunto informado no registro; equipamentos via a instalação vinculada). Zero significa nenhum registro vinculado.</span></p>
        </div>
      )}
    </>
  );
}

const ATIVO_DO_TIPO: Record<Tipo, string> = { sub: "subestacoes", ctmt: "alimentadores", ctat: "circuitos_at", conj: "conjuntos" };
const ENTIDADE: Record<Tipo, string> = { sub: "SUB", ctmt: "CTMT", ctat: "CTAT", conj: "CONJ" };

/** NUC-38 — de onde vem o "N de M distribuidoras" dos objetos de infraestrutura, calculado dos dados (nada fixo):
 *  (a) DISTs com o cadastro do objeto (ex.: SUB) preenchido; (b) DISTs que publicaram a tabela VAZIA (entidade inexistente no GDB:
 *  não é falha de processamento nem zero físico comprovado); (c) entre as (b), as que têm ativos/UCs apontando códigos do objeto sem
 *  cadastro correspondente (linha "Código sem cadastro correspondente" do inventário, com o número de UCs). */
export function CoberturaObjetos({ ds, tipo, dists }: { ds: Dataset; tipo: Tipo; dists: number[] }) {
  const nac = useInventarioNacional(tipo);
  const S = new Set(dists);
  const tot = (ds.raw.ativosTotais?.[ATIVO_DO_TIPO[tipo]]?.quantidade ?? []).filter((r) => S.has(r[0]));
  const com = tot.filter((r) => r[2] !== "n" && r[1] !== null).length;
  const vazias = tot.filter((r) => r[2] === "n").map((r) => r[0]);
  const chaveVazias = vazias.join(",");
  const orfas = useMemo(() => {
    if (!nac.data) return null;
    const ic = nac.data.cols.indexOf("chave"), iu = nac.data.cols.indexOf("consumidores");
    const V = new Set(chaveVazias.split(",").map(Number));
    const m = new Map<number, number>();
    for (const r of nac.data.rows) if (V.has(r[0] as number) && r[ic] === "SEM_VINCULO") m.set(r[0] as number, (m.get(r[0] as number) ?? 0) + (typeof r[iu] === "number" ? (r[iu] as number) : 0));
    return m;
  }, [nac.data, chaveVazias]);
  if (!vazias.length) return null;
  const nome = (d: number) => (ds.dist(d) ? displayName(ds.dist(d)!) : `DIST ${d}`);
  const comUC = orfas ? [...orfas.entries()].filter(([, v]) => v > 0) : [];
  return (
    <p className={s.note} data-testid="cobertura-objetos"><Info size={13} aria-hidden /><span>
      {com} de {tot.length} distribuidoras do escopo têm {TITULO[tipo].toLowerCase()} cadastrados (tabela {ENTIDADE[tipo]} preenchida). As outras {vazias.length} publicaram a tabela {ENTIDADE[tipo]} vazia no GDB da BDGD 2025: ficam fora da contagem como entidade inexistente, não como zero nem falha de processamento
      {orfas === null ? "." : comUC.length
        ? <>; em {comUC.length} delas há unidades consumidoras que apontam códigos de {ENTIDADE[tipo]} sem cadastro correspondente ({comUC.slice(0, 5).map(([d, v]) => `${nome(d)}: ${fmt(v)} UCs`).join("; ")}{comUC.length > 5 ? "…" : ""}), que o inventário mostra como “Código sem cadastro correspondente”, nunca como {TITULO[tipo].toLowerCase()} reais.</>
        : "; nelas, nenhuma unidade consumidora aponta código sem cadastro."}
    </span></p>
  );
}

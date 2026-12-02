"use client";
import { ObservacoesDados } from "@/components/ui/ObservacoesDados";
import { camposObservacoes, COLUNAS_OBSERVACOES } from "@/lib/observacoes";
import { coberturaNacionalIncompleta } from "@/lib/panorama-r3";
import { Code2, Download, Info, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { RecorteInfra } from "./RecorteInfra";
import { EChart, type ChartTokens } from "@/components/charts/EChart";
import { Button } from "@/components/ui/Button";
import { Explain } from "@/components/ui/Explain";
import { downloadText, EmptyState, LoadingBlock, useToast } from "@/components/ui/Feedback";
import { MultiPick, type MultiOption } from "@/components/ui/MultiPick";
import { Picker } from "@/components/ui/Picker";
import { Segmented } from "@/components/ui/Segmented";
import { ativo, ESSENCIAIS, recorteDe, ROTULO_MEDIDA, UNIDADE } from "@/lib/ativos";
import { rotuloSubtotalNacional } from "@/lib/cobertura-nacional";
import { agregar, agregarPorDist, dimsCompativeis, distribuicao, escolherCubo, escreverRecorte, foraDoCubo, juntar, lerRecorte, participacao, rotulo, type Recorte } from "@/lib/cubo";
import type { Dataset } from "@/lib/dataset";
import { useConceito } from "@/lib/data-context";
import { distsDoEscopo, noEscopo, rotuloEscopo, type Escopo } from "@/lib/escopo";
import { fmt, fmtCompact, toCSV } from "@/lib/format";
import type { ConceitoData, InventarioData, MedidaConceito, MenuItem } from "@/lib/types";
import {
  ativoEquivalente, codigoUniversal, CUBO_TERRITORIAL, descreverFonte, dimsUniversaisAtivas, distsTerritoriais, divergenciasCobertura, filtroTerritorial, lacunasVinculo,
  MOTIVO_SEM_ALCANCE, planoUniversal, ROTULO_UNIVERSAL, UNIVERSAL_VAZIO, universalAtivo, type FiltroUniversal, type IndiceTerritorial, type Plano,
} from "@/lib/filtros-universais";
import { useIndiceTerritorial, useTerritorial } from "@/lib/filtros-universais-hooks";
import fu from "@/components/filtros/filtros.module.css";
import { useQueryPatch, useQueryState } from "@/lib/url-state";
import { EntidadeTecnica } from "./EntidadeTecnica";
import { InventarioObjetos } from "./InventarioObjetos";
import s from "./explorar.module.css";

const pct = (x: number | null | undefined) => (x === null || x === undefined ? "N/D" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: x < 0.001 ? 3 : 1 })}%`);
const comUnidade = (v: number | null | undefined, m: MedidaConceito, compact = false) =>
  v === null || v === undefined ? "N/D" : `${compact ? fmtCompact(v, m) : fmt(v, m)}${m === "quantidade" ? "" : compact ? "" : ` ${UNIDADE[m]}`}`;

type Inv = Record<number, InventarioData | undefined>;
export function ConceitoPainel({ ds, item, escopo, avancado, u = UNIVERSAL_VAZIO, inventarios = {} }: { ds: Dataset; item: MenuItem; escopo: Escopo; avancado: boolean; u?: FiltroUniversal; inventarios?: Inv }) {
  const cfg = ds.raw.conceitos!.conceitos[item.conceito!];
  const asset = useConceito(item.conceito!);
  const universal = universalAtivo(u);
  const indiceT = useIndiceTerritorial();
  const indice = universal ? indiceT.data : undefined;
  const [fQ] = useQueryState("f");
  const [cQ] = useQueryState("c");
  const [mQ] = useQueryState("m");
  // a fonte é decidida antes de qualquer agregação, com os mesmos filtros que o painel aplicará: cubo nacional ou territorial
  const planoT = useMemo(() => {
    if (!asset.data || !indice?.conceitos[item.conceito!]) return null;
    const cd = asset.data;
    const { cardsDim, cardSel } = cartoes(cfg, item, cd, cQ);
    const m: MedidaConceito = cd.medidas.includes(mQ as MedidaConceito) ? (mQ as MedidaConceito) : cd.medidas[0];
    return planoUniversal(u, { cat: ds.raw.conceitos!, conceito: item.conceito!, base: recorteDe(item), medida: m, nomeAtivo: item.nome, territorial: indice,
      individual: { ...lerRecorte(fQ), ...(cardSel && cardsDim ? { [cardsDim]: [cardSel] } : {}) } });
  }, [asset.data, indice, u, ds, item, cfg, fQ, cQ, mQ]);
  const usaTerr = planoT?.tipo === "territorial";
  const alcance = useMemo(() => (usaTerr ? distsTerritoriais(u, indice) : null), [usaTerr, u, indice]);
  const terrT = useTerritorial(usaTerr && alcance ? indice : undefined, usaTerr ? [item.conceito!] : [], alcance);
  if (asset.loading || (universal && indiceT.loading)) return <LoadingBlock lines={6} label="Carregando o conceito" />;
  if (asset.error || !asset.data) return <EmptyState title="Conceito indisponível" tone="warn">{asset.error ?? "Arquivo do conceito não encontrado."}</EmptyState>;
  if (usaTerr) {
    if (!alcance) return <EmptyState title="Recorte sem fonte carregável" tone="warn">{MOTIVO_SEM_ALCANCE}.</EmptyState>;
    if (terrT.loading) return <LoadingBlock lines={6} label="Carregando o cubo territorial das distribuidoras do recorte" />;
    const cdT = terrT.data[item.conceito!];
    if (terrT.error || !cdT) return <EmptyState title="Cubo territorial indisponível" tone="warn">{terrT.error ?? "Arquivo do cubo territorial não encontrado."} Nenhum número é exibido sem a fonte do recorte.</EmptyState>;
    return <Painel key={`${item.id}|t`} ds={ds} item={item} cfg={cfg} cd={cdT} cdNacional={asset.data} escopo={escopo} avancado={avancado} u={u} inventarios={inventarios} indice={indice} territorial />;
  }
  return <Painel key={item.id} ds={ds} item={item} cfg={cfg} cd={asset.data} cdNacional={asset.data} escopo={escopo} avancado={avancado} u={u} inventarios={inventarios} indice={indice} />;
}

/** Cartões: tipo patrimonial (ou outra categoria do conceito); se o item já fixa a categoria, os cartões passam ao tipo de bem (A1). */
function cartoes(cfg: NonNullable<Dataset["raw"]["conceitos"]>["conceitos"][string], item: MenuItem, cd: ConceitoData, cQ: string) {
  const fixa = !!cfg.categoria && (item.filtro?.[cfg.categoria]?.length ?? 0) > 0;
  const cardsDim = fixa ? (cfg.cubos.principal.includes("a1") ? "a1" : null) : cfg.categoria;
  const cardSel = cardsDim && cQ && cd.valores[cardsDim]?.includes(cQ) ? cQ : null;
  return { cardsDim, cardSel };
}

const DIMS_U = new Set(["area", "municipio", "sub", "ctmt", "conj"]);

function Painel({ ds, item, cfg, cd, cdNacional, escopo, avancado, u, inventarios, indice, territorial = false }: { ds: Dataset; item: MenuItem; cfg: NonNullable<Dataset["raw"]["conceitos"]>["conceitos"][string]; cd: ConceitoData; cdNacional: ConceitoData; escopo: Escopo; avancado: boolean; u: FiltroUniversal; inventarios: Inv; indice?: IndiceTerritorial; territorial?: boolean }) {
  const toast = useToast();
  const patch = useQueryPatch();
  const [fQ] = useQueryState("f");
  const [cQ] = useQueryState("c");
  const [mQ, setM] = useQueryState("m");
  const [porQ, setPor] = useQueryState("por");
  const [tecQ] = useQueryState("tec");
  const [tecnico, setTecnico] = useState(() => Boolean(tecQ));

  const todasDims = useMemo(() => [...new Set(Object.values(cd.cubos).flatMap((c) => c.dims))], [cd]);
  const base = useMemo(() => recorteDe(item), [item]);
  const user = useMemo<Recorte>(() => {
    const f = lerRecorte(fQ);
    for (const k of Object.keys(f)) if (!todasDims.includes(k)) delete f[k];
    return { filtro: f };
  }, [fQ, todasDims]);
  // cartões: tipo patrimonial (ou outra categoria do conceito); se o item já fixa a categoria, os cartões passam ao tipo de bem (A1)
  // o cartão é validado no catálogo NACIONAL: categoria ausente nas DISTs do recorte continua escolhida (dá zero), nunca amplia a população
  const { cardsDim, cardSel } = cartoes(cfg, item, cdNacional, cQ);
  const m: MedidaConceito = cd.medidas.includes(mQ as MedidaConceito) ? (mQ as MedidaConceito) : cd.medidas[0];
  // recorte universal (NUC-26): decide a fonte antes de qualquer agregação; território entra no recorte, infraestrutura usa o inventário
  const universal = universalAtivo(u);
  const plano: Plano | null = useMemo(() => (universal ? planoUniversal(u, { cat: ds.raw.conceitos!, conceito: item.conceito!, base, medida: m, nomeAtivo: item.nome,
    territorial: indice,
    individual: { ...user.filtro, ...(cardSel && cardsDim ? { [cardsDim]: [cardSel] } : {}) } }) : null), [universal, u, ds, item, base, m, user, cardSel, cardsDim, indice]);
  // cubo nacional: localização/município entram no recorte; cubo territorial: todas as dimensões universais escolhidas
  const terr = useMemo(() => (territorial && plano?.tipo === "territorial" ? Object.fromEntries(dimsUniversaisAtivas(u).map((k) => [k, [...u[k]]]))
    : plano?.tipo === "cubo" ? filtroTerritorial(u) : {}), [plano, u, territorial]);
  const comTerr = useCallback((r: Recorte) => (Object.keys(terr).length ? juntar(r, { filtro: terr }) : r), [terr]);
  const semCard = useMemo(() => comTerr(juntar(base, user)), [base, user, comTerr]);
  const recorte = useMemo(() => (cardSel && cardsDim ? juntar(semCard, { filtro: { [cardsDim]: [cardSel] } }) : semCard), [semCard, cardSel, cardsDim]);
  const baseU = useMemo(() => comTerr(base), [base, comTerr]);
  const infraModo = !!plano && plano.tipo !== "cubo" && plano.tipo !== "territorial";
  const S = useMemo(() => new Set(distsDoEscopo(ds, escopo)), [ds, escopo]);
  const B = useMemo(() => new Set(ds.dists.map((d) => d.dist)), [ds]);
  const brasil = escopo.modo === "brasil";
  const nacionalIncompleto = coberturaNacionalIncompleta(ds, [...B]);
  const temSelecao = !!cardSel || Object.values(user.filtro).some((v) => v.length);
  const escopoNome = rotuloEscopo(ds, escopo) + (brasil && nacionalIncompleto ? " · subtotal da base disponível" : "");

  // dimensões governadas pelo recorte universal saem dos seletores de característica (sem filtros duplicados ou contraditórios)
  // no cubo territorial, as dimensões universais só se escolhem na barra de recorte universal
  const ehU = (d: string) => (territorial ? DIMS_U.has(d) : d in filtroTerritorial(u));
  const ess = (ESSENCIAIS[item.conceito!] ?? []).filter((d) => todasDims.includes(d) && d !== cardsDim && !ehU(d));
  const fixadas = new Set([...Object.entries(base.filtro).filter(([, v]) => v.length === 1).map(([k]) => k), ...todasDims.filter(ehU)]);
  const outras = todasDims.filter((d) => !ess.includes(d) && d !== cardsDim && !fixadas.has(d));
  const essenciais = ess.filter((d) => !fixadas.has(d));
  const compat = useMemo(() => dimsCompativeis(cd, recorte), [cd, recorte]);
  const porOpts = todasDims.filter((d) => compat.has(d) && !(recorte.filtro[d]?.length === 1));
  // padrão de análise: a primeira característica que de fato se divide em mais de uma categoria no recorte
  const candidatos = [...(!cardSel && cardsDim ? [cardsDim] : []), ...essenciais, ...porOpts].filter((d, i, a) => porOpts.includes(d) && a.indexOf(d) === i);
  // guarda de cobertura: o cubo com município/localização precisa reproduzir o principal nas DISTs do escopo
  const cuboTotal = escolherCubo(cd, Object.keys(recorte.filtro).filter((k) => recorte.filtro[k].length));
  const divergentes = useMemo(() => (plano?.tipo === "cubo" && cuboTotal ? [...divergenciasCobertura(cd, plano.populacao, m, cuboTotal, base)].filter((d) => S.has(d)) : []), [plano, cuboTotal, cd, base, m, S]);
  /* Guardas por MEDIDA (as mesmas da Matriz, resolverPlano): com recorte universal, uma DIST sai de todos os cálculos da medida quando
   *  (a) o ativo não tem vínculo identificável na dimensão universal (população inteira sem código);
   *  (b) a medida é N/D no cubo nacional para a mesma população (ex.: potência sem correspondência no DDA);
   *  (c) a população é um ativo do catálogo e o total oficial da DIST nessa medida é N/D ou bloqueado.
   *  Assim nenhuma indisponibilidade vira zero e nenhuma apresentação (resumo, potência, cartões, categorias, participações, CSV) a ignora. */
  const popNacional = useMemo(() => juntar(base, { filtro: { ...user.filtro, ...(cardSel && cardsDim ? { [cardsDim]: [cardSel] } : {}) } }), [base, user, cardSel, cardsDim]);
  const guardas = useCallback((med: MedidaConceito) => {
    const bloq = new Map<number, string>(), parciais: Array<{ d: number; txt: string }> = [];
    if (!plano) return { bloq, parciais };
    const dims = plano.tipo === "territorial" ? plano.geo : plano.tipo === "cubo" ? dimsUniversaisAtivas(u).filter((k) => k === "area" || k === "municipio") : [];
    const cid = plano.tipo === "territorial" ? CUBO_TERRITORIAL : cuboTotal;
    if (dims.length && cid && cd.medidas.includes(med)) {
      const pop = juntar(plano.tipo === "territorial" || plano.tipo === "cubo" ? plano.populacao : base, cardSel && cardsDim ? { filtro: { [cardsDim]: [cardSel] } } : { filtro: {} });
      for (const [d, xs] of lacunasVinculo(cd, cid, pop, dims, med)) {
        if (!S.has(d)) continue;
        if (xs.some((x) => x.sem >= x.total - 1e-9)) bloq.set(d, "a BDGD não identifica " + xs.map((x) => ROTULO_UNIVERSAL[x.dim].toLowerCase()).join(" e ") + " para este ativo");
        else parciais.push({ d, txt: xs.map((x) => pct(x.sem / x.total) + " sem " + ROTULO_UNIVERSAL[x.dim].toLowerCase()).join(", ") });
      }
    }
    if (cdNacional.medidas.includes(med)) {
      const nac = agregarPorDist(cdNacional, popNacional, med);
      if (nac) for (const [d, v] of nac) if (v === null && S.has(d) && !bloq.has(d)) bloq.set(d, "sem valor homologado nesta medida");
    }
    const eq = ativoEquivalente(ds.raw.conceitos!, item.conceito!, popNacional);
    for (const r of (eq ? ds.raw.ativosTotais?.[eq.id]?.[med] : null) ?? [])
      if (S.has(r[0]) && !bloq.has(r[0]) && r[2] !== "n" && (r[1] === null || r[2] === "b")) bloq.set(r[0], r[3] || "sem valor homologado nesta medida");
    return { bloq, parciais };
  }, [plano, u, cuboTotal, cd, cdNacional, base, popNacional, cardSel, cardsDim, S, ds, item]);
  const gM = useMemo(() => guardas(m), [guardas, m]);
  const gPot = useMemo(() => guardas("potencia_kva"), [guardas]);
  const Sv = useMemo(() => (gM.bloq.size ? new Set([...S].filter((d) => !gM.bloq.has(d))) : S), [S, gM]);
  const Bv = useMemo(() => (gM.bloq.size ? new Set([...B].filter((d) => !gM.bloq.has(d))) : B), [B, gM]);
  const Sp = useMemo(() => (gPot.bloq.size ? new Set([...S].filter((d) => !gPot.bloq.has(d))) : S), [S, gPot]);
  const lacunas = { estruturais: [...gM.bloq.keys()], parciais: gM.parciais, motivos: gM.bloq };
  const potBloq = [...gPot.bloq.keys()];
  const porDefault = candidatos.find((d) => (distribuicao(cd, d, recorte, cd.medidas[0], Sv)?.categorias.length ?? 0) > 1) ?? candidatos[0];
  const por = porOpts.includes(porQ) ? porQ : porDefault;

  const total = useMemo(() => agregar(cd, recorte, m, Sv), [cd, recorte, m, Sv]);
  const pot = useMemo(() => (m !== "potencia_kva" && cd.medidas.includes("potencia_kva") ? agregar(cd, recorte, "potencia_kva", Sp) : null), [cd, recorte, m, Sp]);
  // NUC-27: sem universo nacional completo, "do Brasil" fica N/D; o mesmo quociente sobre o subtotal disponível vai rotulado à parte
  const part = useMemo(() => {
    const r = participacao(cd, baseU, recorte, m, Sv, Bv);
    return nacionalIncompleto ? { ...r, doBrasil: null, doSubtotal: r.doBrasil, motivo: "Cobertura nacional incompleta: publicações não localizadas fora do pacote." } : { ...r, doSubtotal: null };
  }, [cd, baseU, recorte, m, Sv, Bv, nacionalIncompleto]);
  const partBr = useMemo(() => {
    if (!brasil || !temSelecao) return null;
    const r = participacao(cd, baseU, recorte, m, Bv, Bv);
    return nacionalIncompleto ? { ...r, noEscopo: null, noSubtotal: r.noEscopo, motivo: "Cobertura nacional incompleta." } : { ...r, noSubtotal: null };
  }, [cd, baseU, recorte, m, Bv, brasil, temSelecao, nacionalIncompleto]);
  const cards = useMemo(() => (cardsDim ? distribuicao(cd, cardsDim, semCard, m, Sv) : null), [cd, cardsDim, semCard, m, Sv]);
  const cardsPot = useMemo(() => (cardsDim && m === "quantidade" && cd.medidas.includes("potencia_kva") ? distribuicao(cd, cardsDim, semCard, "potencia_kva", Sp) : null), [cd, cardsDim, semCard, m, Sp]);
  const totalSemCard = useMemo(() => agregar(cd, semCard, m, Sv), [cd, semCard, m, Sv]);
  const dist = por ? distribuicao(cd, por, recorte, m, Sv) : null;
  const distBr = por && !brasil ? distribuicao(cd, por, recorte, m, Bv) : null;
  const cubo = escolherCubo(cd, [...Object.keys(recorte.filtro).filter((k) => recorte.filtro[k].length), ...(por ? [por] : [])]);
  const fora = cubo ? foraDoCubo(cd, cubo) : [];
  const semValor = [...new Set([...divergentes, ...lacunas.estruturais])];
  const fonteTxt = plano ? descreverFonte(plano, plano.tipo === "cubo" ? { porDist: new Map(), cubo: cuboTotal ?? undefined, fora: cuboTotal ? foraDoCubo(cd, cuboTotal) : [] } : undefined) : "";
  // "No recorte": com DISTs N/D na medida, a parte usa só as DISTs completas (mesmo conjunto no numerador e no denominador)
  const completas = useMemo(() => {
    if (!total?.nd) return null;
    const pd = agregarPorDist(cd, recorte, m);
    return new Set([...Sv].filter((d) => pd?.get(d) !== null && pd?.get(d) !== undefined));
  }, [total?.nd, cd, recorte, m, Sv]);
  const distCompletas = completas && por ? distribuicao(cd, por, recorte, m, completas) : null;
  const parteBase = new Map((completas ? distCompletas?.categorias : dist?.categorias)?.map((c) => [c.code, c.v]) ?? []);
  const somaCat = [...parteBase.values()].reduce<number>((x, v) => x + (v ?? 0), 0);
  const parte = (code: string) => { const v = parteBase.get(code); return v !== null && v !== undefined && somaCat ? v / somaCat : null; };
  const brMap = new Map(nacionalIncompleto ? [] : distBr?.categorias.map((c) => [c.code, c.v]) ?? []);
  const unidade = UNIDADE[m];
  const at = ativo(ds, item.id);
  const rot = (dim: string) => ds.raw.conceitos!.dimensoes[dim]?.rotulo ?? dim;

  const setFiltro = (dim: string, vals: string[]) => {
    const f = { ...user.filtro, [dim]: vals };
    patch({ f: escreverRecorte(f) || null });
  };
  const opcoes = (dim: string): MultiOption[] => {
    const semDim: Recorte = { filtro: { ...recorte.filtro, [dim]: [] }, excluir: recorte.excluir };
    const d = distribuicao(cd, dim, semDim, m, Sv);
    const vals = new Map(d?.categorias.map((c) => [c.code, c.v]) ?? []);
    return (cd.valores[dim] ?? []).map((code) => ({ value: code, label: rotulo(cd, dim, code, recorte), meta: vals.has(code) ? comUnidade(vals.get(code), m, true) : "—", keywords: code }))
      .sort((a, b) => (vals.get(b.value) ?? -1) - (vals.get(a.value) ?? -1));
  };
  const filtroPick = (dim: string) => {
    const ok = compat.has(dim) || (user.filtro[dim]?.length ?? 0) > 0;
    return (
      <span key={dim} title={ok ? undefined : "Combinação sem cubo exato calculado: remova outro filtro para usar esta característica."} style={ok ? undefined : { opacity: 0.45, pointerEvents: "none" }}>
        <MultiPick disabled={!ok} label={rot(dim)} options={ok ? opcoes(dim) : []} value={user.filtro[dim] ?? []} onChange={(v) => setFiltro(dim, v)} allLabel="Todos" testId={`filtro-${dim}`} width={dim === "municipio" ? 360 : 320} />
      </span>
    );
  };
  const [mais, setMais] = useState(false);

  const exportCSV = () => {
    if (!dist || !por) return;
    const nome = `bdgd_2025-12-31_${item.id}_${por}_${m}_${escopo.modo === "brasil" ? "brasil" : escopo.modo === "grupo" ? `grupo-${escopo.grupo}` : "dists"}${universal ? "_recorte-universal" : ""}.csv`;
    // o recorte universal territorial já está em `recorte` (coluna "recorte"); a fonte cita o cubo usado
    downloadText(nome, toCSV(["data_base", "versao", "ativo", "escopo", "distribuidoras", "recorte", "dimensao", "codigo", "categoria", "medida", "unidade", "valor", "participacao_no_recorte", "participacao_brasil_mesma_categoria", "distribuidoras_com_valor", "distribuidoras_nd", "fonte", ...COLUNAS_OBSERVACOES, ...(universal ? ["status_resumo", "motivo_resumo", "distribuidoras_excluidas"] : [])],
      dist.categorias.map((c) => ["2025-12-31", ds.raw.release.release_id, item.nome, escopoNome, [...S].join(" "), escreverRecorte(recorte.filtro) || "(sem filtro)", rot(por), c.code, c.label, m, unidade, c.v,
        parte(c.code), !brasil && c.v !== null && brMap.get(c.code) ? c.v / (brMap.get(c.code) as number) : null, c.n, c.nd,
        `BDGD 2025 (ANEEL); ${cfg.entidades.join(", ")}; DDA M10 / MCPSE${universal ? `; recorte universal ${codigoUniversal(u)} via ${fonteTxt}` : ""}`, ...camposObservacoes({ dists: [...S], ativos: [item.id], anos: [2025], metricas: [m], filtro: recorte.filtro }),
        ...(universal ? [semValor.length ? "parcial_total_nd" : lacunas.parciais.length ? "alerta_vinculo_parcial" : "completo",
          [...lacunas.estruturais.map((d) => `DIST ${d}: ${lacunas.motivos.get(d)}`), ...divergentes.filter((d) => !lacunas.motivos.has(d)).map((d) => `DIST ${d}: fonte sem cobertura de toda a população`), ...lacunas.parciais.map((x) => `DIST ${x.d}: ${x.txt}`)].join(" | "),
          semValor.join(" ")] : [])])));
    toast(`${nome} exportado`);
  };

  const chips = [...(cardSel && cardsDim ? [{ k: "card", t: `${rot(cardsDim)}: ${rotulo(cd, cardsDim, cardSel, recorte)}`, clear: () => patch({ c: null }) }] : []),
    ...Object.entries(user.filtro).filter(([, v]) => v.length).map(([dim, v]) => ({ k: dim, t: `${rot(dim)}: ${v.length === 1 ? rotulo(cd, dim, v[0], recorte) : `${v.length} valores`}`, clear: () => setFiltro(dim, []) }))];

  return (
    <div data-testid="conceito-painel">
      <div className={s.head}>
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">{cfg.nome !== item.nome ? cfg.nome : "Ativo"}{avancado && <> · <span className="mono">{cfg.entidades.join(", ")}{cfg.vinculos ? ` → ${cfg.vinculos.join(", ")}` : ""}</span></>}</div>
          <h2 className={s.title} data-testid="conceito-titulo">{item.nome}</h2>
          <p className={s.desc}>
            {item.descricao ?? cfg.descricao}{" "}
            <Explain title={item.nome} tecnico={at?.tecnico} ressalva={at?.ressalva} testId="explain-conceito">{at?.explicacao ?? cfg.descricao}</Explain>
          </p>
        </div>
        <div className={s.headActions}>
          {cd.medidas.length > 1 && <Segmented label="Medida" size="sm" value={m} onChange={(v) => setM(v)} options={cd.medidas.map((x) => ({ value: x, label: ROTULO_MEDIDA[x] }))} />}
          {avancado && <Button size="sm" variant="ghost" onClick={() => setTecnico((t) => !t)} aria-pressed={tecnico} data-testid="abrir-tecnico"><Code2 size={14} /> Visão por entidade</Button>}
        </div>
      </div>

      {cardsDim && cards && cards.categorias.length > 1 && (
        <div className={s.cards} role="group" aria-label={`Tipos de ${item.nome.toLowerCase()}`} data-testid="cartoes">
          <button type="button" className={s.card} aria-pressed={!cardSel} onClick={() => patch({ c: null, por: null })} data-testid="cartao-todos">
            <span className={s.cardName}>Todos</span>
            <span className={s.cardValue}>{infraModo ? "—" : comUnidade(totalSemCard?.v, m, true)}{!infraModo && m !== "quantidade" && <span className={s.cardSub}> {unidade}</span>}</span>
            <span className={s.cardSub}>{cards.categorias.length} {cardsDim === "a1" ? "tipos de bem" : "tipos"}</span>
          </button>
          {cards.categorias.map((c) => {
            const p = cardsPot?.categorias.find((x) => x.code === c.code);
            return (
              <button key={c.code} type="button" className={s.card} aria-pressed={cardSel === c.code} onClick={() => patch({ c: cardSel === c.code ? null : c.code, por: null })} data-testid={`cartao-${c.code}`}>
                <span className={s.cardName}>{c.label}</span>
                {/* no modo infraestrutura os cartões só escolhem o tipo: os números sem o recorte não são exibidos */}
                <span className={s.cardValue}>{infraModo ? "—" : comUnidade(c.v, m, true)}{!infraModo && m !== "quantidade" && <span className={s.cardSub}> {unidade}</span>}</span>
                <span className={s.cardSub}>{infraModo ? "ver no recorte" : p && p.v !== null ? fmtCompact(p.v, "potencia_kva") : totalSemCard?.v ? pct((c.v ?? 0) / totalSemCard.v) + " do total" : ""}</span>
              </button>
            );
          })}
        </div>
      )}

      {(essenciais.length > 0 || outras.length > 0) && (
        <div className={s.filters} role="group" aria-label="Características">
          <span className={s.filtersLabel}><SlidersHorizontal size={13} aria-hidden style={{ verticalAlign: -2 }} /> Características</span>
          {essenciais.map(filtroPick)}
          {outras.length > 0 && !mais && <button type="button" className={s.linkBtn} onClick={() => setMais(true)} data-testid="mais-caracteristicas">Mais características ({outras.length})</button>}
          {mais && outras.map(filtroPick)}
        </div>
      )}
      {chips.length > 0 && (
        <div className={s.chips} aria-label="Recorte aplicado" data-testid="chips-recorte">
          {chips.map((c) => <button key={c.k} type="button" className={s.chip} onClick={c.clear} aria-label={`Remover ${c.t}`}>{c.t} <X size={12} aria-hidden /></button>)}
          <button type="button" className={s.linkBtn} onClick={() => patch({ f: null, c: null, por: null })}>Limpar</button>
        </div>
      )}

      {plano && plano.tipo !== "cubo" && plano.tipo !== "territorial" ? (
        <RecorteInfra ds={ds} item={item} plano={plano as Exclude<Plano, { tipo: "cubo" } | { tipo: "territorial" }>} u={u} dists={[...S]} inventarios={inventarios} m={m} escopoNome={escopoNome} />
      ) : (<>
      {lacunas.estruturais.length > 0 && (
        <p className={fu.aviso} role="status" data-testid="guarda-vinculo">
          <Info size={14} aria-hidden />
          <span>{lacunas.estruturais.length} distribuidora(s) do escopo sem valor válido neste recorte, fora de todos os números desta medida (resumo, cartões, categorias, participações e CSV): {lacunas.estruturais.slice(0, 4).map((d) => `${ds.dist(d)?.sigla.replaceAll("_", " ") ?? d}: ${lacunas.motivos.get(d)}`).join("; ")}{lacunas.estruturais.length > 4 ? "…" : ""}. O total do escopo fica N/D.</span>
        </p>
      )}
      {lacunas.parciais.length > 0 && (
        <p className={fu.aviso} role="status" data-testid="guarda-vinculo-parcial">
          <Info size={14} aria-hidden />
          <span>Valores só com registros vinculados ao recorte; ficaram fora registros sem código identificável em {lacunas.parciais.length} distribuidora(s): {lacunas.parciais.slice(0, 4).map((x) => `${ds.dist(x.d)?.sigla.replaceAll("_", " ") ?? x.d} (${x.txt})`).join("; ")}{lacunas.parciais.length > 4 ? "…" : ""}.</span>
        </p>
      )}
      {divergentes.length > 0 && (
        <p className={fu.aviso} role="status" data-testid="guarda-cobertura"><Info size={14} aria-hidden />
          <span>A fonte com {Object.keys(terr).map((d) => ROTULO_UNIVERSAL[d as "area" | "municipio"].toLowerCase()).join(" e ")} não cobre toda a população deste ativo em {divergentes.length} distribuidora(s) do escopo{fora.length ? ` (sem ${fora.join(", ")})` : ""}: o total fica N/D e as categorias abaixo não incluem esses registros.</span>
        </p>
      )}
      <div className={s.summary} data-testid="resumo">
        <div className={s.sumCell}>
          <div className={s.sumLabel}>{ROTULO_MEDIDA[m]} · {escopoNome}</div>
          <div className={s.sumValue} data-testid="valor-recorte">{comUnidade(semValor.length ? null : total?.v, m)}</div>
          <div className={s.sumFoot}>{semValor.length ? `cobertura parcial da fonte em ${semValor.length} distribuidora(s)` : total ? (S.size > 1 ? `${total.n} de ${S.size} distribuidoras com o ativo` : total.n ? "valor da distribuidora" : "ativo não cadastrado") : "combinação sem cubo calculado"}{total?.nd ? ` · ${total.nd} sem valor nesta medida` : ""}{universal ? " · recorte universal" : ""}</div>
        </div>
        {pot && (
          <div className={s.sumCell}>
            <div className={s.sumLabel}>Potência nominal</div>
            <div className={s.sumValue} data-testid="valor-potencia">{comUnidade(potBloq.length ? null : pot.v, "potencia_kva")}</div>
            <div className={s.sumFoot}>{potBloq.length ? `sem valor válido em ${potBloq.length} distribuidora(s): ${gPot.bloq.get(potBloq[0])}` : pot.nd ? `${pot.nd} distribuidora(s) sem potência homologada fora da soma` : "mesmo recorte, medida separada"}</div>
          </div>
        )}
        {!brasil && temSelecao && (
          <div className={s.sumCell}>
            <div className={s.sumLabel}>Participação {noEscopo(escopo)}</div>
            <div className={s.sumValue} data-testid="part-escopo">{pct(part.noEscopo)}</div>
            <div className={s.sumFoot}>{part.noEscopo !== null ? `recorte ÷ total de ${item.nome.toLowerCase()} ${noEscopo(escopo)}` : part.motivo}</div>
          </div>
        )}
        {!brasil && (
          <div className={s.sumCell}>
            <div className={s.sumLabel}>Participação no Brasil
              <Explain title="Participação dupla" align="end" tecnico="no escopo = valor(escopo, recorte) / valor(escopo, população do ativo); no Brasil = valor(escopo, recorte) / valor(Brasil, mesmo recorte). Mesma medida e mesmo cubo exato."
                ressalva="Fica N/D quando a combinação não tem cubo calculado ou quando alguma distribuidora não tem valor homologado nesta medida.">
                Duas leituras diferentes: quanto o recorte representa dentro do escopo e quanto o escopo representa do Brasil nesse mesmo recorte. Os denominadores são distintos e não se comparam entre si.
              </Explain>
            </div>
            <div className={s.sumValue} data-testid="part-brasil">{pct(part.doBrasil)}</div>
            <div className={s.sumFoot}>{part.doBrasil !== null ? `${escopoNome} ÷ Brasil, mesmo recorte` : part.motivo}
              {part.doSubtotal !== null && <span className={s.sumSub} data-testid="part-subtotal">No subtotal nacional disponível ({rotuloSubtotalNacional(ds).replace(/^Subtotal de /, "")}): <b>{pct(part.doSubtotal)}</b>; não é a participação no Brasil.</span>}</div>
          </div>
        )}
        {partBr && (
          <div className={s.sumCell}>
            <div className={s.sumLabel}>Participação no total do Brasil</div>
            <div className={s.sumValue} data-testid="part-escopo">{pct(partBr.noEscopo)}</div>
            <div className={s.sumFoot}>{partBr.noEscopo !== null ? `recorte ÷ total de ${item.nome.toLowerCase()} no Brasil` : partBr.motivo}
              {partBr.noSubtotal !== null && <span className={s.sumSub} data-testid="part-subtotal">No subtotal das {rotuloSubtotalNacional(ds).replace(/^Subtotal de /, "")}: <b>{pct(partBr.noSubtotal)}</b>; não é a participação no Brasil.</span>}</div>
          </div>
        )}
      </div>

      {item.conceito === "transformadores" && !universal && <OndeInstalados ds={ds} dists={[...S]} />}

      {por && (
        <section className={s.analysis} aria-label="Análise por característica" data-testid="analise">
          <div className={s.analysisHead}>
            <div>
              <div className="headline" style={{ fontSize: "1rem" }}>{ROTULO_MEDIDA[m]} por {rot(por).toLowerCase()}</div>
              <div className="caption">{escopoNome} · {unidade}{fora.length ? ` · não inclui ${fora.join(", ")} (sem esse campo)` : ""}</div>
            </div>
            <div className={s.headActions}>
              <Picker label="Analisar por" value={por} compact width={240} options={porOpts.map((d) => ({ value: d, label: rot(d) }))} onChange={(v) => setPor(v)} testId="analisar-por" />
              <Button size="sm" onClick={exportCSV} data-testid="explorar-csv"><Download size={13} /> CSV</Button>
            </div>
          </div>
          {!dist || dist.categorias.length === 0 ? <EmptyState title="Sem dados no recorte">Nenhuma distribuidora do escopo tem este ativo com as características escolhidas.</EmptyState> : (
            <>
              <Barras data={dist.categorias.slice(0, 14)} m={m} onPick={(code) => por === cardsDim ? patch({ c: cardSel === code ? null : code, por: null }) : setFiltro(por, (user.filtro[por] ?? []).includes(code) ? [] : [code])} />
              <div className={s.tableScroll} tabIndex={0} role="region" aria-label="Tabela de categorias">
              <table className={s.table} data-testid="tabela-categorias">
                <caption className="sr-only">{ROTULO_MEDIDA[m]} por {rot(por)} em {escopoNome}</caption>
                <thead><tr><th scope="col">{rot(por)}</th><th scope="col">{ROTULO_MEDIDA[m]} ({unidade})</th><th scope="col">No recorte{completas ? "*" : ""}</th>{!brasil && <th scope="col">Do Brasil</th>}<th scope="col">Distribuidoras</th></tr></thead>
                <tbody>
                  {dist.categorias.map((c) => (
                    <tr key={c.code} className={s.row} tabIndex={0} aria-selected={(user.filtro[por] ?? []).includes(c.code) || (por === cardsDim && cardSel === c.code)}
                      onClick={() => por === cardsDim ? patch({ c: cardSel === c.code ? null : c.code, por: null }) : setFiltro(por, (user.filtro[por] ?? []).includes(c.code) ? [] : [c.code])}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }}>
                      <td>{c.label}{avancado && <span className={s.code}>{c.code}</span>}</td>
                      <td>{comUnidade(c.v, m).replace(` ${unidade}`, "")}</td>
                      <td>{parte(c.code) !== null ? <>{pct(parte(c.code))}<span className={s.share}><span className={s.shareFill} style={{ transform: `scaleX(${parte(c.code)})` }} /></span></> : "N/D"}</td>
                      {!brasil && <td>{c.v !== null && brMap.get(c.code) ? pct(c.v / (brMap.get(c.code) as number)) : "N/D"}</td>}
                      <td className="faint">{c.n}{c.nd ? ` · ${c.nd} N/D` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {completas && <p className={s.note} data-testid="parte-completas"><Info size={13} aria-hidden /><span>* Parte calculada sobre as {completas.size} distribuidoras com valor completo nesta medida; {Sv.size - completas.size} sem valor homologado ficam fora do numerador e do denominador.</span></p>}
              <p className={s.note}><Info size={13} aria-hidden /><span>“No recorte”: parte de cada categoria no total mostrado. {!brasil && "“Do Brasil”: parte do escopo no total brasileiro da mesma categoria. "}Clique numa linha para filtrar.</span></p>
            </>
          )}
        </section>
      )}

      </>)}

      {cfg.inventario && <InventarioObjetos ds={ds} tipo={cfg.inventario} dists={[...S]} u={u} />}
      {avancado && tecnico && (
        <div style={{ marginTop: 20 }}>
          <EntidadeTecnica ds={ds} entidades={[...cfg.entidades, ...(cfg.vinculos ?? [])]} dists={S} scope={S.size === 1 ? { tipo: "dist", id: [...S][0] } : { tipo: "brasil" }} u={u} />
        </div>
      )}
      <ObservacoesDados dists={[...S]} ativos={[item.id]} anos={[2025]} metricas={[m]} filtro={recorte.filtro} />
    </div>
  );
}

/** Instalações transformadoras: onde os equipamentos estão. Mostradas à parte, nunca somadas aos equipamentos. */
function OndeInstalados({ ds, dists }: { ds: Dataset; dists: number[] }) {
  const mt = ds.aggregate(dists, "UNTRMT", "quantidade"), at = ds.aggregate(dists, "UNTRAT", "quantidade");
  return (
    <p className={s.note} data-testid="onde-instalados"><Info size={13} aria-hidden />
      <span>Onde estão instalados: <b className="num">{fmt(mt.v)}</b> instalações transformadoras de distribuição e <b className="num">{fmt(at.v)}</b> de alta tensão no escopo. Instalações são o local do equipamento e não são somadas aos transformadores.</span>
    </p>
  );
}

function Barras({ data, m, onPick }: { data: Array<{ code: string; label: string; v: number | null }>; m: MedidaConceito; onPick: (code: string) => void }) {
  const build = useCallback((t: ChartTokens) => ({
    grid: { left: 8, right: 70, top: 10, bottom: 4, containLabel: true },
    tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.hairline, textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 },
      formatter: (q: { dataIndex: number }) => `<b>${data[q.dataIndex].label}</b><br/>${comUnidade(data[q.dataIndex].v, m)}${m === "quantidade" ? " itens" : ""}` },
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", inverse: true, data: data.map((c) => (c.label.length > 36 ? c.label.slice(0, 35) + "…" : c.label)), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.text2, fontFamily: t.font, fontSize: 11 } },
    series: [{ type: "bar", barWidth: 11, data: data.map((c) => ({ value: c.v, itemStyle: { color: c.v === null ? t.nd : t.accent, borderRadius: 3 } })),
      label: { show: true, position: "right", color: t.text2, fontFamily: t.font, fontSize: 11, formatter: (q: { dataIndex: number }) => fmtCompact(data[q.dataIndex].v, m) } }],
  }), [data, m]);
  return <EChart build={build} height={Math.max(140, data.length * 26 + 20)} ariaLabel="Distribuição por categoria; os valores estão na tabela abaixo" onClickIndex={(i) => onPick(data[i].code)} testId="chart-categorias" />;
}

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
import { coberturaNacional, NOTA_BRASIL_OBSERVADO } from "@/lib/cobertura-nacional";
import { agregar, agregarPorDist, dimsCompativeis, dimsDoRecorte, distribuicao, escolherCubo, escreverRecorte, foraDoCubo, juntar, lerRecorte, rotulo, type Categoria, type Recorte } from "@/lib/cubo";
import type { Dataset } from "@/lib/dataset";
import { useConceito } from "@/lib/data-context";
import { distsDoEscopo, noEscopo, rotuloEscopo, type Escopo } from "@/lib/escopo";
import { fmt, fmtCompact, toCSV } from "@/lib/format";
import type { ConceitoData, InventarioData, MedidaConceito, MenuItem } from "@/lib/types";
import {
  ativoEquivalente, codigoUniversal, codigoUniversalValido, escolherProjecao, escreverUniversal, CUBO_TERRITORIAL, LIMIAR_CUBO_COMPLETO, descreverFonte, dimsUniversaisAtivas, distsTerritoriais, divergenciasCobertura, ehTecnico, filtroTerritorial, lacunasVinculo, lerChaveInfra,
  MOTIVO_SEM_ALCANCE, planoUniversal, ROTULO_UNIVERSAL, UNIVERSAL_VAZIO, universalAtivo, type FiltroUniversal, type IndiceTerritorial, type Plano,
} from "@/lib/filtros-universais";
import { useIndiceProjecoes, useIndiceTerritorial, useTerritorial } from "@/lib/filtros-universais-hooks";
import fu from "@/components/filtros/filtros.module.css";
import { useQueryPatch, useQueryState } from "@/lib/url-state";
import { EntidadeTecnica } from "./EntidadeTecnica";
import { CoberturaObjetos, InventarioObjetos } from "./InventarioObjetos";
import { PorAtivoInfra } from "./PorAtivoInfra";
import { IndicadoresInfra } from "./IndicadoresInfra";
import s from "./explorar.module.css";

const pct = (x: number | null | undefined) => (x === null || x === undefined ? "N/D" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: x < 0.001 ? 3 : 1 })}%`);
const comUnidade = (v: number | null | undefined, m: MedidaConceito, compact = false) =>
  v === null || v === undefined ? "N/D" : `${compact ? fmtCompact(v, m) : fmt(v, m)}${m === "quantidade" ? "" : compact ? "" : ` ${UNIDADE[m]}`}`;

type Inv = Record<number, InventarioData | undefined>;
type SetU = (p: Partial<FiltroUniversal>) => void;
export function ConceitoPainel({ ds, item, escopo, avancado, u = UNIVERSAL_VAZIO, inventarios = {}, onU }: { ds: Dataset; item: MenuItem; escopo: Escopo; avancado: boolean; u?: FiltroUniversal; inventarios?: Inv; onU?: SetU }) {
  const cfg = ds.raw.conceitos!.conceitos[item.conceito!];
  const asset = useConceito(item.conceito!);
  const universal = universalAtivo(u);
  const indiceT = useIndiceTerritorial();
  const indice = universal ? indiceT.data : undefined;
  const [porQ0] = useQueryState("por");
  // NUC-33/38: Analisar por Subestação/Alimentador/Conjunto (e Município, quando o cubo nacional do conceito não o tem) usa o cubo
  // territorial de TODAS as DISTs do escopo — Brasil, grupo ou distribuidoras —, identificando cada elemento por (DIST, código)
  const distsEsc = useMemo(() => distsDoEscopo(ds, escopo), [ds, escopo]);
  // Codex R4 #1: só oferece o agrupamento por infraestrutura se o cubo territorial tiver TODAS as características já escolhidas
  // (inclusive o cartão); caso contrário a troca de fonte descartaria um filtro em silêncio e ampliaria a população
  const dimsTerr = indiceT.data?.conceitos[item.conceito!]?.dims;
  const [fQ] = useQueryState("f");
  const [cQ] = useQueryState("c");
  const [mQ] = useQueryState("m");
  const base0 = useMemo(() => recorteDe(item), [item]);
  const dimsEscolhidas = useMemo(() => {
    const ks = Object.entries(lerRecorte(fQ)).filter(([, v]) => v.length).map(([k]) => k);
    if (cQ && asset.data) { const { cardsDim } = cartoes(cfg, item, asset.data, cQ); if (cardsDim && asset.data.valores[cardsDim]?.includes(cQ)) ks.push(cardsDim); }
    return ks;
  }, [fQ, cQ, asset.data, cfg, item]);
  const terrCompat = !!dimsTerr && [...dimsEscolhidas, ...dimsDoRecorte(base0)].every((k) => dimsTerr.includes(k));
  const infraOpcoes = !!dimsTerr && terrCompat;
  // Município no Analisar por: pelo cubo nacional quando ele combina com o recorte; senão (ex.: Medidores) pelo cubo territorial
  const munNacional = !!asset.data && !!escolherCubo(asset.data, [...dimsEscolhidas, ...dimsDoRecorte(base0), "municipio"]);
  const agrupaveis = useMemo(() => [...DIMS_INFRA, ...(munNacional ? [] : ["municipio"])].filter((d) => dimsTerr?.includes(d)), [munNacional, dimsTerr]);
  const porInfra = infraOpcoes && agrupaveis.includes(porQ0);
  // a fonte é decidida antes de qualquer agregação, com os mesmos filtros que o painel aplicará: cubo nacional ou territorial
  const planoT = useMemo(() => {
    if (!asset.data || !indice?.conceitos[item.conceito!]) return null;
    const cd = asset.data;
    const { cardsDim, cardSel } = cartoes(cfg, item, cd, cQ);
    const m: MedidaConceito = cd.medidas.includes(mQ as MedidaConceito) ? (mQ as MedidaConceito) : cd.medidas[0];
    return planoUniversal(u, { cat: ds.raw.conceitos!, conceito: item.conceito!, base: base0, medida: m, nomeAtivo: item.nome, territorial: indice,
      individual: { ...lerRecorte(fQ), ...(cardSel && cardsDim ? { [cardsDim]: [cardSel] } : {}) } });
  }, [asset.data, indice, u, ds, item, cfg, fQ, cQ, mQ, base0]);
  const usaTerrU = planoT?.tipo === "territorial";
  const usaTerr = usaTerrU || porInfra;
  // recorte universal territorial: DISTs que contêm o recorte (completo); só o agrupamento: as DISTs do escopo
  const alcance = useMemo(() => (usaTerrU ? distsTerritoriais(u, indice) : porInfra ? new Set(distsEsc) : null), [usaTerrU, porInfra, u, indice, distsEsc]);
  /* NUC-38: acima de LIMIAR_CUBO_COMPLETO DISTs (Brasil, grupos grandes) o cubo é REDUZIDO às dimensões em uso — agrupamento,
   * características escolhidas, cartão, recorte do item e recorte universal —, sem limite de distribuidoras. Escolher outra
   * característica recarrega com a nova dimensão.
   * NUC-46/47: o cubo reduzido vem da projeção nacional materializada (um arquivo); com 2 a LIMIAR DISTs (grupos) a projeção
   * também substitui os cubos completos quando cobre as dimensões em uso. Uma DIST só continua com o cubo completo dela. */
  const dimsUsadas = useMemo(() => {
    if (!alcance || !dimsTerr || !asset.data) return null;
    const { cardsDim } = cartoes(cfg, item, asset.data, cQ);
    const ds0 = new Set([...(porInfra ? [porQ0] : []), ...dimsEscolhidas, ...dimsDoRecorte(base0), ...dimsUniversaisAtivas(u), ...(cardsDim ? [cardsDim] : [])]);
    return dimsTerr.filter((d) => ds0.has(d));
  }, [alcance, dimsTerr, asset.data, cfg, item, cQ, porInfra, porQ0, dimsEscolhidas, base0, u]);
  const grupoP = usaTerr && !!alcance && alcance.size > 1 && alcance.size <= LIMIAR_CUBO_COMPLETO;
  const ixP = useIndiceProjecoes(grupoP);
  const manter = useMemo(() => {
    if (!alcance || !dimsUsadas) return null;
    if (alcance.size > LIMIAR_CUBO_COMPLETO) return dimsUsadas;
    return grupoP && escolherProjecao(ixP.data, indiceT.data?.versao, item.conceito!, dimsUsadas) ? dimsUsadas : null;
  }, [alcance, dimsUsadas, grupoP, ixP.data, indiceT.data, item]);
  // só começa a baixar com as dimensões em uso conhecidas (conceito carregado) e, em grupos, com o índice das projeções lido:
  // antes, a primeira leva de cubos COMPLETOS era baixada e descartada assim que o conceito chegava
  const prontoT = !!asset.data && (!grupoP || !ixP.loading);
  const terrT = useTerritorial(usaTerr && alcance && prontoT ? indiceT.data : undefined, usaTerr ? [item.conceito!] : [], alcance, manter);
  if (asset.loading || indiceT.loading) return <LoadingBlock lines={6} label="Carregando o conceito" />;
  if (asset.error || !asset.data) return <EmptyState title="Conceito indisponível" tone="warn">{asset.error ?? "Arquivo do conceito não encontrado."}</EmptyState>;
  if (usaTerr) {
    if (!alcance) return <EmptyState title="Recorte sem fonte carregável" tone="warn">{MOTIVO_SEM_ALCANCE}.</EmptyState>;
    if (terrT.loading) return <div data-testid="carregando-territorial"><LoadingBlock lines={6} label={terrT.projecao ? `Carregando o resultado pré-calculado de ${terrT.total} distribuidoras` : terrT.total > LIMIAR_CUBO_COMPLETO ? `Carregando o cubo territorial: ${terrT.feitos} de ${terrT.total} distribuidoras` : "Carregando o cubo territorial das distribuidoras do recorte"} />
      {!terrT.projecao && terrT.total > LIMIAR_CUBO_COMPLETO && <p className="caption" role="status" aria-live="polite" data-testid="progresso-territorial">{terrT.feitos} de {terrT.total} distribuidoras carregadas; cada arquivo é reduzido às dimensões em uso assim que chega.</p>}</div>;
    const cdT = terrT.data[item.conceito!];
    if (terrT.error || !cdT) return <EmptyState title="Cubo territorial indisponível" tone="warn">{terrT.error ?? "Arquivo do cubo territorial não encontrado."} Nenhum número é exibido sem a fonte do recorte.</EmptyState>;
    return <Painel key={`${item.id}|t`} ds={ds} item={item} cfg={cfg} cd={cdT} cdNacional={asset.data} escopo={escopo} avancado={avancado} u={u} inventarios={inventarios} indice={indice} territorial parcial={!usaTerrU} infraOpcoes={infraOpcoes} agrupaveis={agrupaveis} onU={onU}
      dimsExtra={manter ? dimsTerr!.filter((d) => !manter.includes(d)) : []} />;
  }
  return <Painel key={item.id} ds={ds} item={item} cfg={cfg} cd={asset.data} cdNacional={asset.data} escopo={escopo} avancado={avancado} u={u} inventarios={inventarios} indice={indice} infraOpcoes={infraOpcoes} agrupaveis={agrupaveis} temTerritorial={!!dimsTerr} onU={onU} />;
}

/** Cartões: tipo patrimonial (ou outra categoria do conceito); se o item já fixa a categoria, os cartões passam ao tipo de bem (A1). */
function cartoes(cfg: NonNullable<Dataset["raw"]["conceitos"]>["conceitos"][string], item: MenuItem, cd: ConceitoData, cQ: string) {
  const fixa = !!cfg.categoria && (item.filtro?.[cfg.categoria]?.length ?? 0) > 0;
  const cardsDim = fixa ? (cfg.cubos.principal.includes("a1") ? "a1" : null) : cfg.categoria;
  const cardSel = cardsDim && cQ && cd.valores[cardsDim]?.includes(cQ) ? cQ : null;
  return { cardsDim, cardSel };
}

const DIMS_U = new Set(["area", "municipio", "sub", "ctmt", "conj"]);
const DIMS_INFRA = new Set(["sub", "ctmt", "conj"]);
/** características territoriais que gravam o estado do recorte universal (u_mun, u_area) — NUC-38 */
const DIMS_TERR_CARAC = new Set(["municipio", "area"]);
/** dimensões com centenas/milhares de categorias: Analisar por abre no Top 10 maiores (NUC-38) */
const RANK_DIMS = new Set(["sub", "ctmt", "conj", "municipio"]);
const PAGINA_CAT = 100;
const PLURAL: Record<string, string> = { sub: "subestações", ctmt: "alimentadores", conj: "conjuntos", municipio: "municípios" };
/** Opção "Por ativo" do Analisar por (NUC-34): agregação do inventário por tipo de ativo associado, não é dimensão do cubo. */
const POR_ATIVO = "__ativo";

function Painel({ ds, item, cfg, cd, cdNacional, escopo, avancado, u, inventarios, indice, territorial = false, parcial = false, infraOpcoes = false, agrupaveis = [], dimsExtra = [], temTerritorial = false, onU }: { ds: Dataset; item: MenuItem; cfg: NonNullable<Dataset["raw"]["conceitos"]>["conceitos"][string]; cd: ConceitoData; cdNacional: ConceitoData; escopo: Escopo; avancado: boolean; u: FiltroUniversal; inventarios: Inv; indice?: IndiceTerritorial; territorial?: boolean; parcial?: boolean; infraOpcoes?: boolean;
  /** dimensões que o Analisar por oferece pelo cubo territorial (NUC-33/38) */ agrupaveis?: string[];
  /** características do cubo territorial fora do cubo reduzido carregado (escopos grandes): continuam escolhíveis e recarregam o cubo */ dimsExtra?: string[];
  temTerritorial?: boolean; onU?: SetU }) {
  /* cubo territorial carregado só para AGRUPAR (sem recorte territorial): cobre apenas as DISTs do escopo, logo todo denominador
   * nacional vem do cubo nacional (cdBr); com recorte territorial universal o cubo cobre todas as DISTs que contêm o recorte. */
  const cdBr = territorial && parcial ? cdNacional : cd;
  const toast = useToast();
  const patch = useQueryPatch();
  const [fQ] = useQueryState("f");
  const [cQ] = useQueryState("c");
  const [mQ, setM] = useQueryState("m");
  const [porQ, setPor] = useQueryState("por");
  const [tecQ] = useQueryState("tec");
  // NUC-38: exibição do Analisar por — Top 10 maiores, Top 10 menores ou todos os registros (paginado)
  const [rkQ, setRk] = useQueryState("rk");
  const [pag, setPag] = useState<{ por: string; n: number }>({ por: "", n: PAGINA_CAT });
  // NUC-34/38: Subestações, Alimentadores, Circuitos AT e Conjuntos têm dois cartões — Todos (análise) e Por equipamento (inventário)
  const doisCartoes = !!cfg.inventario;
  const [visQ] = useQueryState("vis");
  const porEquip = doisCartoes && visQ === "equipamento";
  const [tecnico, setTecnico] = useState(() => Boolean(tecQ));

  const todasDims = useMemo(() => [...new Set([...Object.values(cd.cubos).flatMap((c) => c.dims), ...dimsExtra])], [cd, dimsExtra]);
  const base = useMemo(() => recorteDe(item), [item]);
  const user = useMemo<Recorte>(() => {
    const f = lerRecorte(fQ);
    // município/localização vivem no recorte universal (u_mun/u_area) quando há barra: nunca como filtro paralelo em f
    for (const k of Object.keys(f)) {
      if (!todasDims.includes(k)) { delete f[k]; continue; }
      // códigos territoriais válidos vivem no recorte universal; categorias técnicas (sem vínculo, não informado…) ficam aqui
      if (onU && DIMS_TERR_CARAC.has(k)) { f[k] = f[k].filter((c) => !codigoUniversalValido(k as "area", c)); if (!f[k].length) delete f[k]; }
    }
    return { filtro: f };
  }, [fQ, todasDims, onU]);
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
  const infraModo = !!plano && plano.tipo !== "cubo" && plano.tipo !== "territorial";
  const S = useMemo(() => new Set(distsDoEscopo(ds, escopo)), [ds, escopo]);
  const B = useMemo(() => new Set(ds.dists.map((d) => d.dist)), [ds]);
  const brasil = escopo.modo === "brasil";
  const nacionalIncompleto = coberturaNacionalIncompleta(ds, [...B]);
  // há recorte a medir: cartão, característica OU recorte universal (município, localização, infraestrutura)
  const temSelecao = !!cardSel || Object.values(user.filtro).some((v) => v.length) || universal;
  const escopoNome = rotuloEscopo(ds, escopo) + (brasil && nacionalIncompleto ? " · subtotal da base disponível" : "");

  /* NUC-38 — um único estado por dimensão: Subestação, Alimentador e Conjunto só na barra de recorte universal; Município e
   * Localização continuam nas Características (tela aprovada), mas o seletor grava o MESMO estado da barra (u_mun, u_area), de modo
   * que escolher num lugar aparece no outro e nenhum filtro paralelo contradiz ou apaga o outro. */
  const ehU = (d: string) => (onU ? DIMS_INFRA.has(d) : territorial ? DIMS_U.has(d) : d in filtroTerritorial(u));
  const viaU = (d: string) => !!onU && DIMS_TERR_CARAC.has(d);
  const ess = (ESSENCIAIS[item.conceito!] ?? []).filter((d) => todasDims.includes(d) && d !== cardsDim && !ehU(d));
  const fixadas = new Set([...Object.entries(base.filtro).filter(([, v]) => v.length === 1).map(([k]) => k), ...todasDims.filter(ehU)]);
  const outras = todasDims.filter((d) => !ess.includes(d) && d !== cardsDim && !fixadas.has(d));
  const essenciais = ess.filter((d) => !fixadas.has(d));
  const compat = useMemo(() => dimsCompativeis(cd, recorte), [cd, recorte]);
  const umU = (d: string) => DIMS_U.has(d) && u[d as keyof FiltroUniversal].length === 1;
  const porOpts = doisCartoes
    ? [...(cardsDim && compat.has(cardsDim) && !(recorte.filtro[cardsDim]?.length === 1) ? [cardsDim] : []), POR_ATIVO]
    : (() => {
      const xs = todasDims.filter((d) => !dimsExtra.includes(d) && compat.has(d) && !(recorte.filtro[d]?.length === 1) && !umU(d));
      // NUC-38: Município, Subestação, Alimentador e Conjunto em qualquer escopo (o cubo territorial carrega sob demanda)
      return [...xs, ...(infraOpcoes ? agrupaveis.filter((d) => !xs.includes(d) && !umU(d)) : [])];
    })();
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
  /* NUC-38: a guarda vale só para as DISTs que o recorte universal ALCANÇA (donas da infraestrutura escolhida, DISTs com registros
   * no município). Uma DIST sem nenhum registro no recorte (ex.: Certel, no RS, com Manaus escolhido) não tem valor no recorte e não
   * pode tornar N/D o total de outra distribuidora; ela entra como zero comprovado de ausência, não como dado faltante. */
  const alcanceU = useMemo(() => (universal && indice ? distsTerritoriais(u, indice) : null), [universal, indice, u]);
  const guardas = useCallback((med: MedidaConceito) => {
    const bloq = new Map<number, string>(), parciais: Array<{ d: number; txt: string }> = [];
    const dentro = (d: number) => S.has(d) && (!alcanceU || alcanceU.has(d));
    if (!plano) return { bloq, parciais };
    const dims = plano.tipo === "territorial" ? plano.geo : plano.tipo === "cubo" ? dimsUniversaisAtivas(u).filter((k) => k === "area" || k === "municipio") : [];
    const cid = plano.tipo === "territorial" ? CUBO_TERRITORIAL : cuboTotal;
    if (dims.length && cid && cd.medidas.includes(med)) {
      const pop = juntar(plano.tipo === "territorial" || plano.tipo === "cubo" ? plano.populacao : base, cardSel && cardsDim ? { filtro: { [cardsDim]: [cardSel] } } : { filtro: {} });
      for (const [d, xs] of lacunasVinculo(cd, cid, pop, dims, med)) {
        if (!dentro(d)) continue;
        if (xs.some((x) => x.sem >= x.total - 1e-9)) bloq.set(d, "a BDGD não identifica " + xs.map((x) => ROTULO_UNIVERSAL[x.dim].toLowerCase()).join(" e ") + " para este ativo");
        else parciais.push({ d, txt: xs.map((x) => pct(x.sem / x.total) + " sem " + ROTULO_UNIVERSAL[x.dim].toLowerCase()).join(", ") });
      }
    }
    if (cdNacional.medidas.includes(med)) {
      const nac = agregarPorDist(cdNacional, popNacional, med);
      if (nac) for (const [d, v] of nac) if (v === null && dentro(d) && !bloq.has(d)) bloq.set(d, "sem valor homologado nesta medida");
    }
    const eq = ativoEquivalente(ds.raw.conceitos!, item.conceito!, popNacional);
    for (const r of (eq ? ds.raw.ativosTotais?.[eq.id]?.[med] : null) ?? [])
      if (dentro(r[0]) && !bloq.has(r[0]) && r[2] !== "n" && (r[1] === null || r[2] === "b")) bloq.set(r[0], r[3] || "sem valor homologado nesta medida");
    return { bloq, parciais };
  }, [plano, u, cuboTotal, cd, cdNacional, base, popNacional, cardSel, cardsDim, S, ds, item, alcanceU]);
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
  /* NUC-37: "Do Brasil" usa a base nacional OBSERVADA e comparável — mesmas DISTs válidas na medida (Bv), mesmo ativo, medida,
   * categoria e recorte. Sem universo nacional completo o rótulo ganha * e a nota de cobertura; nunca é chamado de Brasil completo.
   * Fica N/D só com denominador ausente/zero, combinação sem cubo exato, DISTs sem valor homologado ou fonte sem cobertura. */
  const cobN = useMemo(() => coberturaNacional(ds), [ds]);
  // DISTs com valor N/D no recorte saem do numerador E do denominador (exclusão simétrica); as sem registro valem zero
  const okBr = useMemo(() => { const pd = agregarPorDist(cdBr, recorte, m); return new Set([...Bv].filter((d) => !pd || pd.get(d) !== null)); }, [cdBr, recorte, m, Bv]);
  const denBr = useMemo(() => agregar(cdBr, recorte, m, okBr), [cdBr, recorte, m, okBr]);
  /* NUC-38 — participação no escopo: recorte (com o recorte universal e as características) ÷ TOTAL do item no escopo, SEM o recorte
   * universal. O denominador vem do cubo nacional do conceito (o territorial carregado cobre só as DISTs alcançadas pelo recorte), nas
   * mesmas DISTs válidas e na mesma medida. Usar o próprio recorte territorial no denominador daria 100% artificial. */
  const parteNoEscopo = useCallback((dists: Set<number>) => {
    const a = agregar(cd, recorte, m, dists), b = agregar(cdNacional, base, m, dists);
    const motivo = !a || !b ? "combinação sem cubo calculado" : a.nd || b.nd ? "há distribuidoras sem valor homologado nesta medida" : !b.v ? "total do escopo zero ou indisponível" : null;
    return { valor: a?.v ?? null, totalEscopo: b?.v ?? null, noEscopo: !motivo && a && a.v !== null && b && b.v ? a.v / b.v : null, motivo };
  }, [cd, cdNacional, recorte, base, m]);
  const part = useMemo(() => {
    const r = parteNoEscopo(Sv);
    const numBr = agregar(cd, recorte, m, new Set([...Sv].filter((d) => okBr.has(d))));
    const doBrasil = !numBr || !denBr || numBr.v === null || !denBr.v ? null : numBr.v / denBr.v;
    return { ...r, valor: numBr?.v ?? null, brasil: denBr?.v ?? null, doBrasil,
      motivo: !numBr || !denBr ? "combinação sem cubo calculado" : !denBr.v ? "denominador nacional zero ou indisponível" : r.motivo };
  }, [cd, recorte, m, Sv, okBr, denBr, parteNoEscopo]);
  const foraBr = Bv.size - okBr.size;
  const partBr = useMemo(() => (brasil && temSelecao ? parteNoEscopo(Bv) : null), [parteNoEscopo, Bv, brasil, temSelecao]);
  const ast = nacionalIncompleto ? "*" : "";
  const baseNac = nacionalIncompleto ? `subtotal nacional observado (${okBr.size} distribuidoras com dado válido${foraBr ? `; ${foraBr} sem valor homologado fora do numerador e do denominador` : ""}; ${cobN.lacunas.length} de ${cobN.universoPeriodo} do período sem BDGD 2025)` : "Brasil";
  const cards = useMemo(() => (cardsDim ? distribuicao(cd, cardsDim, semCard, m, Sv) : null), [cd, cardsDim, semCard, m, Sv]);
  const cardsPot = useMemo(() => (cardsDim && m === "quantidade" && cd.medidas.includes("potencia_kva") ? distribuicao(cd, cardsDim, semCard, "potencia_kva", Sp) : null), [cd, cardsDim, semCard, m, Sp]);
  const totalSemCard = useMemo(() => agregar(cd, semCard, m, Sv), [cd, semCard, m, Sv]);
  const dist = por ? distribuicao(cd, por, recorte, m, Sv) : null;
  const distBr = por && !brasil && !DIMS_INFRA.has(por) ? distribuicao(cdBr, por, recorte, m, Bv) : null;
  const cubo = escolherCubo(cd, [...Object.keys(recorte.filtro).filter((k) => recorte.filtro[k].length), ...(por ? [por] : [])]);
  const fora = cubo ? foraDoCubo(cd, cubo) : [];
  /* NUC-38: fonte com município/localização que não traz todas as entidades do ativo (cubo de cobertura menor) = SUBTOTAL das entidades
   * cobertas, com a nota "não inclui ...", exatamente como a característica Município sempre foi apresentada (mesmo cubo nos dois lados
   * das participações). Fica N/D só a DIST sem vínculo identificável ou sem valor homologado (lacunas.estruturais). */
  const semValor = lacunas.estruturais;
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
  const brCat = new Map(distBr?.categorias.map((c) => [c.code, c]) ?? []);
  const doBr = (c: { code: string; v: number | null }) => { const b = brCat.get(c.code); return c.v !== null && b?.v ? c.v / b.v : null; };
  const motivoDoBr = (c: { code: string; v: number | null }) => { const b = brCat.get(c.code);
    return por && DIMS_INFRA.has(por) ? "categoria própria de uma distribuidora: não existe a mesma categoria no restante do Brasil" : !distBr ? "combinação sem cubo exato calculado" : c.v === null ? "categoria sem valor homologado no escopo" : !b || b.v === null ? "denominador nacional indisponível" : b.v === 0 ? "denominador nacional zero" : undefined; };
  const unidade = UNIDADE[m];
  /* NUC-38 — ranking: sobre TODAS as categorias do escopo (não sobre linhas já exibidas); N/D e baldes técnicos (sem código, código
   * sem cadastro, ambíguo, sem o campo) nunca entram como zero nem como objeto; empates de nome mostram a distribuidora e o código. */
  const multiDist = S.size > 1;
  const rotuloCat = (c: Categoria): Categoria => {
    if (!por || !DIMS_INFRA.has(por)) return c;
    const k = lerChaveInfra(c.code);
    return k && multiDist ? { ...c, label: `${c.label} · ${ds.dist(k.dist) ? ds.dist(k.dist)!.sigla.replaceAll("_", " ") : `DIST ${k.dist}`}` } : c;
  };
  const cats = useMemo(() => (dist?.categorias ?? []).map(rotuloCat), [dist, por, multiDist]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranqueavel = !!por && por !== POR_ATIVO && (RANK_DIMS.has(por) || cats.length > 15);
  const rk = ranqueavel ? (rkQ === "menores" || rkQ === "todos" || rkQ === "maiores" ? rkQ : RANK_DIMS.has(por) ? "maiores" : "todos") : "todos";
  const validas = cats.filter((c) => c.v !== null && !ehTecnico(c.code));
  const nSemValor = cats.filter((c) => c.v === null).length, nTec = cats.filter((c) => c.v !== null && ehTecnico(c.code)).length;
  const nPag = pag.por === por ? pag.n : PAGINA_CAT;
  const lista = rk === "maiores" ? validas.slice(0, 10) : rk === "menores" ? [...validas].sort((a, b) => (a.v as number) - (b.v as number)).slice(0, 10) : cats.slice(0, nPag);
  const at = ativo(ds, item.id);
  const rot = (dim: string) => (dim === POR_ATIVO ? "Por ativo" : DIMS_U.has(dim) ? ROTULO_UNIVERSAL[dim as "sub"] : ds.raw.conceitos!.dimensoes[dim]?.rotulo ?? dim);

  const setFiltro = (dim: string, vals: string[]) => {
    const f = { ...user.filtro, [dim]: vals };
    patch({ f: escreverRecorte(f) || null });
  };
  const opcoes = (dim: string): MultiOption[] => {
    // característica fora do cubo reduzido (escopo grande): códigos do catálogo nacional, sem número (o número exige o recorte; ao
    // escolher, o cubo é recarregado com a dimensão)
    if (dimsExtra.includes(dim)) return (cdNacional.valores[dim] ?? []).map((code) => ({ value: code, label: rotulo(cdNacional, dim, code, recorte), meta: "—", keywords: code }));
    const semDim: Recorte = { filtro: { ...recorte.filtro, [dim]: [] }, excluir: recorte.excluir };
    const d = distribuicao(cd, dim, semDim, m, Sv);
    const vals = new Map(d?.categorias.map((c) => [c.code, c.v]) ?? []);
    return (cd.valores[dim] ?? []).map((code) => ({ value: code, label: rotulo(cd, dim, code, recorte), meta: vals.has(code) ? comUnidade(vals.get(code), m, true) : "—", keywords: code }))
      .sort((a, b) => (vals.get(b.value) ?? -1) - (vals.get(a.value) ?? -1));
  };
  const filtroPick = (dim: string) => {
    const u1 = viaU(dim);
    const val = u1 ? [...u[dim as "municipio" | "area"], ...(user.filtro[dim] ?? [])] : user.filtro[dim] ?? [];
    const ok = compat.has(dim) || dimsExtra.includes(dim) || val.length > 0;
    return (
      <span key={dim} title={ok ? undefined : "Combinação sem cubo exato calculado: remova outro filtro para usar esta característica."} style={ok ? undefined : { opacity: 0.45, pointerEvents: "none" }}>
        <MultiPick disabled={!ok} label={rot(dim)} options={ok ? opcoes(dim) : []} value={val} onChange={(v) => {
            if (!u1) return setFiltro(dim, v);
            // uma única navegação: territoriais válidos -> recorte universal; categorias técnicas -> característica
            const uv = v.filter((c) => codigoUniversalValido(dim as "area", c)), fv = v.filter((c) => !codigoUniversalValido(dim as "area", c));
            patch({ ...escreverUniversal({ [dim]: uv }), f: escreverRecorte({ ...user.filtro, [dim]: fv }) || null });
          }} allLabel="Todos" testId={`filtro-${dim}`} width={dim === "municipio" ? 360 : 320} maxShown={400}
          footer={u1 ? <span>Mesmo filtro do recorte universal: vale para todos os ativos da tela.</span> : undefined} />
      </span>
    );
  };
  const [mais, setMais] = useState(false);
  const escolher = (code: string) => {
    if (!por) return;
    if (por === cardsDim) return patch({ c: cardSel === code ? null : code, por: null });
    if (DIMS_U.has(por) && onU) { const k = por as keyof FiltroUniversal; return onU({ [k]: u[k].includes(code) ? [] : [code] }); }
    setFiltro(por, (user.filtro[por] ?? []).includes(code) ? [] : [code]);
  };

  const exportCSV = () => {
    if (!dist || !por) return;
    const nome = `bdgd_2025-12-31_${item.id}_${por}_${m}_${escopo.modo === "brasil" ? "brasil" : escopo.modo === "grupo" ? `grupo-${escopo.grupo}` : "dists"}${universal ? "_recorte-universal" : ""}.csv`;
    // o recorte universal territorial já está em `recorte` (coluna "recorte"); a fonte cita o cubo usado
    downloadText(nome, toCSV(["data_base", "versao", "ativo", "escopo", "distribuidoras", "recorte", "dimensao", "codigo", "categoria", "medida", "unidade", "valor", "participacao_no_recorte", "participacao_brasil_mesma_categoria", "base_participacao_brasil", "denominador_brasil_mesma_categoria", "distribuidoras_no_denominador", "distribuidoras_com_valor", "distribuidoras_nd", "fonte", ...COLUNAS_OBSERVACOES, ...(universal ? ["status_resumo", "motivo_resumo", "distribuidoras_excluidas"] : [])],
      dist.categorias.map((c) => ["2025-12-31", ds.raw.release.release_id, item.nome, escopoNome, [...S].join(" "), escreverRecorte(recorte.filtro) || "(sem filtro)", rot(por), c.code, c.label, m, unidade, c.v,
        parte(c.code), brasil ? null : doBr(c), brasil ? "" : nacionalIncompleto ? "subtotal_nacional_observado" : "brasil_completo", brasil ? null : brCat.get(c.code)?.v ?? null, brasil ? null : brCat.get(c.code)?.n ?? null, c.n, c.nd,
        `BDGD 2025 (ANEEL); ${cfg.entidades.join(", ")}; DDA M10 / MCPSE${universal ? `; recorte universal ${codigoUniversal(u)} via ${fonteTxt}` : ""}`, ...camposObservacoes({ dists: [...S], ativos: [item.id], anos: [2025], metricas: [m], filtro: recorte.filtro }),
        ...(universal ? [semValor.length ? "parcial_total_nd" : lacunas.parciais.length ? "alerta_vinculo_parcial" : "completo",
          [...lacunas.estruturais.map((d) => `DIST ${d}: ${lacunas.motivos.get(d)}`), ...divergentes.filter((d) => !lacunas.motivos.has(d)).map((d) => `DIST ${d}: fonte sem cobertura de toda a população`), ...lacunas.parciais.map((x) => `DIST ${x.d}: ${x.txt}`)].join(" | "),
          semValor.join(" ")] : [])])));
    toast(`${nome} exportado`);
  };

  const chips = [...(cardSel && cardsDim ? [{ k: "card", t: `${rot(cardsDim)}: ${rotulo(cd, cardsDim, cardSel, recorte)}`, clear: () => patch({ c: null }) }] : []),
    ...(onU ? (["municipio", "area"] as const).filter((d) => u[d].length && todasDims.includes(d)).map((d) => ({ k: `u-${d}`, t: `${rot(d)}: ${u[d].length === 1 ? rotulo(cd, d, u[d][0], recorte) : `${u[d].length} valores`}`, clear: () => onU({ [d]: [] }) })) : []),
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

      {doisCartoes && (
        <div className={s.cards} role="group" aria-label={`Modo de visualização de ${item.nome.toLowerCase()}`} data-testid="cartoes">
          <button type="button" className={s.card} aria-pressed={!porEquip} onClick={() => patch({ vis: null })} data-testid="cartao-todos">
            <span className={s.cardName}>Todos</span>
            <span className={s.cardValue}>{infraModo ? "—" : comUnidade(semValor.length ? null : total?.v, m, true)}</span>
            <span className={s.cardSub}>{cardSel && cardsDim ? `${rot(cardsDim)}: ${rotulo(cd, cardsDim, cardSel, recorte)}` : `análise por ${cardsDim ? rot(cardsDim).toLowerCase() : "característica"} ou por ativo`}</span>
          </button>
          <button type="button" className={s.card} aria-pressed={porEquip} onClick={() => patch({ vis: "equipamento", por: null })} data-testid="cartao-por-equipamento">
            <span className={s.cardName}>Por equipamento</span>
            <span className={s.cardValue}>Tabela</span>
            <span className={s.cardSub}>cada {cfg.inventario === "sub" ? "subestação" : cfg.inventario === "ctmt" ? "alimentador" : cfg.inventario === "conj" ? "conjunto" : "circuito"} com todos os ativos associados{S.size > 1 ? `, ${S.size} distribuidoras` : ""}</span>
          </button>
        </div>
      )}
      {!doisCartoes && cardsDim && cards && cards.categorias.length > 1 && (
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
          <button type="button" className={s.linkBtn} onClick={() => patch({ f: null, c: null, por: null, ...(onU && (u.municipio.length || u.area.length) ? { u_mun: null, u_area: null } : {}) })}>Limpar</button>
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
          <span>A fonte com {Object.keys(terr).map((d) => ROTULO_UNIVERSAL[d as "area" | "municipio"].toLowerCase()).join(" e ")} não cobre toda a população deste ativo em {divergentes.length} distribuidora(s) do escopo{fora.length ? ` (sem ${fora.join(", ")})` : ""}: os valores são o subtotal das entidades cobertas pela fonte, nunca o total do ativo.</span>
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
            <div className={s.sumLabel}>Participação no Brasil{ast}
              <Explain title="Participação dupla" align="end" tecnico="no escopo = valor(escopo, recorte) / valor(escopo, população do ativo); no Brasil = valor(escopo, recorte) / valor(Brasil, mesmo recorte). Mesma medida e mesmo cubo exato."
                ressalva="Fica N/D quando a combinação não tem cubo calculado ou quando alguma distribuidora não tem valor homologado nesta medida.">
                Duas leituras diferentes: quanto o recorte representa dentro do escopo e quanto o escopo representa do Brasil nesse mesmo recorte. Os denominadores são distintos e não se comparam entre si.
              </Explain>
            </div>
            <div className={s.sumValue} data-testid="part-brasil">{pct(part.doBrasil)}</div>
            <div className={s.sumFoot} data-testid="part-brasil-base">{part.doBrasil !== null ? `${escopoNome} ÷ ${baseNac}, mesmo recorte: ${comUnidade(part.valor, m)} de ${comUnidade(part.brasil, m)}` : part.motivo}
              {part.doBrasil !== null && nacionalIncompleto && <span className={s.sumSub} data-testid="part-subtotal">* {NOTA_BRASIL_OBSERVADO}</span>}</div>
          </div>
        )}
        {partBr && (
          <div className={s.sumCell}>
            <div className={s.sumLabel}>Participação no total do Brasil{ast}</div>
            <div className={s.sumValue} data-testid="part-escopo">{pct(partBr.noEscopo)}</div>
            <div className={s.sumFoot}>{partBr.noEscopo !== null ? `recorte ÷ total de ${item.nome.toLowerCase()} na base ${nacionalIncompleto ? "nacional observada" : "do Brasil"}: ${comUnidade(partBr.valor, m)} de ${comUnidade(partBr.totalEscopo, m)}` : partBr.motivo}
              {partBr.noEscopo !== null && nacionalIncompleto && <span className={s.sumSub} data-testid="part-subtotal">* {NOTA_BRASIL_OBSERVADO}</span>}</div>
          </div>
        )}
      </div>

      {item.conceito === "transformadores" && !universal && <OndeInstalados ds={ds} dists={[...S]} />}
      {cfg.inventario && S.size > 1 && <CoberturaObjetos ds={ds} tipo={cfg.inventario} dists={[...S]} />}

      {por && !porEquip && (
        <section className={s.analysis} aria-label="Análise por característica" data-testid="analise">
          <div className={s.analysisHead}>
            <div>
              <div className="headline" style={{ fontSize: "1rem" }}>{por === POR_ATIVO ? `Ativos associados ${cfg.inventario === "sub" ? "às subestações" : cfg.inventario === "ctmt" ? "aos alimentadores" : cfg.inventario === "conj" ? "aos conjuntos" : "aos circuitos"}, por tipo` : `${ROTULO_MEDIDA[m]} por ${rot(por).toLowerCase()}`}</div>
              <div className="caption">{escopoNome} · {unidade}{fora.length ? ` · não inclui ${fora.join(", ")} (sem esse campo)` : ""}</div>
              {temTerritorial && !infraOpcoes && <div className="caption" data-testid="infra-indisponivel">Subestação, alimentador e conjunto ficam fora do “Analisar por” enquanto houver característica escolhida que o cubo por infraestrutura não traz ({Object.keys(user.filtro).filter((k) => user.filtro[k].length).map(rot).join(", ") || "cartão escolhido"}): remova-a para agrupar sem perder o filtro.</div>}
              {DIMS_INFRA.has(por) && <div className="caption" data-testid="infra-vinculo">Agrupado pelo campo {por.toUpperCase()} do próprio registro na BDGD (ou da instalação/unidade vinculada), sem inferir pelo cadastro de outro objeto; cada {ROTULO_UNIVERSAL[por as "sub"].toLowerCase()} é identificado(a) por distribuidora e código.</div>}
            </div>
            <div className={s.headActions}>
              {ranqueavel && <Segmented label="Exibir" size="sm" value={rk} onChange={(v) => setRk(v)} testId="ranking"
                options={[{ value: "maiores", label: "Top 10 maiores" }, { value: "menores", label: "Top 10 menores" }, { value: "todos", label: "Todos" }]} />}
              <Picker label="Analisar por" value={por} compact width={240} options={porOpts.map((d) => ({ value: d, label: rot(d) }))} onChange={(v) => setPor(v)} testId="analisar-por" />
              {por !== POR_ATIVO && <Button size="sm" onClick={exportCSV} data-testid="explorar-csv"><Download size={13} /> CSV</Button>}
            </div>
          </div>
          {por === POR_ATIVO ? (
            <PorAtivoInfra ds={ds} tipo={cfg.inventario!} escopo={[...S]} base={[...B]} u={u} categoria={cardSel} rotuloCategoria={cardSel && cardsDim ? `${rot(cardsDim).toLowerCase()} ${rotulo(cd, cardsDim, cardSel, recorte)}` : undefined}
              nacionalIncompleto={nacionalIncompleto} escopoNome={escopoNome} brasil={brasil}
              bloqueioCaracteristica={Object.entries(user.filtro).some(([k, v]) => v.length && k !== cardsDim) ? "O inventário por objeto não traz as características escolhidas; remova-as para ver os ativos associados." : undefined} />
          ) : !dist || dist.categorias.length === 0 ? <EmptyState title="Sem dados no recorte">Nenhuma distribuidora do escopo tem este ativo com as características escolhidas.</EmptyState> : (
            <>
              <Barras data={rk === "todos" ? cats.slice(0, 14) : lista} m={m} onPick={escolher} />
              <div className={s.tableScroll} tabIndex={0} role="region" aria-label="Tabela de categorias">
              <table className={s.table} data-testid="tabela-categorias">
                <caption className="sr-only">{ROTULO_MEDIDA[m]} por {rot(por)} em {escopoNome}</caption>
                <thead><tr><th scope="col">{rot(por)}</th><th scope="col">{ROTULO_MEDIDA[m]} ({unidade})</th><th scope="col">No recorte{completas ? "*" : ""}</th>{!brasil && <th scope="col" title={nacionalIncompleto ? NOTA_BRASIL_OBSERVADO : undefined}>Do Brasil{ast}</th>}<th scope="col">Distribuidoras</th></tr></thead>
                <tbody>
                  {lista.map((c) => (
                    <tr key={c.code} className={s.row} tabIndex={0} aria-selected={(user.filtro[por] ?? []).includes(c.code) || (por === cardsDim && cardSel === c.code) || (DIMS_U.has(por) && u[por as keyof FiltroUniversal].includes(c.code))}
                      onClick={() => escolher(c.code)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }}>
                      <td>{c.label}{(avancado || DIMS_INFRA.has(por)) && <span className={s.code}>{DIMS_INFRA.has(por) ? lerChaveInfra(c.code)?.chave ?? c.code : c.code}</span>}</td>
                      <td>{comUnidade(c.v, m).replace(` ${unidade}`, "")}</td>
                      <td>{parte(c.code) !== null ? <>{pct(parte(c.code))}<span className={s.share}><span className={s.shareFill} style={{ transform: `scaleX(${parte(c.code)})` }} /></span></> : "N/D"}</td>
                      {!brasil && <td data-testid={`do-brasil-${c.code}`} title={doBr(c) !== null ? `${comUnidade(c.v, m)} ÷ ${comUnidade(brCat.get(c.code)?.v, m)} (${brCat.get(c.code)?.n} distribuidoras no denominador)` : motivoDoBr(c)}>{doBr(c) !== null ? pct(doBr(c)) : <>N/D<span className="sr-only">: {motivoDoBr(c)}</span></>}</td>}
                      <td className="faint">{c.n}{c.nd ? ` · ${c.nd} N/D` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {rk !== "todos" && <p className="caption" data-testid="ranking-nota">{rk === "maiores" ? "10 maiores" : "10 menores"} de {validas.length.toLocaleString("pt-BR")} {validas.length === 1 ? rot(por).toLowerCase() : PLURAL[por] ?? rot(por).toLowerCase()} com valor válido no escopo inteiro, pela medida escolhida ({ROTULO_MEDIDA[m].toLowerCase()}){nSemValor ? `; ${nSemValor} sem valor homologado ficam fora do ranking` : ""}{nTec ? `; ${nTec} grupo(s) sem vínculo identificável (sem código, código sem cadastro ou ambíguo) não são ${PLURAL[por] ?? rot(por).toLowerCase()} e ficam fora` : ""}. O CSV traz todas.</p>}
              {rk === "todos" && cats.length > nPag && <p className="caption" data-testid="categorias-paginadas">Mostrando {nPag.toLocaleString("pt-BR")} de {cats.length.toLocaleString("pt-BR")} pela ordem decrescente. <button type="button" className={s.linkBtn} onClick={() => setPag({ por: por!, n: nPag + PAGINA_CAT })} data-testid="mostrar-mais">Mostrar mais {PAGINA_CAT}</button> · <button type="button" className={s.linkBtn} onClick={() => setPag({ por: por!, n: cats.length })}>Mostrar todos</button> · o CSV traz todas.</p>}
              {!brasil && nacionalIncompleto && <p className={s.note} data-testid="nota-brasil-observado"><Info size={13} aria-hidden /><span>* {NOTA_BRASIL_OBSERVADO} Base: {cobN.processadas} distribuidoras com BDGD 2025 no pacote; {cobN.lacunas.length} de {cobN.universoPeriodo} do período sem BDGD 2025.</span></p>}
              {completas && <p className={s.note} data-testid="parte-completas"><Info size={13} aria-hidden /><span>* Parte calculada sobre as {completas.size} distribuidoras com valor completo nesta medida; {Sv.size - completas.size} sem valor homologado ficam fora do numerador e do denominador.</span></p>}
              <p className={s.note}><Info size={13} aria-hidden /><span>“No recorte”: parte de cada categoria no total mostrado. {!brasil && `“Do Brasil${ast}”: parte do escopo no total ${nacionalIncompleto ? "nacional observado" : "brasileiro"} da mesma categoria, mesmo recorte. `}Clique numa linha para filtrar.</span></p>
            </>
          )}
        </section>
      )}

      </>)}

      {/* Infraestrutura, cartão Todos: classificação por indicador, complementar ao "Analisar por" (produto pré-calculado no ETL) */}
      {cfg.inventario && doisCartoes && !porEquip && (
        <IndicadoresInfra ds={ds} tipo={cfg.inventario} dists={[...S]} u={u} escopoNome={escopoNome} categoria={cardSel}
          rotuloCategoria={cardSel && cardsDim ? `${rot(cardsDim)}: ${rotulo(cd, cardsDim, cardSel, recorte)}` : undefined}
          bloqueioCaracteristica={Object.entries(user.filtro).some(([k, v]) => v.length && k !== cardsDim) ? "Os indicadores por objeto não trazem as características escolhidas; remova-as para classificar os objetos." : undefined} />
      )}
      {cfg.inventario && (!doisCartoes || porEquip) && <InventarioObjetos ds={ds} tipo={cfg.inventario} dists={[...S]} u={u} />}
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

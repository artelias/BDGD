"use client";
import { Patrimonio } from "./Patrimonio";
import { Code2 } from "lucide-react";
import { motion } from "motion/react";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { FiltrosUniversais } from "@/components/filtros/FiltrosUniversais";
import { ativoEquivalente, codigoUniversalValido, distsDaInfra, distsTerritoriais, escreverUniversal, MAX_DISTS_RELACOES, opcoesCoerentes, podarInfra, universalAtivo } from "@/lib/filtros-universais";
import { escreverRecorte, lerRecorte } from "@/lib/cubo";
import { useFiltroUniversal, useIndiceTerritorial, useInventarios, useRelacoes } from "@/lib/filtros-universais-hooks";
import { ConceitoPainel } from "@/components/explorar/ConceitoPainel";
import { EntidadeTecnica } from "@/components/explorar/EntidadeTecnica";
import { EscopoSeletor } from "@/components/explorar/EscopoSeletor";
import { DataError, EmptyState, LoadingBlock, useToast } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { Segmented } from "@/components/ui/Segmented";
import { fmtCompact } from "@/lib/format";
import { itensMenu, recorteDe, totalAtivo } from "@/lib/ativos";
import type { Dataset } from "@/lib/dataset";
import { useData } from "@/lib/data-context";
import { distsDoEscopo, escreverEscopo, lerEscopo, type Escopo } from "@/lib/escopo";
import { useStoredValue } from "@/lib/hooks";
import type { MenuItem } from "@/lib/types";
import { CIRCUITOS, ehCircuito, menuUnificado } from "@/lib/menu-infra";
import { useQueryPatch, useQueryState } from "@/lib/url-state";
import p from "./pages.module.css";
import s from "@/components/explorar/explorar.module.css";

export function Explorar() {
  const data = useData();
  if (data.status === "loading") return <LoadingBlock lines={6} />;
  if (data.status === "error") return <DataError error={data.error} />;
  if (!data.ds.raw.conceitos) return <EmptyState title="Catálogo de ativos indisponível" tone="warn">O pacote publicado não contém o catálogo de conceitos.</EmptyState>;
  return <ExplorarReady ds={data.ds} />;
}

/** item padrão a partir de um link antigo por entidade (?ent=UCBT): o conceito que contém a entidade */
function itemDaEntidade(ds: Dataset, ent: string): MenuItem | undefined {
  const cat = ds.raw.conceitos!;
  const itens = itensMenu(ds);
  const porConceito = itens.find((i) => i.conceito && !i.filtro && !i.excluir && (cat.conceitos[i.conceito].entidades.includes(ent) || cat.conceitos[i.conceito].vinculos?.includes(ent)));
  return porConceito ?? itens.find((i) => i.tecnico?.includes(ent));
}

function ExplorarReady({ ds }: { ds: Dataset }) {
  const patch = useQueryPatch();
  const [ativoQ] = useQueryState("ativo");
  const [entQ] = useQueryState("ent");
  const [escopoQ] = useQueryState("escopo", "brasil");
  const [distsQ] = useQueryState("dists");
  const [avRaw, setAv] = useStoredValue("bdgd.explorar.avancado", "0");
  const avancado = avRaw === "1" || !!entQ;
  const menu = useMemo(() => menuUnificado(ds.raw.conceitos!.menu as Array<{ grupo: string; itens: MenuItem[] }>), [ds]);
  const itens = itensMenu(ds);
  const item = itens.find((i) => i.id === ativoQ) ?? (entQ ? itemDaEntidade(ds, entQ) : undefined) ?? itens.find((i) => i.id === "transformadores") ?? itens[0];
  const escopo = useMemo(() => lerEscopo(ds, escopoQ, distsQ), [ds, escopoQ, distsQ]);
  const dists = useMemo(() => distsDoEscopo(ds, escopo), [ds, escopo]);
  const S = useMemo(() => new Set(dists), [dists]);
  /* Recorte universal (NUC-26/38): barra própria, separada das Características, preservada ao trocar de ativo, análise ou gráfico.
   * Vale em Brasil, Grupo e Distribuidoras: os elementos de infraestrutura vêm do índice nacional (todas as DISTs do escopo),
   * identificados por (DIST, código). As relações observadas (opções coerentes) são lidas só das DISTs envolvidas na seleção. */
  const { u: uUrl, set: setU, limpar: limparU } = useFiltroUniversal();
  // links antigos (f=municipio:… / f=area:…): valem como recorte universal JÁ no primeiro desenho, enquanto a URL é reescrita abaixo
  const [fQ] = useQueryState("f");
  const u = useMemo(() => {
    const f = lerRecorte(fQ);
    const mun = (f.municipio ?? []).filter((c) => codigoUniversalValido("municipio", c)), area = (f.area ?? []).filter((c) => codigoUniversalValido("area", c));
    if (!mun.length && !area.length) return uUrl;
    const un = (a: string[], b: string[]) => [...new Set([...a, ...b])];
    return { ...uUrl, municipio: un(uUrl.municipio, mun), area: un(uUrl.area, area) };
  }, [uUrl, fQ]);
  const universal = universalAtivo(u);
  const infraDists = useMemo(() => distsDaInfra(u), [u]);
  const indice = useIndiceTerritorial().data;
  const distsSel = useMemo(() => { const t = distsTerritoriais(u, indice); return t ? [...t].filter((d) => S.has(d)).sort((a, b) => a - b) : []; }, [u, indice, S]);
  const relacoes = useRelacoes(indice, distsSel.length <= MAX_DISTS_RELACOES ? distsSel : []);
  const coerentes = useMemo(() => (relacoes.data.length ? opcoesCoerentes(relacoes.data, u) : undefined), [relacoes.data, u]);
  // inventários por DIST só das donas dos elementos escolhidos (rótulos e fonte de inventário); nunca o escopo inteiro
  const inventarios = useInventarios(infraDists ? [...infraDists] : []);
  // troca de escopo: conserva o que continua válido; elementos de infraestrutura de DISTs fora do novo escopo saem COM aviso
  const toast = useToast();
  useEffect(() => {
    if (escopo.modo === "brasil") return;
    const p = podarInfra(u, new Set(dists));
    if (!p) return;
    const fora = (["sub", "ctmt", "conj"] as const).reduce((n, k) => n + (p[k] ? u[k].length - p[k]!.length : 0), 0);
    setU(p);
    toast(`${fora} elemento(s) de infraestrutura de distribuidoras fora do novo escopo saíram do recorte universal`);
  }, [escopoQ, distsQ]); // eslint-disable-line react-hooks/exhaustive-deps
  // links antigos com município/localização como característica (f=municipio:…): passam à barra de recorte universal, um único estado
  useEffect(() => {
    const f = lerRecorte(fQ);
    // só os códigos territoriais válidos migram; categorias técnicas (sem vínculo, não informado…) continuam característica
    const municipio = (f.municipio ?? []).filter((c) => codigoUniversalValido("municipio", c)), area = (f.area ?? []).filter((c) => codigoUniversalValido("area", c));
    if (!municipio.length && !area.length) return;
    const resto = { ...f, municipio: (f.municipio ?? []).filter((c) => !municipio.includes(c)), area: (f.area ?? []).filter((c) => !area.includes(c)) };
    patch({ f: escreverRecorte(resto) || null, ...escreverUniversal({ ...(municipio.length ? { municipio: [...new Set([...u.municipio, ...municipio])] } : {}), ...(area.length ? { area: [...new Set([...u.area, ...area])] } : {}) }) });
  }, [fQ]); // eslint-disable-line react-hooks/exhaustive-deps

  const irRef = useRef<(id: string) => void>(() => {});
  const ir = (id: string) => patch({ ativo: id, ent: null, f: null, c: null, m: null, por: null, inv: null, inv_dist: null, tec: null, a1: null, c1: null, a2: null, ind: null, ind_rk: null, ind_sel: null }, true);
  const setEscopo = (e: Escopo) => { const w = escreverEscopo(e); patch({ escopo: w.escopo, dists: w.dists, inv: null, inv_dist: null }); };
  // total do ativo principal do item no escopo, para orientar a navegação
  const resumo = useCallback((i: MenuItem) => {
    // NUC-27: o número do menu só aparece se o ativo tiver EXATAMENTE a população do item (ex.: o item Consumidores
    // inclui todas as situações; o ativo "consumidores" só as ativadas — números diferentes na mesma tela)
    const a = i.conceito ? ativoEquivalente(ds.raw.conceitos!, i.conceito, recorteDe(i)) : undefined;
    // com recorte universal, o total do menu (sem o recorte) não é exibido para não sugerir um número filtrado
    if (!a || universal) return "";
    const t = totalAtivo(ds, a.id, dists);
    return t.v === null ? "" : `${fmtCompact(t.v, a.medida)}`;
  }, [ds, universal, dists]);
  const resumos = useMemo(() => Object.fromEntries(menu.flatMap((g) => g.itens.map((i) => [i.id, resumo(i)]))), [menu, resumo]);
  useEffect(() => { irRef.current = ir; });
  const irEstavel = useCallback((id: string) => irRef.current(id), []);
  const alternarAv = useCallback(() => setAv(avancado ? "0" : "1"), [setAv, avancado]);

  return (
    <>
      <header className={`${p.head} rise`}>
        <div className="eyebrow">Ativo → tipo → medida → características</div>
        <h1 className="display" style={{ marginTop: 8 }}>Explorar ativos</h1>
        <p className="lede">Escolha um ativo e veja sua composição por tipo patrimonial e por características oficiais, no Brasil, num grupo econômico ou em distribuidoras específicas.</p>
      </header>

      <EscopoSeletor ds={ds} value={escopo} onChange={setEscopo} />
      <div style={{ marginTop: 10 }}>
        <FiltrosUniversais ds={ds} u={u} onChange={setU} onLimpar={limparU} escopoInfra={dists} testId="explorar-universal" coerentes={coerentes} territorial={!!indice} />
      </div>

      <div className={s.layout}>
        <Trilho menu={menu} itemId={item.id} resumos={resumos} avancado={avancado} onIr={irEstavel} onAvancado={alternarAv} />

        <div style={{ minWidth: 0 }}>
          <div className={s.mobileMenu} style={{ marginBottom: 12 }}>
            <Picker label="Ativo" value={ehCircuito(item.id) ? CIRCUITOS[0].id : item.id} onChange={(v) => ir(ehCircuito(v) && ehCircuito(item.id) ? item.id : v)} testId="menu-mobile"
              options={menu.flatMap((g) => g.itens.map((i) => ({ value: i.id, label: i.nome, group: g.grupo, meta: resumos[i.id] })))} />
            <button type="button" className={s.advancedMobile} aria-pressed={avancado} onClick={() => setAv(avancado ? "0" : "1")} data-testid="modo-avancado-mobile">
              <Code2 size={14} aria-hidden /> Modo avançado · {avancado ? "ligado" : "desligado"}
            </button>
          </div>
          {item.tecnico ? (
            <section aria-labelledby="tec-titulo">
              <div className="eyebrow">Registros declarados</div>
              <h2 className={s.title} id="tec-titulo" data-testid="conceito-titulo">{item.nome}</h2>
              <p className={s.desc}>{item.descricao}</p>
              <EntidadeTecnica ds={ds} entidades={entQ && item.tecnico.includes(entQ) ? [entQ, ...item.tecnico.filter((e) => e !== entQ)] : item.tecnico}
                dists={S} scope={dists.length === 1 ? { tipo: "dist", id: dists[0] } : { tipo: "brasil" }} u={u} />
            </section>
          ) : (<>
            {ehCircuito(item.id) && (
              <div style={{ marginBottom: 10 }} data-testid="circuitos-nivel">
                <Segmented label="Circuitos: alimentadores de média tensão ou circuitos de alta tensão" size="sm" value={item.id} onChange={(v) => patch({ ativo: v, f: null, c: null, m: null, por: null, inv: null, inv_dist: null, inv_ativo: null, ind: null, ind_sel: null }, true)}
                  options={CIRCUITOS.map((c) => ({ value: c.id, label: c.label }))} testId="circuitos-segmentado" />
              </div>
            )}
            <ConceitoPainel ds={ds} item={item} escopo={escopo} avancado={avancado} u={u} inventarios={inventarios.data} onU={setU} />
          </>)}
        </div>
      </div>
      <Patrimonio />
    </>
  );
}

/** Menu lateral de ativos. Isolado e memorizado: o indicador animado (layoutId) faz a biblioteca de animação medir o layout da
 *  página inteira a cada renderização; antes, cada atualização do painel (dados chegando, URL) disparava essa medição — no celular
 *  simulado, ~0,45 s de CPU por abertura do Analisar por Alimentador no Brasil. Agora só re-renderiza quando o item muda. */
const Trilho = memo(function Trilho({ menu, itemId, resumos, avancado, onIr, onAvancado }: {
  menu: Array<{ grupo: string; itens: MenuItem[] }>; itemId: string; resumos: Record<string, string>; avancado: boolean; onIr: (id: string) => void; onAvancado: () => void;
}) {
  const atual = (id: string) => id === itemId || (ehCircuito(id) && ehCircuito(itemId));
  return (
    <nav className={s.rail} aria-label="Ativos">
      {menu.map((g) => (
        <div key={g.grupo}>
          <div className={s.railGroup}>{g.grupo}</div>
          {g.itens.map((i) => (
            <button key={i.id} type="button" className={s.railItem} aria-current={atual(i.id)} onClick={() => onIr(ehCircuito(i.id) && ehCircuito(itemId) ? itemId : i.id)} data-testid={`menu-${ehCircuito(i.id) ? "circuitos" : i.id}`}>
              {atual(i.id) && <motion.span layoutId="ativo-sel" className={s.railActive} transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
              <span>{i.nome}</span><span className={s.railMeta}>{resumos[i.id]}</span>
            </button>
          ))}
        </div>
      ))}
      <button type="button" className={s.railItem} aria-pressed={avancado} onClick={onAvancado} data-testid="modo-avancado" style={{ marginTop: 14 }}>
        <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Code2 size={14} aria-hidden /> Modo avançado</span><span className={s.railMeta}>{avancado ? "ligado" : "desligado"}</span>
      </button>
    </nav>
  );
});

"use client";
import { Patrimonio } from "./Patrimonio";
import { Code2 } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo } from "react";
import { ativoEquivalente, distsDaInfra, MAX_DISTS_INFRA, opcoesCoerentes, podarInfra, UNIVERSAL_VAZIO } from "@/lib/filtros-universais";
import { useFiltroUniversal, useIndiceTerritorial, useInventarios, useRelacoes } from "@/lib/filtros-universais-hooks";
import { ConceitoPainel } from "@/components/explorar/ConceitoPainel";
import { EntidadeTecnica } from "@/components/explorar/EntidadeTecnica";
import { EscopoSeletor } from "@/components/explorar/EscopoSeletor";
import { DataError, EmptyState, LoadingBlock } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { fmtCompact } from "@/lib/format";
import { itensMenu, recorteDe, totalAtivo } from "@/lib/ativos";
import type { Dataset } from "@/lib/dataset";
import { useData } from "@/lib/data-context";
import { distsDoEscopo, escreverEscopo, lerEscopo, type Escopo } from "@/lib/escopo";
import { useStoredValue } from "@/lib/hooks";
import type { MenuItem } from "@/lib/types";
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
  const menu = ds.raw.conceitos!.menu;
  const itens = itensMenu(ds);
  const item = itens.find((i) => i.id === ativoQ) ?? (entQ ? itemDaEntidade(ds, entQ) : undefined) ?? itens.find((i) => i.id === "transformadores") ?? itens[0];
  const escopo = useMemo(() => lerEscopo(ds, escopoQ, distsQ), [ds, escopoQ, distsQ]);
  const dists = useMemo(() => distsDoEscopo(ds, escopo), [ds, escopo]);
  const S = useMemo(() => new Set(dists), [dists]);
  /* Explorar mantém a tela de antes (sem a barra de recorte universal). Subestação, Alimentador e Conjunto entram só nas
   * Características e no Analisar por (NUC-33); a escolha fica na URL (u_sub, u_ctmt, u_conj) e é preservada ao trocar de ativo.
   * Localização e município seguem como características comuns do ativo. */
  const { u: uUrl, set: setU } = useFiltroUniversal();
  const u = useMemo(() => ({ ...UNIVERSAL_VAZIO, sub: uUrl.sub, ctmt: uUrl.ctmt, conj: uUrl.conj }), [uUrl]);
  const universal = u.sub.length + u.ctmt.length + u.conj.length > 0;
  const infraDists = useMemo(() => distsDaInfra(u), [u]);
  const indice = useIndiceTerritorial().data;
  const escopoInfra = escopo.modo !== "brasil" ? dists : infraDists ? [...infraDists] : [];
  const relacoes = useRelacoes(indice, escopoInfra.length <= MAX_DISTS_INFRA ? escopoInfra : []);
  const coerentes = useMemo(() => (relacoes.data.length ? opcoesCoerentes(relacoes.data, u) : undefined), [relacoes.data, u]);
  const inventarios = useInventarios([...(escopoInfra.length <= MAX_DISTS_INFRA ? escopoInfra : []), ...(infraDists ?? [])]);
  useEffect(() => {
    if (escopo.modo === "brasil") return;
    const p = podarInfra(u, new Set(dists));
    if (p) setU(p);
  }, [escopoQ, distsQ]); // eslint-disable-line react-hooks/exhaustive-deps

  const ir = (id: string) => patch({ ativo: id, ent: null, f: null, c: null, m: null, por: null, inv: null, inv_dist: null, tec: null, a1: null, c1: null, a2: null }, true);
  const setEscopo = (e: Escopo) => { const w = escreverEscopo(e); patch({ escopo: w.escopo, dists: w.dists, inv: null, inv_dist: null }); };
  // total do ativo principal do item no escopo, para orientar a navegação
  const resumo = (i: MenuItem) => {
    // NUC-27: o número do menu só aparece se o ativo tiver EXATAMENTE a população do item (ex.: o item Consumidores
    // inclui todas as situações; o ativo "consumidores" só as ativadas — números diferentes na mesma tela)
    const a = i.conceito ? ativoEquivalente(ds.raw.conceitos!, i.conceito, recorteDe(i)) : undefined;
    // com recorte universal, o total do menu (sem o recorte) não é exibido para não sugerir um número filtrado
    if (!a || universal) return "";
    const t = totalAtivo(ds, a.id, dists);
    return t.v === null ? "" : `${fmtCompact(t.v, a.medida)}`;
  };

  return (
    <>
      <header className={`${p.head} rise`}>
        <div className="eyebrow">Ativo → tipo → medida → características</div>
        <h1 className="display" style={{ marginTop: 8 }}>Explorar ativos</h1>
        <p className="lede">Escolha um ativo e veja sua composição por tipo patrimonial e por características oficiais, no Brasil, num grupo econômico ou em distribuidoras específicas.</p>
      </header>

      <EscopoSeletor ds={ds} value={escopo} onChange={setEscopo} />

      <div className={s.layout}>
        <nav className={s.rail} aria-label="Ativos">
          {menu.map((g) => (
            <div key={g.grupo}>
              <div className={s.railGroup}>{g.grupo}</div>
              {g.itens.map((i) => (
                <button key={i.id} type="button" className={s.railItem} aria-current={i.id === item.id} onClick={() => ir(i.id)} data-testid={`menu-${i.id}`}>
                  {i.id === item.id && <motion.span layoutId="ativo-sel" className={s.railActive} transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
                  <span>{i.nome}</span><span className={s.railMeta}>{resumo(i)}</span>
                </button>
              ))}
            </div>
          ))}
          <button type="button" className={s.railItem} aria-pressed={avancado} onClick={() => setAv(avancado ? "0" : "1")} data-testid="modo-avancado" style={{ marginTop: 14 }}>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Code2 size={14} aria-hidden /> Modo avançado</span><span className={s.railMeta}>{avancado ? "ligado" : "desligado"}</span>
          </button>
        </nav>

        <div style={{ minWidth: 0 }}>
          <div className={s.mobileMenu} style={{ marginBottom: 12 }}>
            <Picker label="Ativo" value={item.id} onChange={ir} testId="menu-mobile"
              options={menu.flatMap((g) => g.itens.map((i) => ({ value: i.id, label: i.nome, group: g.grupo, meta: resumo(i) })))} />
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
          ) : (
            <ConceitoPainel ds={ds} item={item} escopo={escopo} avancado={avancado} u={u} inventarios={inventarios.data} onU={setU} escopoInfra={escopoInfra} coerentes={coerentes} />
          )}
        </div>
      </div>
      <Patrimonio />
    </>
  );
}

"use client";
import { ArrowRight, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState, LoadingBlock } from "@/components/ui/Feedback";
import { Picker } from "@/components/ui/Picker";
import { Segmented } from "@/components/ui/Segmented";
import { COR_GRUPO, nf, razao, useClusters, useConjuntosCluster, useEvolucao, useIndiceClusters, type Grupo } from "@/lib/confiabilidade/clusters";
import type { EstadoConf } from "@/lib/confiabilidade/estado";
import type { Indice } from "@/lib/confiabilidade/tipos";
import { DestaquesEmpresa } from "./DestaquesEmpresa";
import { GruposComparaveis } from "./GruposComparaveis";
import { LinkMetodologia } from "./LinkMetodologia";
import s from "./conf.module.css";

/* NUC-43 (homologação de 03/12: "não encontrei os clusters") — aba própria "Grupos comparáveis", com rota direta
 * (?aba=grupos&ano=2025&foco=<dist>-<conjunto>). Só APRESENTA o produto já auditado (clusters/clusters.json, conjuntos.json,
 * evolucao.json): perfil por grupo e ano (medianas e quartis pré-calculados), referência real de excelência e de evolução. Nenhum
 * cálculo novo de grupo; DEC/FEC não formam os grupos, só descrevem o resultado. A posição do conjunto é a ordem exata entre os pares
 * elegíveis do mesmo grupo e ano (apuração de 12 meses com limite publicado). */
const pct = (v: number | null | undefined) => (typeof v === "number" ? `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%` : "N/D");

export function AbaGrupos({ indice, e }: { indice: Indice; e: EstadoConf }) {
  const cl = useClusters(), cc = useConjuntosCluster(), ev = useEvolucao();
  const idx = useIndiceClusters(cc.dados);
  const [grupos, setGrupos] = useState<string[]>([]);
  const dists = useMemo(() => new Map(indice.distribuidoras.map((d) => [d.dist, d])), [indice]);
  const ano = cl.dados?.anos.includes(e.ano) ? e.ano : cl.dados?.ano_referencia ?? e.ano;
  const ind = e.ind, I = ind === "dec" ? "DEC" : "FEC";
  const foco = e.foco;
  const linhaFoco = foco ? idx.get(`${foco.dist}:${foco.conj}:${ano}`) ?? null : null;
  // conjuntos da distribuidora escolhida, no ano (para o seletor)
  const distFoco = foco?.dist ?? null;
  const conjDaDist = useMemo(() => {
    if (distFoco === null || !cc.dados) return [];
    return [...idx.values()].filter((l) => l.dist === distFoco && l.ano === ano)
      .map((l) => ({ c: l.c, n: cc.dados!.nomes[`${l.dist}:${l.c}`] ?? l.c, cl: l.cl }))
      .sort((a, b) => a.n.localeCompare(b.n, "pt-BR"));
  }, [idx, distFoco, ano, cc.dados]);
  // ordem exata do conjunto entre os pares elegíveis do mesmo grupo e ano (menor razão = 1º)
  const posicao = useMemo(() => {
    if (!linhaFoco || typeof linhaFoco.cl !== "number" || linhaFoco.cl <= 0 || !linhaFoco.des) return null;
    const lim = ind === "dec" ? "ld" : "lf";
    const vF = razao(linhaFoco[ind], linhaFoco[lim]);
    if (vF === null) return null;
    const pares = [...idx.values()].filter((l) => l.ano === ano && l.cl === linhaFoco.cl && l.des).map((l) => razao(l[ind], l[lim])).filter((x): x is number => x !== null);
    return { ordem: pares.filter((x) => x < vF).length + 1, total: pares.length, valor: vF };
  }, [linhaFoco, idx, ano, ind]);
  if (cl.carregando || cc.carregando) return <LoadingBlock label="Carregando os grupos de contexto" />;
  if (!cl.dados || !cc.dados) return <EmptyState title="Grupos de contexto indisponíveis" tone="warn">{cl.erro ?? cc.erro}</EmptyState>;
  const P = cl.dados;
  const reais = P.grupos.filter((g) => g.id > 0).sort((a, b) => a.id - b.id), atip = P.grupos.find((g) => g.id === 0);
  const nomeDist = (d: number) => dists.get(d)?.nome ?? `DIST ${d}`;
  const grupoFoco = linhaFoco && typeof linhaFoco.cl === "number" ? P.grupos.find((g) => g.id === linhaFoco.cl) : undefined;
  const excFoco = grupoFoco && grupoFoco.id > 0 ? P.excelencia[String(grupoFoco.id)] : undefined;
  const candidatos = foco && ev.dados ? ev.dados.candidatos[`${foco.dist}:${foco.conj}`] ?? [] : [];
  const comparar = (b: string | null, bref: "ideal" | null = null) => foco && e.set({ aba: "comparar", a: `${foco.dist}-${foco.conj}`, b, bref, ano }, true);
  const alternar = (id: number) => { const k = String(id); setGrupos(grupos.length === 1 && grupos[0] === k ? [] : [k]); };

  const cartao = (g: Grupo) => {
    const pf = P.grupos.find((x) => x.id === g.id)!.perfil[String(ano)] ?? {}, df = g.desfecho?.[String(ano)];
    const exc = g.id > 0 ? P.excelencia[String(g.id)] : undefined;
    const ativo = grupos.includes(String(g.id));
    return (
      <article key={g.id} className={s.bloco} data-testid={`grupo-card-${g.id}`} aria-current={ativo || grupoFoco?.id === g.id} style={{ borderTop: `4px solid ${COR_GRUPO[g.id % COR_GRUPO.length]}`, minWidth: 0 }}>
        <p className={s.blocoTitulo}>{g.id === 0 ? "Atípicos" : `Grupo ${g.id}`}{grupoFoco?.id === g.id ? " · grupo do conjunto escolhido" : ""}</p>
        <p className={s.blocoSub} style={{ minHeight: "2.6em" }}>{g.id === 0 ? "Distantes de todos os centros: sem grupo homogêneo, fora das referências" : g.rotulo}</p>
        <div className={s.kpis} style={{ marginTop: 4 }}>
          <div className={s.kpi}><div className={s.kpiRotulo}>Conjuntos em {ano}</div><div className={s.kpiValor} data-testid={`grupo-n-${g.id}`}>{nf(pf.uc?.n, 0)}</div></div>
          <div className={s.kpi}><div className={s.kpiRotulo}>{I} mediano</div><div className={s.kpiValor} data-testid={`grupo-${ind}-${g.id}`}>{nf(pf[ind]?.mediana)}</div><div className={s.kpiSub}>p25–p75: {nf(pf[ind]?.p25)}–{nf(pf[ind]?.p75)} · {nf(pf[ind]?.n, 0)} elegíveis</div></div>
          <div className={s.kpi}><div className={s.kpiRotulo}>{I} ÷ limite mediano</div><div className={s.kpiValor}>{pct((ind === "dec" ? df?.dec_lim : df?.fec_lim)?.mediana)}</div></div>
        </div>
        <p className="caption" style={{ marginTop: 8, lineHeight: 1.5 }}>
          Medianas: {nf(pf.uc?.mediana, 0)} UC · {nf(pf.km_mt?.mediana, 0)} km MT · {nf(pf.uc_por_km2?.mediana, 1)} UC/km² · {pct(pf.pct_uc_rural?.mediana)} não urbano
          {exc?.validada ? <><br />{exc.alerta ? "Referência real sob ressalva: " : "Referência real de excelência: "}<b>{exc.n}</b> ({dists.get(exc.dist!)?.sigla ?? exc.dist}){exc.alerta && <><br /><strong>Atenção:</strong> {exc.alerta}. Depende de parecer regulatório (NUC-7){exc.sensibilidade?.sem_valor_oficial_zero && !exc.sensibilidade.sem_valor_oficial_zero.mesma ? <>; sem valor oficial zero, a referência seria <b>{exc.sensibilidade.sem_valor_oficial_zero.n}</b></> : ""}.</>}{exc.alerta_piora && <><br /><strong>Atenção:</strong> {exc.alerta_piora}.</>}</> : g.id > 0 ? <><br />Sem referência de excelência validada</> : null}
        </p>
        <button type="button" className={s.link} onClick={() => alternar(g.id)} aria-pressed={ativo} data-testid={`grupo-filtrar-${g.id}`}>{ativo ? "Mostrar todos os grupos no gráfico" : "Ver só este grupo no gráfico"}</button>
      </article>
    );
  };

  return (
    <section aria-labelledby="ag-titulo" data-testid="aba-grupos">
      <div className={s.secaoTopo}><h2 className="headline" id="ag-titulo">Grupos comparáveis · {ano}</h2></div>
      <p className={s.blocoSub} style={{ maxWidth: "80ch" }}>
        Os {reais.length} grupos reúnem conjuntos de <b>contexto operacional parecido</b>: porte, rede MT, densidade e ruralidade em {P.ano_referencia}.
        <b> DEC e FEC não entram na formação</b>: descrevem o resultado de cada grupo. Grupo não é nota: nenhum grupo é “melhor” por ter DEC menor.
      </p>
      <div className={s.filtros} role="toolbar" aria-label="Ano e indicador dos grupos">
        <Segmented label="Ano" size="sm" value={String(ano)} onChange={(v) => e.set({ ano: v })} options={P.anos.map((a) => ({ value: String(a), label: String(a) }))} testId="ag-ano" />
        <Segmented label="Indicador" size="sm" value={ind} onChange={(v) => e.set({ ind: v === "dec" ? null : v })} options={[{ value: "dec", label: "DEC" }, { value: "fec", label: "FEC" }]} testId="ag-ind" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))", gap: 12, marginTop: 12 }} data-testid="grupos-cards">
        {reais.map(cartao)}
        {atip && cartao(atip)}
      </div>

      <div className={s.bloco} style={{ marginTop: 18 }} data-testid="ag-foco">
        <p className={s.blocoTitulo}>Onde está um conjunto entre os seus pares?</p>
        <div className={s.filtros} role="toolbar" aria-label="Escolha de empresa e conjunto">
          <Picker label="Empresa" compact width={260} value={distFoco !== null ? String(distFoco) : null} placeholder="Escolher empresa" searchPlaceholder="Buscar distribuidora" testId="ag-empresa"
            options={[...indice.distribuidoras].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((d) => ({ value: String(d.dist), label: d.nome, meta: d.sigla }))}
            onChange={(v) => e.set({ foco: `${v}-0` })} />
          <Picker label="Conjunto" compact width={280} value={foco && foco.conj ? String(foco.conj) : null} placeholder={distFoco === null ? "Escolha a empresa" : "Escolher conjunto"} searchPlaceholder="Buscar conjunto" testId="ag-conjunto"
            options={conjDaDist.map((x) => ({ value: x.c, label: x.n, meta: x.cl === null ? "sem grupo" : x.cl === 0 ? "atípico" : `G${x.cl}` }))}
            onChange={(v) => distFoco !== null && e.set({ foco: `${distFoco}-${v}` })} />
        </div>
        {!foco || !foco.conj ? <p className="caption">Escolha uma empresa e um conjunto para ver o grupo, a posição entre os pares e as referências reais. O conjunto também fica destacado no gráfico abaixo.</p>
          : !linhaFoco ? <p className="caption">Este conjunto não tem registro em {ano} no produto de grupos.</p> : (
          <div data-testid="ag-foco-resultado">
            <p style={{ margin: "6px 0" }}><b>{cc.dados.nomes[`${foco.dist}:${foco.conj}`] ?? foco.conj}</b> · {nomeDist(foco.dist)} · {grupoFoco ? (grupoFoco.id === 0 ? "Atípico (sem grupo homogêneo)" : `Grupo ${grupoFoco.id}`) : "Sem grupo (contexto incompleto)"}{linhaFoco.motivo ? ` · ${linhaFoco.motivo}` : ""}</p>
            <div className={s.kpis}>
              <div className={s.kpi}><div className={s.kpiRotulo}>{I} em {ano}</div><div className={s.kpiValor}>{nf(linhaFoco[ind] as number)}</div></div>
              <div className={s.kpi}><div className={s.kpiRotulo}>{I} ÷ limite</div><div className={s.kpiValor}>{linhaFoco.des ? pct(razao(linhaFoco[ind], linhaFoco[ind === "dec" ? "ld" : "lf"])) : "N/D"}</div></div>
              <div className={s.kpi}><div className={s.kpiRotulo}>{I} mediano do grupo</div><div className={s.kpiValor}>{grupoFoco ? nf(grupoFoco.perfil[String(ano)]?.[ind]?.mediana) : "N/D"}</div></div>
              <div className={s.kpi}><div className={s.kpiRotulo}>Posição entre os pares ({I} ÷ limite)</div><div className={s.kpiValor} data-testid="ag-posicao">{posicao ? `${posicao.ordem}º de ${posicao.total}` : "N/D"}</div><div className={s.kpiSub}>{posicao ? "1º = menor razão no grupo" : "sem grupo, atípico ou sem 12 meses e limite"}</div></div>
            </div>
            <div className={s.acoes} style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
              {excFoco?.validada && <button type="button" className={s.link} data-testid="ag-cmp-excelencia" onClick={() => comparar(`${excFoco.dist}-${excFoco.c}`)}>{excFoco.alerta ? "Comparar com referência sob ressalva" : "Comparar com a excelência do grupo"}: {excFoco.n} ({dists.get(excFoco.dist!)?.sigla}) <ArrowRight size={13} aria-hidden /></button>}
              {candidatos.length > 0 ? <button type="button" className={s.link} data-testid="ag-cmp-evolucao" onClick={() => comparar(`${candidatos[0].dist}-${candidatos[0].c}`, "ideal")}>Comparar com quem melhorou 2024→2025: {candidatos[0].n} ({dists.get(candidatos[0].dist)?.sigla}, melhora em {candidatos[0].melhora}) <ArrowRight size={13} aria-hidden /></button>
                : <span className="caption" data-testid="ag-sem-evolucao">Sem conjunto real elegível que melhorou de 2024 para 2025 no mesmo grupo.</span>}
              <button type="button" className={s.link} data-testid="ag-cmp-livre" onClick={() => comparar(null)}>Abrir no Comparador A × B <ArrowRight size={13} aria-hidden /></button>
            </div>
          </div>)}
      </div>

      <DestaquesEmpresa indice={indice} e={e} produto={P} idx={idx} />

      <GruposComparaveis indice={indice} e={e} grupos={grupos} onGrupos={setGrupos} foco={foco && foco.conj ? `${foco.dist}:${foco.conj}` : null} nacional />
      <p className={s.nota}><Info size={13} aria-hidden />Associação não é causa; módulo exploratório, não regulatório. <LinkMetodologia e={e} secao="conf-met-limitacoes">Método e limitações →</LinkMetodologia></p>
    </section>
  );
}


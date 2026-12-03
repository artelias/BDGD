"use client";

import { useEffect, useMemo, useState } from "react";
import { DATA_ROOT } from "@/lib/data-context";
import { DataError, LoadingBlock, downloadText } from "@/components/ui/Feedback";
import { lerCenariosReferenciais, type CenariosReferenciaProduto } from "@/lib/cenarios-referenciais";
import { lerPrecosDistribuicao, type PrecoDistribuicao } from "@/lib/precos-distribuicao";
import s from "./painel.module.css";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const LIMITE = 6;
const fmtCentavos = (valor: number) => moeda.format(valor / 100);
const csvCampo = (v: string | number) => '"' + String(v).replaceAll('"','""') + '"';
const categorias: Record<string, string> = { postes: "Postes", trafo_dist: "Transformadores de distribuição", condutores: "Condutores", protecoes: "Proteção", conjuntos_aereos: "Conjuntos aéreos completos" };
type ClasseFonte = "compras" | "orcamento";
type Registro = PrecoDistribuicao & { classeFonte: ClasseFonte; id: string };
const classeRotulo: Record<ClasseFonte, string> = {
  compras: "Compras, atas e propostas",
  orcamento: "Custo orçamentário público (não contratado)",
};

/** Busca comercial por referências realmente publicadas; não é simulador nem avaliação monetária da BDGD. */
export function ConsultaPrecos() {
  const [dados, setDados] = useState<Registro[] | null>(null);
  const [erro, setErro] = useState("");
  const [categoria, setCategoria] = useState("");
  const [regiao, setRegiao] = useState("");
  const [classe, setClasse] = useState("");
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(0);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [quantidade, setQuantidade] = useState(10);
  const [produto, setProduto] = useState<CenariosReferenciaProduto | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erroCenario, setErroCenario] = useState("");

  useEffect(() => {
    const controle = new AbortController();
    const lerCsv = async (nome: string) => {
      const r = await fetch(DATA_ROOT + "/inteligencia-patrimonial/" + nome, { signal: controle.signal });
      if (!r.ok) throw Error("Não foi possível obter a fonte de preços: " + nome);
      return lerPrecosDistribuicao(await r.text());
    };
    Promise.all([lerCsv("precos-distribuicao.csv"), lerCsv("precos-seop-pa-2024.csv")])
      .then(([compras, orcamentos]) => {
        if (!controle.signal.aborted) {
          setDados([
            ...compras.map((x,i) => ({ ...x, classeFonte: "compras" as const, id: "compras-" + String(i+1).padStart(3,"0") })),
            ...orcamentos.map((x,i) => ({ ...x, classeFonte: "orcamento" as const, id: "orcamento-" + String(i+1).padStart(3,"0") })),
          ]);
          setErro("");
        }
      })
      .catch(e => { if (!controle.signal.aborted) setErro(e instanceof Error ? e.message : "Falha de leitura de preços."); });
    return () => controle.abort();
  }, []);

  const regioes = useMemo(() => [...new Set((dados ?? []).map(x => x.regiao))].sort((a,b)=>a.localeCompare(b, "pt-BR")), [dados]);
  const tipos = useMemo(() => [...new Set((dados ?? []).map(x => x.categoria))].sort((a,b)=>a.localeCompare(b,"pt-BR")), [dados]);
  const filtrados = useMemo(() => {
    const termos = normalizar(busca).trim().split(/\s+/).filter(Boolean);
    return (dados ?? []).filter(x => {
      if (categoria && x.categoria !== categoria) return false;
      if (regiao && x.regiao !== regiao) return false;
      if (classe && x.classeFonte !== classe) return false;
      const ficha = normalizar([x.descricao, x.categoria, x.regiao, x.fonte, x.escopo, x.origem].join(" "));
      return termos.every(t => ficha.includes(t));
    });
  }, [dados, categoria, regiao, classe, busca]);

  const mudar = (setter: (v: string) => void, valor: string) => { setter(valor); setPagina(0); };
  const exibidos = filtrados.slice(pagina * LIMITE, (pagina + 1) * LIMITE);
  const paginas = Math.ceil(filtrados.length / LIMITE);
  const abrirSimulacao = async (id: string) => {
    if (selecionado === id) { setSelecionado(null); return; }
    setSelecionado(id);
    setQuantidade(10);
    setErroCenario("");
    if (produto) return;
    setCarregando(true);
    try {
      const r = await fetch(DATA_ROOT + "/inteligencia-patrimonial/cenarios-referenciais.json");
      if (!r.ok) throw Error("Arquivo de cenários pré-calculados indisponível.");
      setProduto(lerCenariosReferenciais(await r.json()));
    } catch (e) { setErroCenario(e instanceof Error ? e.message : "Não foi possível abrir o cenário."); }
    finally { setCarregando(false); }
  };
  const exportarMemoria = (item: Registro) => {
    const ref = produto?.referencias.find(x => x.id === item.id);
    if (!ref) return;
    const centavos = ref.subtotais_centavos[String(quantidade)];
    if (!Number.isSafeInteger(centavos)) return;
    const cabecalho = ["tipo_cenario","referencia_id","categoria","descricao","quantidade","unidade","preco_unitario_brl","subtotal_nominal_brl","mes_base","escopo","natureza_fonte","documento_origem","item_documental","limitacoes"];
    const linha = ["Quantidade hipotética predefinida - item único",ref.id,ref.categoria,ref.descricao,
      quantidade,ref.unidade,(ref.preco_unitario_centavos/100).toFixed(2).replace(".",","),
      (centavos/100).toFixed(2).replace(".",","),ref.mes_base,ref.escopo,ref.classe_fonte,
      ref.url,ref.origem,ref.limitacoes];
    downloadText("cenario_documental_"+ref.id+"_"+quantidade+".csv",cabecalho.map(csvCampo).join(";")+"\r\n"+linha.map(csvCampo).join(";"));
  };

  return <section className={s.box} data-testid="consulta-precos-distribuicao" aria-labelledby="consulta-precos-titulo">
    <h3 id="consulta-precos-titulo" style={{ margin: "0 0 6px", fontSize: "1.13rem" }}>Consulta rápida de preços de ativos</h3>
    <p className="muted">Preços documentais de compras, atas, propostas e tabelas públicas de custos orçamentários, por especificação e local. Valores propostos ou comprados não são intercambiáveis com custos orçamentários de referência.</p>
    {erro ? <DataError error={erro}/> : !dados ? <LoadingBlock label="Carregando preços documentais"/> : <>
      <p className="caption" data-testid="consulta-precos-cobertura">
        {dados.length.toLocaleString("pt-BR")} referências documentais: 22 compras/atas/propostas e 18 custos orçamentários SEOP/PA (sem BDI). Valores nominais de meses-base distintos; cobertura patrimonial parcial.
      </p>
      <div className={s.filters} style={{ margin: "14px 0" }}>
        <label>Tipo de ativo
          <select aria-label="Tipo de ativo para consulta de preços" value={categoria} onChange={e=>mudar(setCategoria,e.target.value)}>
            <option value="">Todos os tipos</option>
            {tipos.map(t=><option value={t} key={t}>{categorias[t] ?? t}</option>)}
          </select>
        </label>
        <label>Natureza da referência
          <select aria-label="Natureza da fonte de preço" value={classe} onChange={e=>mudar(setClasse,e.target.value)}>
            <option value="">Todas as naturezas</option>
            <option value="compras">{classeRotulo.compras}</option>
            <option value="orcamento">{classeRotulo.orcamento}</option>
          </select>
        </label>
        <label>Região da referência
          <select aria-label="Região para consulta de preços" value={regiao} onChange={e=>mudar(setRegiao,e.target.value)}>
            <option value="">Todas as regiões</option>
            {regioes.map(r=><option key={r}>{r}</option>)}
          </select>
        </label>
        <label>Buscar especificação ou fonte
          <input aria-label="Buscar preço por especificação" type="search" value={busca} placeholder="Ex.: 75 kVA, poste 11 m..." onChange={e=>mudar(setBusca,e.target.value)}/>
        </label>
      </div>
      <p role="status" aria-live="polite">{filtrados.length.toLocaleString("pt-BR")} {filtrados.length === 1 ? "referência correspondente" : "referências correspondentes"}</p>
      {!exibidos.length ? <p className="muted">Nenhuma referência documentada atende a esses filtros. Isso não significa custo zero.</p> :
        <div className={s.cards} data-testid="consulta-precos-lista" style={{ marginTop: 12 }}>
          {exibidos.map((x)=><article key={x.id} className={s.box}>
            <p className="caption">{categorias[x.categoria] ?? x.categoria} · {x.regiao} · {classeRotulo[x.classeFonte]}</p>
            <h4 style={{ margin: "8px 0", fontSize: "1rem" }}>{x.descricao}</h4>
            <strong style={{ display:"block", fontSize:"1.3rem", fontVariantNumeric:"tabular-nums" }}>
              {moeda.format(x.preco)} <span className="caption">/ {x.unidade === "m" ? "metro" : "unidade"}</span>
            </strong>
            <p style={{ marginTop: 8 }}>{x.escopo} · {x.mesBase.slice(5) + "/" + x.mesBase.slice(0,4)}</p>
            <p className="caption">{x.fonte}</p>
            <details className={s.item}>
              <summary>Limitações e documento</summary>
              <p>{x.limitacoes}</p>
              <p className="caption">{x.origem}</p>
            </details>
            <a href={x.url} target="_blank" rel="noopener noreferrer" aria-label={"Consultar documento de origem: "+x.descricao}>Consultar documento de origem</a>
            <p style={{ marginTop: 10 }}>
              <button type="button" className={s.step} aria-expanded={selecionado === x.id}
                onClick={() => { void abrirSimulacao(x.id); }}
                data-testid={"cenarios-abrir-" + x.id}>
                {selecionado === x.id ? "Fechar cenário" : "Simular quantidades predefinidas"}
              </button>
            </p>
            {selecionado === x.id && <div className={s.box} data-testid="cenario-referencial" aria-live="polite">
              <strong>Cenário documental de item único</strong>
              {carregando ? <LoadingBlock label="Carregando valores pré-calculados"/> :
                erroCenario ? <DataError error={erroCenario}/> : (() => {
                  const ref = produto?.referencias.find(v=>v.id===x.id);
                  if (!ref || !produto) return <p className="muted">Referência sem cenário disponível. Nenhum subtotal foi calculado.</p>;
                  const total = ref.subtotais_centavos[String(quantidade)];
                  return <>
                    <p className="caption">Quantidade hipotética de <b>{x.unidade === "m" ? "metros" : "unidades"}</b>. O subtotal foi materializado em centavos a partir do preço nominal desta fonte, sem calcular preços no navegador.</p>
                    <label>Quantidade do cenário
                      <select aria-label="Quantidade do cenário documental" value={quantidade} onChange={e=>setQuantidade(Number(e.target.value))} data-testid="cenario-quantidade">
                        {produto.quantidades.map(q=><option key={q} value={q}>{q} {x.unidade === "m" ? "m" : "un"}</option>)}
                      </select>
                    </label>
                    <p className="caption">Referência unitária: {fmtCentavos(ref.preco_unitario_centavos)} / {x.unidade === "m" ? "m" : "un"}</p>
                    <p><strong data-testid="cenario-subtotal" style={{ fontSize: "1.4rem", fontVariantNumeric:"tabular-nums" }}>
                      {Number.isSafeInteger(total) ? fmtCentavos(total) : "N/D"}</strong></p>
                    <p className="caption">{ref.escopo} · {ref.mes_base.slice(5)}/{ref.mes_base.slice(0,4)} · {classeRotulo[ref.classe_fonte]}. Não há desconto por escala ou atualização monetária.</p>
                    <button type="button" className={s.step} disabled={!Number.isSafeInteger(total)}
                      data-testid="cenario-csv" onClick={()=>exportarMemoria(x)}>Exportar memória do cenário (CSV)</button>
                    <p className="caption"><b>Estimativa ilustrativa, não orçamento aprovado.</b> Não inclui itens ausentes da referência, transporte, condições comerciais ou impostos adicionais. Não constitui valoração do estoque BDGD, CAPEX nem BRR.</p>
                  </>;
                })()}
            </div>}
          </article>)}
        </div>}
      {paginas > 1 && <nav className={s.filters} aria-label="Paginação de preços" style={{ marginTop: 14 }}>
        <button type="button" className={s.step} disabled={pagina === 0} onClick={()=>setPagina(p=>p-1)}>Anterior</button>
        <span>Página {pagina+1} de {paginas}</span>
        <button type="button" className={s.step} disabled={pagina+1 >= paginas} onClick={()=>setPagina(p=>p+1)}>Próxima</button>
      </nav>}
      <p><a href={DATA_ROOT + "/inteligencia-patrimonial/precos-seop-pa-2024.csv"} download>Baixar custos referenciais SEOP/PA (CSV)</a></p>
      <p className="caption" style={{ marginTop: 12 }}>Não é preço oficial da ANEEL por ativo, VNR/BRR, patrimônio total ou CAPEX realizado. Material, instalação, BDI, datas e regiões podem diferir. Não combinar os valores sem equivalência técnica e monetária comprovada.</p>
    </>}
  </section>;
}

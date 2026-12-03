"use client";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { DATA_ROOT, useAsset } from "@/lib/data-context";
import { Segmented } from "@/components/ui/Segmented";
import { LoadingBlock, DataError } from "@/components/ui/Feedback";
import { Catalogo } from "./catalogo";
import { CarteiraEconomica } from "./carteira-economica";
import s from "./painel.module.css";

const secoes = [
  {value:"panorama",label:"Panorama"},{value:"catalogo",label:"Catálogo"},
  {value:"comparador",label:"Comparador"},{value:"historico",label:"Evolução"},
  {value:"qualidade",label:"Infraestrutura e qualidade"},{value:"metodologia",label:"Metodologia"}
];
const nomes:Record<number,string> = {26:"EAC",6585:"EMR",6600:"EPB"};
const localidades:Record<string,string> = {"1200401":"Rio Branco (AC)","2501153":"Areia de Baraúnas (PB)","2507507":"João Pessoa (PB)"};
const numero=(n:number|null,casas=0)=> n==null?"N/D":n.toLocaleString("pt-BR",{maximumFractionDigits:casas});
const reais=(n:number|null)=>n==null?"N/D":n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const mes=(base:string|null)=>base ? base.slice(5)+"/"+base.slice(0,4) : "N/D";
type Cob = {dist:number;ativo:string;estoque:number|null;valorados:number|null;sem_preco:number|null;subtotal:number|null;escopo:string|null;base:string|null;cobertura_pct:number|null;unidade:string;status:string};
type Local = {DIST:number;MUN:string;CONJ:number;ARE_LOC:string;escopo:string;quantidade:number;valor:number;data_base_monetaria:string};
type Historico = {dist:number;ano:number;postes:number|null;valor_nominal:number|null;base:string|null;status:string;comparabilidade:string};
type Qualidade = {dist:number;dec:number|null;fec:number|null;estado:string;regra:string};

function Tabela({colunas,linhas}:{colunas:string[];linhas:ReactNode[][]}){
  return <div className={s.scroll}><table className={s.grid}><thead><tr>{colunas.map(c=><th scope="col" key={c}>{c}</th>)}</tr></thead><tbody>{linhas.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}
function Produto<T>({nome,children}:{nome:string;children:(rows:T[])=>ReactNode}){
  const {data,error}=useAsset<T[]>("inteligencia-patrimonial/"+nome+".json");
  if(error)return <DataError error={error}/>;
  if(!data)return <LoadingBlock/>;
  return <>{children(data)}</>;
}
type Parcela = {municipio:string;escopo:string;base:string;quantidade:number;subtotal:number};
const arquivos = DATA_ROOT+"/inteligencia-patrimonial/";
type BRRRegulatoria = {
  dist: number; empresa: string; brr_liquida_milhoes: number; ultima_revisao: string; proxima_revisao: string;
  fonte: string; consultado_em: string; moeda: string; unidade: string;
  brr_bruta_milhoes: number | null; brr_bruta_fonte: string | null; observacao: string;
};
const dataBr = (iso: string) => iso.split("-").reverse().join("/");
/** Valor regulatório divulgado pela própria concessionária, separado das estimativas BDGD de postes. */
function BaseRemuneracaoRegulatoria(){
  return <section className={s.section} data-testid="brr-regulatoria" aria-labelledby="brr-titulo">
    <h2 id="brr-titulo">Base de Remuneração Regulatória — Energisa</h2>
    <p>BRR líquida divulgada para as nove distribuidoras. É uma informação regulatória de cada empresa, não uma precificação por ativo da BDGD nem um orçamento de expansão.</p>
    <Produto<BRRRegulatoria> nome="brr-divulgada">{rows=><>
      <p className="caption">Fonte: Relações com Investidores da Energisa · consulta de 03/12/2026 · valores em R$ milhões.</p>
      <p><a download href={arquivos+"brr-divulgada.csv"}>Baixar BRR divulgada por distribuidora (CSV)</a></p>
      <Tabela colunas={["Distribuidora","BRR líquida (R$ milhões)","Última revisão","Próxima revisão","Documento"]} linhas={rows.map(r=>[
        r.empresa+" · DIST "+r.dist,
        "R$ "+numero(r.brr_liquida_milhoes,1)+" mi",
        dataBr(r.ultima_revisao),dataBr(r.proxima_revisao),
        <a key={r.dist} href={r.fonte} target="_blank" rel="noopener noreferrer">RI Energisa</a>
      ])}/>
      {rows.filter(r=>r.brr_bruta_milhoes!==null).map(r=><p className="caption" key={r.dist}>
        {r.empresa}: na revisão tarifária de 2025, a BRR <strong>bruta</strong> divulgada foi
        {" R$ "+numero(r.brr_bruta_milhoes,3)+" milhões"}, distinta da BRR líquida acima.
        {" "}<a href={r.brr_bruta_fonte??r.fonte} target="_blank" rel="noopener noreferrer">Comunicado original da revisão</a>.
      </p>)}
    </>}</Produto>
    <p className="muted">As datas de última revisão variam entre 2023 e 2026; por isso, não somamos nem comparamos esses valores como se fossem uma mesma cesta monetária atualizada. Não somar com estimativas de postes, pois estas já pertencem a outra metodologia e outro universo.</p>
  </section>;
}

function Panorama(){
  const [territorio,setTerritorio] = useState(false);
  return <section className={s.section}><h2>Postes com referência local</h2><p>Os subtotais cobrem os postes próprios em serviço com o mesmo município, material, seção, altura e esforço da referência. Cada cartão informa o que o preço inclui.</p>
    <Produto<Cob & {parcelas:Parcela[]}> nome="panorama">{rows=><div className={s.cards}>{rows.map(r=><article className={s.box} key={r.dist}><strong>{nomes[r.dist]} · DIST {r.dist}</strong>
      {r.parcelas.length ? r.parcelas.map(p=><div key={p.municipio+p.base+p.escopo}><span className={s.amount}>{reais(p.subtotal)}</span><p>{localidades[p.municipio]??p.municipio} · {mes(p.base)}</p><p className="caption">{numero(p.quantidade)} postes · {p.escopo}</p></div>):<p className={s.amount}>N/D</p>}
      <p className="caption">{numero(r.valorados)} de {numero(r.estoque)} postes · cobertura {numero(r.cobertura_pct,4)}%</p></article>)}</div>}</Produto>
    <details className={s.box} onToggle={e=>setTerritorio(e.currentTarget.open)}><summary>Ver municípios, conjuntos e área dos postes valorados</summary>{territorio&&<Territorio/>}</details>
    <p><a download href={arquivos+"postes-valorados.csv"}>Baixar quantidades, preços e subtotais por modelo (CSV)</a></p>
    <p className="muted">O estoque sem preço impede estimar o custo total de reposição do piloto ou do Brasil. Os preços da Paraíba cobrem o fornecimento. Os do Acre incluem assentamento.</p></section>;
}
function Territorio(){
  return <Produto<Local> nome="territorio">{rows=><Tabela colunas={["Município","Conjunto","Área","Postes","Subtotal nominal","Mês-base"]} linhas={rows.map(r=>[localidades[r.MUN]??r.MUN,r.CONJ,r.ARE_LOC==="UB"?"Urbana":r.ARE_LOC==="NU"?"Não urbana":r.ARE_LOC,numero(r.quantidade),reais(r.valor),mes(r.data_base_monetaria)])}/>}</Produto>;
}
type Razao = {dist:number;classe:string;motivo:string;quantidade:number};
type Ficha = {dist:number;descricao:string;url:string;origem:string;base:string;escopo:string;preco:number;material:number;assentamento:number|null;quantidade:number;subtotal:number};
function Correspondencias(){
  const [classe,setClasse] = useState("C");
  return <section className={s.section}><h2>Correspondências dos postes</h2>
    <div className={s.filters}><label>Classe de correspondência<select value={classe} onChange={e=>setClasse(e.target.value)}>{["A","B","C","D"].map(c=><option key={c}>{c}</option>)}</select></label></div>
    {classe==="C"?<Produto<Ficha> nome="atribuicoes">{rows=><Tabela colunas={["Distribuidora","Especificação","Quantidade","Material por poste","Assentamento por poste","Subtotal","Base","Documento"]} linhas={rows.map(r=>[nomes[r.dist],r.descricao,numero(r.quantidade),reais(r.material),reais(r.assentamento),reais(r.subtotal),mes(r.base),<a href={r.url} key={r.origem}>{r.origem}</a>])}/>}</Produto>:
      <Produto<Razao> nome="motivos">{rows=>rows.some(r=>r.classe===classe)?<Tabela colunas={["Distribuidora","Critério","Postes"]} linhas={rows.filter(r=>r.classe===classe).map(r=>[nomes[r.dist],r.motivo,numero(r.quantidade)])}/>:<p>Nenhum poste do piloto atende aos critérios desta classe.</p>}</Produto>}</section>;
}
type Cotacao = {dist:number;prioridade:number;municipio:string;secao:string;altura:string;esforco:string;postes:number};
function Cotacoes(){
  const [dist,setDist] = useState(6600);
  return <section className={s.section}><h2>Próximas cotações de postes</h2>
    <p>As dez combinações com mais postes próprios de concreto em serviço ainda sem preço, por município, seção, altura e esforço. A quantidade indica quantos postes uma cotação compatível poderia cobrir.</p>
    <div className={s.filters}><label>Distribuidora para cotação<select value={dist} onChange={e=>setDist(Number(e.target.value))}>{Object.entries(nomes).map(([d,n])=><option key={d} value={d}>{n}</option>)}</select></label></div>
    <Produto<Cotacao> nome="proximas-cotacoes">{rows=><Tabela colunas={["Ordem","Município","Seção","Altura","Esforço","Postes sem preço"]} linhas={rows.filter(r=>r.dist===dist).map(r=>[r.prioridade,r.municipio,r.secao,r.altura,r.esforco,numero(r.postes)])}/>}</Produto>
    <a download href={arquivos+"proximas-cotacoes.csv"}>Baixar lista completa para cotação (CSV)</a></section>;
}
function Comparador(){
  const [ativo,setAtivo]=useState("postes");
  return <section className={s.section}><h2>Cobertura por categoria e distribuidora</h2><Produto<Cob> nome="cobertura">{rows=><>
    <div className={s.filters}><label>Categoria de ativo<select value={ativo} onChange={e=>setAtivo(e.target.value)}>{[...new Set(rows.map(r=>r.ativo))].map(a=><option key={a} value={a}>{a.replaceAll("_"," ")}</option>)}</select></label></div>
    <Tabela colunas={["Distribuidora","Estoque físico","Com preço (C)","Sem preço (D)","Cobertura","Subtotal","Escopo e mês-base"]} linhas={rows.filter(r=>r.ativo===ativo).map(r=>[nomes[r.dist],numero(r.estoque,3)+" "+r.unidade,numero(r.valorados),numero(r.sem_preco,3),r.cobertura_pct==null?"N/D":numero(r.cobertura_pct,4)+"%",r.subtotal==null && r.valorados ? "Ver subtotais no Panorama" : reais(r.subtotal),r.base?r.escopo+" · "+mes(r.base):r.valorados?"Múltiplas bases":"N/D"])}/></>}</Produto>
    <p className="muted">As três distribuidoras pertencem ao Grupo Energisa. A cobertura e os escopos atuais impedem comparar intensidade de capital por empresa, grupo, consumidor, alimentador ou quilômetro.</p>{ativo==="postes"&&<><Correspondencias/><Cotacoes/></>}</section>;
}
function Evolucao(){
  const [dist,setDist]=useState(6600);
  return <section className={s.section}><h2>Estoque de postes entre 2022 e 2025</h2><div className={s.filters}><label>Distribuidora<select value={dist} onChange={e=>setDist(Number(e.target.value))}>{Object.entries(nomes).map(([d,n])=><option key={d} value={d}>{n}</option>)}</select></label></div>
    <Produto<Historico> nome="historico">{rows=><Tabela colunas={["Ano","Postes","Subtotal valorado","Mês-base","Comparabilidade física"]} linhas={rows.filter(r=>r.dist===dist).map(r=>[r.ano,numero(r.postes),reais(r.valor_nominal),mes(r.base),r.comparabilidade==="comparavel"?"Comparável":r.comparabilidade])}/>}</Produto>
    <p className="muted">A variação entre inventários mede o estoque cadastrado. Para estimar expansão a preços constantes, é preciso recuperar o perfil técnico dos postes em cada ano e validar uma cesta comum. Os subtotais da EPB em 2025 estão no Panorama, por mês-base. O CAPEX realizado exige dados financeiros.</p></section>;
}
type Hipotese = {id:string;variavel:string;indicador:string;motivo:string};
function QualidadePainel(){
  return <section className={s.section}><h2>Infraestrutura e continuidade em 2025</h2>
    <Produto<Qualidade> nome="qualidade">{rows=><><Tabela colunas={["Distribuidora","DEC (horas)","FEC (interrupções)"]} linhas={rows.map(r=>[nomes[r.dist],numero(r.dec,2),numero(r.fec,2)])}/><p className="caption">Indicadores exploratórios do módulo Confiabilidade. Regra de agregação usada no produto — {rows[0]?.regra}.</p></>}</Produto>
    <h2>Hipóteses patrimoniais</h2><p>As dez hipóteses estão sem teste estatístico. Nenhum par de distribuidoras tem valoração de escopo equivalente e cobertura suficiente para estes indicadores.</p>
    <Produto<Hipotese> nome="hipoteses">{rows=><Tabela colunas={["Hipótese","Variável patrimonial","Indicador","Motivo"]} linhas={rows.map(r=>[r.id,r.variavel,r.indicador,r.motivo])}/>}</Produto></section>;
}
function Metodo(){
  return <section className={s.section}><h2>Como cada preço foi atribuído</h2><p>Estimativa independente com estoque da BDGD de 31/12/2025. O catálogo preserva a fonte, o mês-base e o escopo de cada observação. A avaliação regulatória oficial da ANEEL e o valor contábil seguem metodologias próprias.</p>
    <Tabela colunas={["Classe","Critério","Aplicação no piloto"]} linhas={[
      ["A","Correspondência direta no segmento e nas especificações","Nenhuma"],
      ["B","Equivalência técnica documentada","Nenhuma"],
      ["C","Aproximação com referência pública local","Postes de concreto, TUC 255, próprios e em serviço"],
      ["D","Sem referência aplicável","Valor monetário indisponível"]
    ]}/>
    <h2>Composição e moeda</h2><p>O ETL multiplica a quantidade elegível pelo preço unitário nominal, em reais do mês-base. Em Rio Branco, o orçamento inclui fornecimento e assentamento com base concretada e BDI. Em Areia de Baraúnas, a ata inclui somente o fornecimento. Em João Pessoa, os itens 9.5 e 9.6 da proposta da Vila dos Pescadores fornecem o custo direto do material antes do BDI. A descrição distingue os modelos com código repetido. O tipo construtivo B permanece uma aproximação para o estoque. Escala comercial e fundação real permanecem incertas. O motor preserva cada mês e escopo, sem acrescentar COM, CA ou JOA.</p>
    <h2>Fontes e vigência</h2><p>Os BPR de subestações e linhas são referências de transmissão. O SISBASE-P tem módulos e fórmulas de setembro de 2011 para permissionárias abrangidas pelo PRORET 8.1. A consulta preserva as regras de atualização de cada fonte. Valores reais em base comum permanecem indisponíveis.</p>
    <p><a href="https://dadosabertos.aneel.gov.br/dataset/bpr-banco-de-precos-de-referencia-subestacao">BPR Subestações</a> · <a href="https://dadosabertos.aneel.gov.br/dataset/bpr-banco-de-precos-de-referencia-linha-de-transmissao">BPR Linhas</a> · <a href="https://www.gov.br/aneel/pt-br/centrais-de-conteudos/procedimentos-regulatorios/proret">PRORET</a> · <a href="https://dadosabertos.aneel.gov.br/dataset/base-de-dados-geografica-da-distribuidora-bdgd">BDGD</a></p>
    <h2>Referência regulatória divulgada pela empresa</h2><p>Na revisão de agosto de 2025, a Energisa divulgou para a EPB uma BRR bruta de R$ 5,024 bilhões e líquida de R$ 3,019 bilhões. Esses montantes abrangem a base regulatória daquela revisão. O subtotal municipal de postes cobre apenas o fornecimento de uma especificação. <a href="https://api.mziq.com/mzfilemanager/v2/d/60f49a2d-bd8c-4fd9-95ab-bdf833097a83/259662f7-f93d-7108-2c0a-228c3ff1a8b3?origin=1">Comunicado ao mercado</a></p>
    <p className="caption">Apuração do piloto em dezembro de 2026. Licenças de cada banco BPR constam do manifesto CKAN versionado. As referências locais provêm de atos e orçamentos públicos. Datas de publicação e de preço permanecem identificáveis no catálogo analítico.</p></section>;
}
export function Inteligencia(){
  const params=useSearchParams();
  const inicial=params.get("aba");
  const [aba,setAba]=useState(secoes.some(s=>s.value===inicial)?inicial!:"panorama");
  return <div className={s.page}><header><p className="eyebrow">BDGD · Piloto 2025</p><h1 className="display">Inteligência Patrimonial</h1>
    <p className="lede">Quanto existe na rede, qual parcela da infraestrutura tem custo referencial documentado e o que falta para estimar a expansão? Consulte o estoque BDGD e a cobertura econômica por distribuidora.</p></header>
    <div className={s.tabs}><Segmented label="Área patrimonial" options={secoes} value={aba} onChange={setAba}/></div>
    {aba==="panorama"?<><CarteiraEconomica/><BaseRemuneracaoRegulatoria/><Panorama/></>:aba==="catalogo"?<Catalogo/>:aba==="comparador"?<Comparador/>:aba==="historico"?<Evolucao/>:aba==="qualidade"?<QualidadePainel/>:<Metodo/>}</div>;
}

"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DATA_ROOT, useAsset } from "@/lib/data-context";
import { downloadText, EmptyState, LoadingBlock } from "@/components/ui/Feedback";
import { anoPdd, csvPdd, formatarMontanteFonte, selecionarPdd, validarPddIndex,
 type PddIndex, type PddProduto } from "@/lib/investimentos-pdd";
import css from "./painel.module.css";

type Aba="visao"|"pdd"|"patrimonio"|"custos";
const abas:{id:Aba;nome:string}[]=[
  {id:"visao",nome:"Visão econômica"},{id:"pdd",nome:"Investimentos PDD"},
  {id:"patrimonio",nome:"Patrimônio e BRR"},{id:"custos",nome:"Custos e expansão"}
];
type Categoria={ativo:string;unidade:string;estoque:number;com_preco:number;sem_preco:number;
 cobertura_pct:number;subtotal_nominal_centavos:number|null};
type Parte={municipio:string;escopo:string;mes_base:string;quantidade:number;subtotal_nominal_centavos:number;
 itens_precificados?:{descricao:string;quantidade:number;preco_unitario_centavos:number;subtotal_centavos:number;url:string;origem:string}[]};
type Empresa={
 dist:number;empresa:string;qtd_categorias:number;categorias:Categoria[];
 categorias_com_preco:string[];fisicos_base_expansao:Record<string,number|null>;
 postes:{estoque:number;com_preco:number;sem_preco:number;cobertura_pct:number};
 parcelas_monetarias:Parte[];subtotal_postes_unificado_centavos:number|null;
 motivo_sem_total:string|null;
};
type Carteira={schema:string;competencia_bdgd:string;empresas:Empresa[];
 cobertura_postes_piloto:{estoque:number;com_preco:number;pct:number}};
type PddRanking={schema:string;anos:number[];por_ano:Record<string,{id:string;sigla:string;uf:string;cnpj:string;ano:number;planejado_centavos:number;realizado_centavos:number|null;execucao_pct:number|null;posicao:number}[]>};
type CoberturaNacional = {
 schema: "cobertura-economica-nacional-v1";
 resumo:{bdgd_distribuidoras:number;com_brr_divulgada:number;piloto_precificacao_auditado:number;com_preco_compativel:number;piloto_sem_preco:number;fora_do_piloto:number};
 distribuidoras:{
  dist:number;nome:string;sigla:string;grupo:string;ufs:string[];
  brr:{status:"valor_divulgado"|"nao_catalogada";valor_liquido_milhoes:number|null;data_ultima_revisao:string|null;fonte:string|null};
  custo_referencial:{status:"precificacao_parcial"|"piloto_sem_precos"|"nao_avaliado_no_piloto";categorias_auditadas:number|null;postes_estoque:number|null;postes_com_preco:number|null;cobertura_postes_pct:number|null};
 }[];
};
type Brr={dist:number;empresa:string;brr_liquida_milhoes:number;ultima_revisao:string;
 proxima_revisao:string;fonte:string;brr_bruta_milhoes:number|null;brr_bruta_fonte:string|null};
const money=(n:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(n);
const integer=(n:number,dec=0)=>new Intl.NumberFormat("pt-BR",{maximumFractionDigits:dec}).format(n);
const dateBR=(s:string)=>s.split("-").reverse().join("/");
const pct=(n:number)=>integer(n,2)+"%";
const names:Record<string,string>={postes:"Postes",medidores:"Medidores",trafo_dist:"Transformadores MT/BT",
 rede_mt:"Rede MT",rede_bt:"Rede BT",rede_at:"Rede AT",subestacoes:"Subestações",
 religadores:"Religadores",chaves:"Chaves",iluminacao:"Iluminação",ramais:"Ramais",
 trafo_forca:"Transformadores de força",geradores:"Geradores"};
const sourcePdd="https://dadosabertos.aneel.gov.br/dataset/pdd";
const sourcePNCP="https://www.gov.br/pncp/pt-br";
const sourceSINAPI="https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx";
function Stat({name,value,detail}: {name:string;value:string;detail:string}) {
 return <article className={css.card}><span className={css.title}>{name}</span>
 <strong className={css.kpi}>{value}</strong><p className={css.note}>{detail}</p></article>;
}
function Block({title,children}: {title:string;children:ReactNode}) {
 return <section className={css.section}><h2>{title}</h2>{children}</section>;
}
function EmptySource({reason}: {reason:string}) {
 return <EmptyState title="PDD ainda não homologado para exibição">
   {reason} Nenhum valor foi preenchido artificialmente.
   {" "}<a href={sourcePdd} target="_blank" rel="noopener noreferrer">Consultar fonte pública na ANEEL</a>.
 </EmptyState>;
}

export function PainelInvestimentos(){
 const params=useSearchParams();
 const router=useRouter();
 const inicial=params.get("aba");
 useEffect(() => { if(inicial==="metodologia") router.replace("/metodologia/#economia"); }, [inicial, router]);
 const [aba,setAba]=useState<Aba>(abas.some(x=>x.id===inicial)?inicial as Aba:"visao");
 const [dist,setDist]=useState(6600);
 const [pddAgente,setPddAgente]=useState("brasil");
 const [ano,setAno]=useState("auto");
 const [tipo,setTipo]=useState("*");
 const [classe,setClasse]=useState("*");
 const [abrirMatriz,setAbrirMatriz]=useState(false);
 const [filtroMatriz,setFiltroMatriz]=useState("todos");
 const man=useAsset<PddIndex>("investimentos/pdd/index.json");
 const carteira=useAsset<Carteira>("inteligencia-patrimonial/carteira-economica.json");
 const brr=useAsset<Brr[]>("inteligencia-patrimonial/brr-divulgada.json");
 const nacional=useAsset<CoberturaNacional>("investimentos/cobertura-nacional.json");
 const rankings=useAsset<PddRanking>(man.data?.status==="publicado"?"investimentos/pdd/ranking.json":null);
 const pddIndex=man.data ? validarPddIndex(man.data) : null;
 const valido=pddIndex?.status==="publicado";
 const file=valido ? pddAgente==="brasil"?"brasil.json":
   pddIndex?.agentes.find(a=>a.id===pddAgente)?.arquivo??null : null;
 const doc=useAsset<PddProduto>(file ? "investimentos/pdd/"+file : null);
 const source=doc.data;
 // O padrão é o ano civil encerrado mais recente disponível; evita medir execução sobre soma de vários anos.
 const filtroAno=ano==="auto"?(source?.anos.filter(a=>a<new Date().getFullYear()).at(-1)??"*"):anoPdd(ano);
 const picked=source?selecionarPdd(source,filtroAno,tipo,classe):null;
 const serie=source?.projecoes.filter(r=>r.ano!=="*"&&r.tipo==="*"&&r.classe==="*")??[];
 const rankAno=(filtroAno!=="*"&&tipo==="*"&&classe==="*")?rankings.data?.por_ano[String(filtroAno)]??null:null;
 const emp=carteira.data?.empresas.find(x=>x.dist===dist)??null;
 const empresaBrr=brr.data?.find(x=>x.dist===dist)??null;
 const linhasMatriz=nacional.data?.distribuidoras.filter(x=>
   filtroMatriz==="todos" ||
   (filtroMatriz==="brr" && x.brr.status==="valor_divulgado") ||
   (filtroMatriz==="piloto" && x.custo_referencial.status!=="nao_avaliado_no_piloto") ||
   (filtroMatriz==="precificado" && x.custo_referencial.status==="precificacao_parcial") ||
   (filtroMatriz==="fora" && x.custo_referencial.status==="nao_avaliado_no_piloto")
 )??[];
 const situacaoCusto=(s:CoberturaNacional["distribuidoras"][number]["custo_referencial"]["status"])=>
   s==="precificacao_parcial"?"Parcial (preço documental)":
   s==="piloto_sem_precos"?"Piloto auditado, custo N/D":"Fora do piloto de precificação";

 const troca=(x:Aba)=>{setAba(x);};
 const avisoPdd=man.error?"Falha de acesso ao manifesto PDD: "+man.error:
   pddIndex?.nota??"O processamento primário da ANEEL ainda está pendente.";
 return <main className={css.page} data-testid="modulo-investimentos">
  <header>
   <p className={css.eyebrow}>Inteligência Econômica · Setor Elétrico</p>
   <h1>Infraestrutura, patrimônio e investimentos</h1>
   <p className={css.lede}>Quanto existe na rede? Que capital é reconhecido regulatoriamente? Quanto foi planejado e realizado?
    Quais custos podemos demonstrar — e onde ainda faltam evidências?</p>
   <p className={css.note}><Link href="/metodologia/#economia">Ver metodologia econômica completa: fontes, fórmulas e limitações</Link></p>
  </header>
  <nav className={css.tabs} aria-label="Seções da inteligência econômica" role="tablist">
   {abas.map(x=><button key={x.id} role="tab" type="button" aria-selected={aba===x.id}
     onClick={()=>troca(x.id)}>{x.nome}</button>)}
  </nav>

  {aba==="visao"&&<div className={css.section} data-testid="visao-economica">
   <div className={css.cards}>
    <Stat name="Estoque físico BDGD — piloto" value={carteira.data?"3 distribuidoras":"N/D"} detail="EPB, EAC e EMR · 21 categorias por empresa · competência 2025"/>
    <Stat name="Postes com referência de preço" value={carteira.data?integer(carteira.data.cobertura_postes_piloto.com_preco):"N/D"}
      detail={carteira.data?pct(carteira.data.cobertura_postes_piloto.pct)+" do estoque de postes piloto":"Aguardando carteira física"} />
    <Stat name="BRR regulatória divulgada" value={brr.data?integer(brr.data.length)+" empresas":"N/D"}
      detail="Referências de distintas revisões tarifárias, não valor de reposição BDGD"/>
    <Stat name="PDD — investimentos" value={valido?integer(pddIndex?.agentes_distintos??0)+" agentes":"Em validação"}
      detail="Plano de desenvolvimento da distribuição; não é preço unitário do equipamento"/>
   </div>
   <Block title="Cobertura econômica nacional — o que já está documentado">
    {nacional.error?<EmptyState title="Matriz nacional indisponível">{nacional.error}</EmptyState>:
     !nacional.data?<LoadingBlock label="Carregando matriz de cobertura econômica"/>:
     <>
      <div className={css.cards} data-testid="cobertura-nacional-resumo">
       <Stat name="Distribuidoras BDGD 2025" value={integer(nacional.data.resumo.bdgd_distribuidoras)}
         detail="Universo físico nacional; não significa cobertura de preços"/>
       <Stat name="Com BRR catalogada neste módulo" value={integer(nacional.data.resumo.com_brr_divulgada)}
         detail="BRR divulgada de empresas Energisa; demais BRRs não foram pesquisadas integralmente"/>
       <Stat name="Inventário avaliado no piloto" value={integer(nacional.data.resumo.piloto_precificacao_auditado)}
         detail="EAC, EMR e EPB; cobertura de ativos documentada por 21 categorias"/>
       <Stat name="Com custo documental parcial" value={integer(nacional.data.resumo.com_preco_compativel)}
         detail="EAC e EPB; somente postes de especificações conciliadas"/>
      </div>
      <div className={css.warning}>
       <strong>Não catalogado ≠ inexistente.</strong> Nas outras distribuidoras, os custos não foram
       avaliados no piloto; a ausência de BRR aqui não significa BRR zero. Os valores regulatórios
       divulgados têm datas de revisão diferentes e não são somados.
      </div>
      <div className={css.controls}>
       <button className={css.button} type="button" aria-expanded={abrirMatriz}
         aria-controls="matriz-cobertura-economica" onClick={()=>setAbrirMatriz(v=>!v)}>
         {abrirMatriz?"Ocultar matriz das distribuidoras":"Ver matriz das 99 distribuidoras"}
       </button>
       <a className={css.button} download href={DATA_ROOT+"/investimentos/cobertura-nacional.csv"}>
         Exportar cobertura nacional (CSV)
       </a>
       <Link href="/metodologia/#economia-estoque">Metodologia de cobertura financeira</Link>
      </div>
      {abrirMatriz&&<div id="matriz-cobertura-economica" className={css.section} data-testid="matriz-cobertura-nacional">
        <div className={css.controls}>
          <label>Disponibilidade econômica
           <select aria-label="Filtro da cobertura nacional" value={filtroMatriz} onChange={e=>setFiltroMatriz(e.target.value)}>
            <option value="todos">Todas as distribuidoras (99)</option>
            <option value="brr">Com BRR catalogada (9)</option>
            <option value="piloto">No piloto patrimonial (3)</option>
            <option value="precificado">Com custo documental parcial (2)</option>
            <option value="fora">Fora do piloto (96)</option>
           </select>
          </label>
          <span className={css.note}>Empresas exibidas: {integer(linhasMatriz.length)}</span>
        </div>
        <div className={css.scroll}>
          <table className={css.table}>
            <thead><tr><th>DIST</th><th>Distribuidora</th><th>UF</th><th>BRR neste módulo</th><th>Custo do estoque BDGD</th><th>Cobertura de postes</th></tr></thead>
            <tbody>{linhasMatriz.map(x=><tr key={x.dist}>
              <td>{x.dist}</td><th scope="row">{x.nome}</th><td>{x.ufs.join(", ")}</td>
              <td>{x.brr.status==="valor_divulgado"?
                  <>{x.brr.valor_liquido_milhoes!==null?"R$ "+integer(x.brr.valor_liquido_milhoes,2)+" mi":"N/D"}
                    <span className={css.note}> · revisão {x.brr.data_ultima_revisao?dateBR(x.brr.data_ultima_revisao):"N/D"}</span></>
                  :"Não catalogada"}</td>
              <td>{situacaoCusto(x.custo_referencial.status)}</td>
              <td>{x.custo_referencial.cobertura_postes_pct===null?"N/D":
                pct(x.custo_referencial.cobertura_postes_pct)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className={css.note}>Fonte física BDGD de 2025; BRR somente dos registros divulgados e cadastrados neste módulo.
        Para os 96 fora do piloto, N/D significa ausência de avaliação local, não ausência de patrimônio.</p>
      </div>}
     </>}
   </Block>
   <Block title="Quatro dimensões financeiras que não devem ser confundidas">
    <div className={css.steps}>
     <div className={css.step}><strong>01 · Infraestrutura física</strong><p className={css.note}>BDGD: redes, postes, transformadores e equipamentos existentes; unidade e data-base específicas.</p></div>
     <div className={css.step}><strong>02 · Capital regulatório</strong><p className={css.note}>BRR divulgada: valor reconhecido no processo tarifário, não preço individual de ativo.</p></div>
     <div className={css.step}><strong>03 · Plano de investimentos</strong><p className={css.note}>PDD: totais planejados e realizados por empresa, ano e classe de obra, após conciliação do dado.</p></div>
     <div className={css.step}><strong>04 · Custo de expansão</strong><p className={css.note}>Requer composição técnica e preços compatíveis. Indisponível onde não há dados verificáveis.</p></div>
    </div>
   </Block>
   <Block title="Visão comercial">
    <div className={css.warning}>
     O objetivo não é uma calculadora manual. A plataforma cruza a <strong>base física existente</strong> com referências oficiais
     de capital e de investimento, mantendo cobertura, competências, valores e limites de comparação.
     Os valores financeiros ainda não sustentados permanecem <strong>N/D</strong>.
    </div>
    <div className={css.controls}>
      <button className={css.button} onClick={()=>troca("pdd")}>Investimentos planejados × realizados</button>
      <button className={css.button} onClick={()=>troca("patrimonio")}>Examinar estoque e BRR</button>
      <button className={css.button} onClick={()=>troca("custos")}>Custos e expansão</button>
    </div>
   </Block>
  </div>}

  {aba==="pdd"&&<div className={css.section} data-testid="pdd-investimentos">
   <Block title="PDD — planejamento e execução de investimentos">
    <p className={css.note}><Link href="/metodologia/#economia-pdd">Ver origem, regras de cálculo e cobertura do PDD</Link></p>
    <p className={css.note}>Fonte: ANEEL / Plano de Desenvolvimento da Distribuição. Os registros são agregados por agente e obra;
     não representam obras individualizadas, TUCs ou COD_ID da BDGD. A unidade monetária específica permanece em verificação.</p>
    {!valido?<EmptySource reason={avisoPdd}/>:
     <div className={css.section}>
      <div className={css.controls}>
       <label>Agente / distribuidora
        <select aria-label="Agente PDD" value={pddAgente} onChange={e=>{setPddAgente(e.target.value);setAno("auto");setTipo("*");setClasse("*");}}>
         <option value="brasil">Brasil · agentes reportados</option>
         {pddIndex?.agentes.map(a=><option key={a.id} value={a.id}>{a.sigla} · {a.uf} · {a.cnpj||"CNPJ N/D"}</option>)}
        </select>
       </label>
       <label>Ano de referência
        <select aria-label="Ano PDD" value={ano} onChange={e=>setAno(e.target.value)}>
         <option value="auto">Último ano civil encerrado disponível</option>
         <option value="*">Todos os anos (somatório do horizonte)</option>
         {source?.anos.map(a=><option value={String(a)} key={a}>{a}</option>)}
        </select>
       </label>
       <label>Tipo de obra
        <select aria-label="Tipo de obra PDD" value={tipo} onChange={e=>setTipo(e.target.value)}>
         <option value="*">Todos os tipos</option>
         {source?.tipos.map(t=><option key={t}>{t}</option>)}
        </select>
       </label>
       <label>Classe de obra
        <select aria-label="Classe de obra PDD" value={classe} onChange={e=>setClasse(e.target.value)}>
         <option value="*">Todas as classes</option>
         {source?.classes.map(t=><option key={t}>{t}</option>)}
        </select>
       </label>
      </div>
      {doc.error?<EmptySource reason={"Produto selecionado não pôde ser carregado: "+doc.error}/>:
       doc.loading?<LoadingBlock label="Carregando produto PDD pré-agregado"/>:
       <div className={css.section}>
        <div className={css.cards}>
         <Stat name="Investimento planejado · fonte" value={formatarMontanteFonte(picked?.planejado_centavos??null)}
           detail={"Registros com valor: "+(picked?.n_planejado??0)+" · unidade monetária original a confirmar"}/>
         <Stat name="Investimento realizado · fonte" value={formatarMontanteFonte(picked?.realizado_centavos??null)}
           detail={"Registros com valor: "+(picked?.n_realizado??0)+" · não confundir com BRR"}/>
         <Stat name="Execução do planejado" value={filtroAno==="*"||picked?.execucao_pct==null?"N/D":pct(picked.execucao_pct)}
           detail="100 × realizado ÷ planejado; exige cobertura integral dos mesmos registros, ano único e denominador positivo"/>
         <Stat name="Cobertura comparável" value={picked?.cobertura_pares_pct==null?"N/D":pct(picked.cobertura_pares_pct)}
           detail={(picked?.n_pares??0)+" de "+(picked?.linhas??0)+" registros com planejado e realizado; não é quantidade de obras"} />
        </div>
        <div className={css.controls}>
         <button className={css.button} type="button" disabled={!picked} onClick={()=>{
          if(picked)downloadText("pdd_aneel_"+pddAgente+"_"+String(filtroAno)+".csv",csvPdd(picked,source?.agente.sigla??pddAgente));
         }}>Exportar recorte PDD (CSV)</button>
         <a className={css.button} href={sourcePdd} target="_blank" rel="noopener noreferrer">Abrir dados originais ANEEL</a>
        </div>
        <div className={css.warning}>
         <strong>Qualidade e comparabilidade.</strong> Valores nominais, registrados por ano/tipo/classe; totais de
         períodos diferentes não constituem um único investimento anual. Percentual de execução fica N/D se algum registro do recorte estiver sem planejado ou realizado.
         O PDD não permite deduzir custo por poste ou
         quilômetro apenas com esses campos. A correspondência CNPJ↔DIST deve ser homologada antes de calcular
         indicadores cruzados com a BDGD.
        </div>
        {rankAno && <div className={css.section} data-testid="pdd-ranking-anual">
          <h3>Comparação nacional — investimentos planejados por agente em {filtroAno}</h3>
          <p className={css.note}>Ordem e valores pré-calculados na ingestão PDD, considerando todos os tipos e classes.
          Só agentes com 100% dos registros de planejado no ano entram no ranking. Não indica custo unitário, eficiência operacional ou comparação ajustada pela escala da concessionária.</p>
          <div className={css.scroll}>
            <table className={css.table}>
              <thead><tr><th>Posição</th><th>Agente reportado</th><th>UF</th><th>Planejado · fonte</th><th>Realizado · fonte</th><th>Execução</th></tr></thead>
              <tbody>{rankAno.slice(0,10).map(r=><tr key={r.id}>
                <td>{r.posicao}</td><th>{r.sigla}</th><td>{r.uf||"N/D"}</td>
                <td>{formatarMontanteFonte(r.planejado_centavos)}</td><td>{formatarMontanteFonte(r.realizado_centavos)}</td>
                <td>{r.execucao_pct===null?"N/D":pct(r.execucao_pct)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {pddAgente!=="brasil" && <p className={css.note}>Posição do agente selecionado:
            {" "+(rankAno.find(x=>x.id===pddAgente)?.posicao??"N/D")}.
            A ausência de valor planejado exclui o agente do ranking, não significa investimento zero.</p>}
        </div>}
        <h3>Evolução anual — totais já calculados na ingestão</h3>
        <div className={css.legend}><span>Planejado</span><span>Realizado</span></div>
        {serie.length>0?<div className={css.card}>
         <div className={css.barRows}>
          {serie.map(y=><div className={css.barYear} key={String(y.ano)}>
            <span>{y.ano}</span><div className={css.barPair}>
             <div className={css.barTrack} title={"Planejado: "+formatarMontanteFonte(y.planejado_centavos)}>
              <div className={css.barFill} style={{width:(y.barra_planejado_pct??0)+"%"}}/>
             </div>
             <div className={css.barTrack} title={"Realizado: "+formatarMontanteFonte(y.realizado_centavos)}>
              <div className={css.barFillSecondary} style={{width:(y.barra_realizado_pct??0)+"%"}}/>
             </div>
            </div>
           </div>)}
         </div>
        </div>:<EmptyState title="Série anual indisponível">A fonte não contém registros anuais conciliados para este agente.</EmptyState>}
        <div className={css.scroll}><table className={css.table}>
         <thead><tr><th>Ano</th><th>Planejado · fonte</th><th>Realizado · fonte</th><th>Execução</th><th>Registros</th></tr></thead>
         <tbody>{serie.map(r=><tr key={String(r.ano)}><td>{r.ano}</td><td>{formatarMontanteFonte(r.planejado_centavos)}</td>
          <td>{formatarMontanteFonte(r.realizado_centavos)}</td><td>{r.execucao_pct===null?"N/D":pct(r.execucao_pct)}</td><td>{r.linhas}</td></tr>)}</tbody>
        </table></div>
       </div>}
     </div>}
   </Block>
  </div>}

  {aba==="patrimonio"&&<div className={css.section} data-testid="patrimonio-investimentos">
   <Block title="Carteira econômica do estoque existente">
    <p className={css.note}><Link href="/metodologia/#economia-estoque">Ver metodologia da cobertura e dos custos da BDGD</Link></p>
    <p className={css.note}>Os ativos físicos da BDGD de 2025 não equivalem ao patrimônio contábil;
     apenas parte deles dispõe de preço documentado equivalente.</p>
    <div className={css.controls}>
     <label>Distribuidora piloto BDGD
      <select aria-label="Distribuidora física BDGD" value={dist} onChange={e=>setDist(Number(e.target.value))}>
       {carteira.data?.empresas.map(e=><option key={e.dist} value={e.dist}>{e.empresa} · DIST {e.dist}</option>)}
       {!carteira.data&&<option value={6600}>EPB · DIST 6600</option>}
      </select>
     </label>
     <Link className={css.button} href="/inteligencia-patrimonial/?aba=panorama">Abrir detalhamento patrimonial</Link>
    </div>
    {carteira.error?<EmptyState title="Inventário econômico indisponível">{carteira.error}</EmptyState>:
     !emp?<LoadingBlock label="Carregando estoque BDGD 2025"/>:
     <div className={css.section}>
      <div className={css.cards}>
       <Stat name="Categorias físicas" value={integer(emp.qtd_categorias)} detail="Estoque por natureza de ativo, com unidade própria"/>
       <Stat name="Postes existentes" value={integer(emp.postes.estoque)} detail="Contagem BDGD, competência 31/12/2025"/>
       <Stat name="Postes com preço documentado" value={integer(emp.postes.com_preco)}
        detail={pct(emp.postes.cobertura_pct)+" de cobertura; "+integer(emp.postes.sem_preco)+" sem preço"}/>
       <Stat name="Patrimônio total a custo de reposição" value="N/D" detail="Não calculável com a cobertura atual; não confundir com BRR"/>
      </div>
      <div className={css.scroll}><table className={css.table}>
       <thead><tr><th>Categoria BDGD</th><th>Estoque físico</th><th>Com preço</th><th>Sem preço</th><th>Cobertura</th></tr></thead>
       <tbody>{emp.categorias.map(c=><tr key={c.ativo}><th>{names[c.ativo]??c.ativo}</th>
        <td>{integer(c.estoque,c.unidade==="km"?2:0)} {c.unidade}</td>
        <td>{integer(c.com_preco)}</td><td>{integer(c.sem_preco,c.unidade==="km"?2:0)} {c.unidade}</td>
        <td>{pct(c.cobertura_pct)}</td></tr>)}</tbody>
      </table></div>
      <p className={css.note}>Subtotais monetários de postes e seus documentos estão no Panorama Patrimonial.
       Não somamos compras de meses-base distintos, estruturas instaladas com fornecimento isolado nem unidades físicas heterogêneas.</p>
     </div>}
   </Block>
   <Block title="Base de Remuneração Regulatória (BRR) divulgada">
    <p className={css.note}><Link href="/metodologia/#economia-brr">Ver fonte e metodologia da BRR</Link></p>
    <p className={css.note}>BRR líquida em R$ milhões divulgada pela concessionária. Valores de revisões tarifárias diferentes; não são preços de reposição extraídos da BDGD.</p>
    {brr.error?<EmptyState title="BRR indisponível">{brr.error}</EmptyState>:
     !brr.data?<LoadingBlock label="Carregando dados regulatórios"/>:
     <div className={css.section}>
      {empresaBrr&&<div className={css.cards}>
       <Stat name={"BRR líquida · "+empresaBrr.empresa} value={money(empresaBrr.brr_liquida_milhoes)+" mi"}
        detail={"Revisão "+dateBR(empresaBrr.ultima_revisao)+"; valor nominal divulgado"}/>
       <Stat name="Custo de reposição total BDGD" value="N/D" detail="Não inferir custo por equipamento dividindo BRR por estoque físico"/>
      </div>}
      <div className={css.scroll}><table className={css.table}>
       <thead><tr><th>Distribuidora</th><th>BRR líquida (R$ milhões)</th><th>Última revisão</th><th>Documento</th></tr></thead>
       <tbody>{brr.data.map(r=><tr key={r.dist}><th>{r.empresa} · DIST {r.dist}</th>
        <td>{money(r.brr_liquida_milhoes)} mi</td><td>{dateBR(r.ultima_revisao)}</td>
        <td><a href={r.fonte} target="_blank" rel="noopener noreferrer">RI Energisa</a></td></tr>)}</tbody>
      </table></div>
      <a href={DATA_ROOT+"/inteligencia-patrimonial/brr-divulgada.csv"} download>Baixar BRR divulgada e datas-base (CSV)</a>
     </div>}
   </Block>
  </div>}

  {aba==="custos"&&<div className={css.section} data-testid="custos-expansao">
   <Block title="Custo de ampliar a rede: composição técnica antes do preço">
    <p className={css.note}><Link href="/metodologia/#economia-custos">Ver fontes e critérios do custo de expansão</Link></p>
    <p className={css.note}>Uma extensão de rede não equivale a um número arbitrário de postes.
     O orçamento depende da tipologia elétrica, da geometria, do traçado, dos materiais e das condições de instalação.</p>
    <div className={css.controls}>
     <label>Distribuidora física
      <select aria-label="Distribuidora de expansão" value={dist} onChange={e=>setDist(Number(e.target.value))}>
       {carteira.data?.empresas.map(e=><option key={e.dist} value={e.dist}>{e.empresa} · DIST {e.dist}</option>)}
       {!carteira.data&&<option value={6600}>EPB</option>}
      </select>
     </label>
    </div>
    <div className={css.cards}>
     <Stat name="Rede MT existente" value={emp?integer(emp.fisicos_base_expansao.rede_mt??0,2)+" km":"N/D"} detail="BDGD: extensão do eixo de rede, não comprimento de cabos"/>
     <Stat name="Rede BT existente" value={emp?integer(emp.fisicos_base_expansao.rede_bt??0,2)+" km":"N/D"} detail="Inventário existente, não estimativa de expansão"/>
     <Stat name="Transformadores MT/BT" value={emp?integer(emp.fisicos_base_expansao.trafo_dist??0):"N/D"} detail="Estoque atual da distribuidora"/>
     <Stat name="Custo incremental de expansão" value="N/D" detail="Faltam cestas de obras e custos por unidade técnica homologados"/>
    </div>
    <h3>Dados necessários para calcular investimento incremental com credibilidade</h3>
    <div className={css.steps}>
     <div className={css.step}><strong>Rede e topologia</strong><p className={css.note}>MT/BT, tensão, fases, comprimento de condutores, bitola e estruturas — não apenas km de eixo.</p></div>
     <div className={css.step}><strong>Materiais e equipamentos</strong><p className={css.note}>Postes, transformadores, estruturas, proteção, isoladores e conectores por solução técnica.</p></div>
     <div className={css.step}><strong>Implantação</strong><p className={css.note}>Montagem, mão de obra, serviços, frete, BDI e condicionantes regionais em mesmo escopo.</p></div>
     <div className={css.step}><strong>Referencial econômico</strong><p className={css.note}>Preço documentado, data-base, unidade monetária e equivalência técnica ao tipo de ativo.</p></div>
    </div>
    <div className={css.warning}>O PDD informa planejamento financeiro agregado, não custo por quilômetro. A BRR é referência de capital reconhecido e não preço de obra futura. Indicadores R$/km devem continuar indisponíveis até reconciliação das cestas.</div>
   </Block>
   <Block title="Fontes de preços já catalogadas">
    <div className={css.cards}>
     <Stat name="Compras, atas e propostas" value="22" detail="Referências de preços documentais (origem, item, unidade e escopo)"/>
     <Stat name="Custos de obras SEOP/PA" value="18" detail="Planilha pública de outubro/2024, orçamento sem BDI, separado de contratos"/>
     <Stat name="Correspondências patrimoniais piloto" value="5" detail="Modelos de postes classe C; não cobertura monetária nacional"/>
    </div>
    <div className={css.controls}>
      <Link href="/inteligencia-patrimonial/?aba=catalogo" className={css.button}>Consultar catálogo e documentos</Link>
      <a href={sourcePNCP} target="_blank" rel="noopener noreferrer" className={css.button}>PNCP</a>
      <a href={sourceSINAPI} target="_blank" rel="noopener noreferrer" className={css.button}>SINAPI / CAIXA</a>
    </div>
   </Block>
  </div>}

  <p className={css.footer}>Painel analítico independente, não oficial da ANEEL. Competência física BDGD: 31/12/2025. PDD, BRR, preços e contabilidade possuem conceitos e datas-base distintos; consulte cada fonte antes de compará-los.</p>
 </main>;
}

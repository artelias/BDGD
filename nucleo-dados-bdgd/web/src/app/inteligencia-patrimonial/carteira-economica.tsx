"use client";
import { useState } from "react";
import { DATA_ROOT, useAsset } from "@/lib/data-context";
import { DataError, LoadingBlock } from "@/components/ui/Feedback";
import s from "./painel.module.css";

type Categoria = {
  dist:number; ativo:string; medida:string; unidade:string; status:string; estoque:number;
  com_preco:number; sem_preco:number; cobertura_pct:number;
  subtotal_nominal_centavos:number|null; escopo:string|null; mes_base:string|null; motivo:string|null;
};
type Parcela = { municipio:string; escopo:string; mes_base:string; quantidade:number; subtotal_nominal_centavos:number; itens_precificados:{descricao:string; quantidade:number; preco_unitario_centavos:number; subtotal_centavos:number; origem:string; url:string}[]; };
type Empresa = {
  dist:number; empresa:string; categorias:Categoria[]; qtd_categorias:number; categorias_com_preco:string[];
  fisicos_base_expansao:Record<string,number|null>;
  postes:{estoque:number; com_preco:number; sem_preco:number; cobertura_pct:number};
  parcelas_monetarias:Parcela[]; subtotal_postes_unificado_centavos:number|null; motivo_sem_total:string|null;
};
type Produto = {
  schema:string; competencia_bdgd:string; distribuidores_piloto?:number; distribuidoras_piloto:number;
  cobertura_postes_piloto:{estoque:number;com_preco:number;sem_preco:number;pct:number};
  valoracao_total_empresa:string; expansao_rede:string; interpretacao:string;
  empresas:Empresa[];
};
const nomes:Record<string,string>={
  bancos_capacitores:"Bancos de capacitores",barramentos:"Barramentos",chaves:"Chaves",
  disjuntores:"Disjuntores",geradores:"Geradores",iluminacao:"Iluminação",
  medidores:"Medidores",postes:"Postes",ramais:"Ramais",reatores:"Reatores",
  rede_at:"Rede AT",rede_bt:"Rede BT",rede_mt:"Rede MT",reguladores:"Reguladores",
  religadores:"Religadores",seccionalizadores:"Seccionalizadores",subestacoes:"Subestações",
  torres:"Torres",trafo_dist:"Transformadores de distribuição",
  trafo_forca:"Transformadores de força",trafo_medida:"Transformadores de medida"
};
const municipios:Record<string,string>={"1200401":"Rio Branco (AC)","2501153":"Areia de Baraúnas (PB)","2507507":"João Pessoa (PB)"};
const n=(x:number,d=0)=>new Intl.NumberFormat("pt-BR",{maximumFractionDigits:d}).format(x);
const pct=(x:number)=>n(x,2)+"%";
const money=(centavos:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(centavos/100);
const periodo=(x:string)=>x.slice(5)+"/"+x.slice(0,4);
const fisico=(v:number|null,unidade:string)=>v===null?"N/D":n(v,unidade==="km"?2:0)+" "+unidade;

/** Valor econômico condicionado ao matching documental: NÃO extrapola os preços da amostra. */
export function CarteiraEconomica() {
  const {data,error}=useAsset<Produto>("inteligencia-patrimonial/carteira-economica.json");
  const [dist,setDist]=useState(6600);
  if(error) return <section className={s.section}><DataError error={error}/></section>;
  if(!data) return <section className={s.section}><LoadingBlock label="Carregando carteira econômica do estoque BDGD"/></section>;
  const e=data.empresas.find(x=>x.dist===dist)??data.empresas[0];
  if(!e) return <section className={s.section}><p>N/D — sem empresa na versão publicada.</p></section>;
  const f=e.fisicos_base_expansao;
  return <section className={s.section} data-testid="carteira-economica" aria-labelledby="carteira-titulo">
    <h2 id="carteira-titulo">Carteira econômica da infraestrutura existente</h2>
    <p><a href="/metodologia/#economia-estoque">Metodologia da cobertura e dos custos por ativo</a></p>
    <p>Inventário físico BDGD de 2025 × custo de reposição <strong>parcialmente documentado</strong>. A plataforma distingue o que a distribuidora possui, o que tem preço compatível e o que ainda não pode ser estimado.</p>
    <div className={s.filters}>
      <label>Distribuidora (piloto)
        <select aria-label="Distribuidora da carteira econômica" value={e.dist} onChange={ev=>setDist(Number(ev.target.value))}>
          {data.empresas.map(v=><option key={v.dist} value={v.dist}>{v.empresa} · DIST {v.dist}</option>)}
        </select>
      </label>
      <a href={DATA_ROOT+"/inteligencia-patrimonial/carteira-economica.csv"} download>Baixar carteira física e cobertura (CSV)</a>
    </div>
    <div className={s.cards}>
      <article className={s.box}>
        <p className="caption">Categorias físicas cadastradas</p>
        <strong className={s.amount}>{n(e.qtd_categorias)}</strong>
        <p className="caption">{e.categorias_com_preco.length} categoria(s) com alguma correspondência monetária</p>
      </article>
      <article className={s.box}>
        <p className="caption">Postes em serviço — estoque</p>
        <strong className={s.amount}>{n(e.postes.estoque)}</strong>
        <p className="caption">BDGD 31/12/2025, medida em unidades</p>
      </article>
      <article className={s.box}>
        <p className="caption">Postes com referência documental</p>
        <strong className={s.amount}>{n(e.postes.com_preco)}</strong>
        <p className="caption">Cobertura {pct(e.postes.cobertura_pct)} · {n(e.postes.sem_preco)} sem preço</p>
      </article>
      <article className={s.box}>
        <p className="caption">Valor referencial da empresa inteira</p>
        <strong className={s.amount}>N/D</strong>
        <p className="caption">Sem cobertura completa de materiais, equipamentos e instalações; não significa custo zero</p>
      </article>
    </div>
    <div className={s.box}>
      <strong>Parcela efetivamente monetizada — {e.empresa}</strong>
      {!e.parcelas_monetarias.length?
        <p className="muted">N/D — ainda não existe correspondência técnica de preço aprovada para os postes desta distribuidora.</p>:
        <div className={s.cards} style={{marginTop:12}}>
          {e.parcelas_monetarias.map((p,i)=><article className={s.box} key={p.municipio+"-"+p.mes_base+"-"+i}>
            <p className="caption">{municipios[p.municipio]??p.municipio} · {periodo(p.mes_base)}</p>
            <strong className={s.amount}>{money(p.subtotal_nominal_centavos)}</strong>
            <p className="caption">{n(p.quantidade)} postes · {p.escopo}</p>
            <details className={s.item}>
              <summary>Modelos de postes e documentos utilizados</summary>
              {p.itens_precificados.map((item,j)=><div key={j} className={s.item}>
                <p><strong>{item.descricao}</strong></p>
                <p>{n(item.quantidade)} postes × {money(item.preco_unitario_centavos)} = {money(item.subtotal_centavos)}</p>
                <p className="caption">{item.origem}</p>
                <p><a href={item.url} target="_blank" rel="noopener noreferrer">Ver documento original</a></p>
              </div>)}
            </details>
          </article>)}
        </div>}
      <p className="caption" style={{marginTop:12}}>São subtotais documentais de parte do estoque, não o valor econômico de todos os ativos da concessionária. Valores de meses-base e/ou escopos diferentes não são somados como patrimônio.</p>
      {e.motivo_sem_total&&<p className="caption">{e.motivo_sem_total}</p>}
    </div>
    <div className={s.box}>
      <h3 style={{marginTop:0}}>Cobertura de custos por categoria física</h3>
      <p className="caption" style={{marginBottom:12}}>21 categorias · estoque e cobertura por unidade física; N/D nos subtotais sem preço, jamais R$ 0.</p>
      <div className={s.scroll}>
        <table className={s.grid} data-testid="carteira-tabela">
          <thead><tr><th scope="col">Ativo</th><th scope="col">Estoque BDGD</th><th scope="col">Com referência</th><th scope="col">Sem preço</th><th scope="col">Cobertura</th><th scope="col">Custo referencial parcial</th></tr></thead>
          <tbody>{e.categorias.map(r=><tr key={r.ativo}>
            <th scope="row">{nomes[r.ativo]??r.ativo}</th>
            <td>{fisico(r.estoque,r.unidade)}</td>
            <td>{fisico(r.com_preco,r.unidade)}</td>
            <td>{fisico(r.sem_preco,r.unidade)}</td>
            <td>{pct(r.cobertura_pct)}</td>
            <td>{r.subtotal_nominal_centavos!==null?money(r.subtotal_nominal_centavos):r.com_preco>0?"Ver parcelas por data-base":"N/D"}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
    <div className={s.box} data-testid="carteira-expansao">
      <h3 style={{marginTop:0}}>Base física para avaliar ampliação da rede</h3>
      <p>A expansão deve partir das características da rede da empresa e de uma composição de obra equivalente, e não de uma compra arbitrária de equipamentos.</p>
      <div className={s.cards} style={{marginTop:12}}>
        {[
          ["Rede MT existente",f.rede_mt,"km"],["Rede BT existente",f.rede_bt,"km"],
          ["Postes existentes",f.postes,"un"],["Transformadores MT/BT",f.trafo_dist,"un"]
        ].map(([titulo,valor,un],i)=><article className={s.box} key={i}>
          <p className="caption">{titulo}</p>
          <strong className={s.amount}>{fisico(valor as number|null,un as string)}</strong>
        </article>)}
      </div>
      <p style={{marginTop:12}}><strong>Custo incremental de expansão: N/D.</strong> Para precificar novos quilômetros de rede, faltam composições verificadas de postes, cabos/bitolas, estruturas, equipamentos de proteção, transformadores e instalação na mesma base monetária.</p>
      <p className="caption">A BDGD contém as dimensões físicas iniciais para um modelo futuro. Não existe ainda cesta de obra completa homologada; por isso não apresentamos um CAPEX artificial.</p>
    </div>
    <p className="caption">Piloto restrito a três distribuidoras (EAC, EMR, EPB), 21 categorias por empresa. Confronto monetário derivado apenas de cinco correspondências de postes classe C. A BRR regulatória da Energisa aparece separadamente nesta página, com outro escopo e datas de revisão.</p>
  </section>;
}

"use client";
import { useEffect, useMemo, useState } from "react";
import { DATA_ROOT, useAsset } from "@/lib/data-context";
import { LoadingBlock, DataError } from "@/components/ui/Feedback";
import { ConsultaPrecos } from "./consulta-precos";
import s from "./painel.module.css";

type Grupo = {arquivo:number; fonte:string; categoria:string; regiao:string|null; quantidade:number};
type Valor = string|number|null;
type Coluna = {v:Valor[]; i:number[]};
const moeda = new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:6});
const normalizar = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
function Itens({grupo}:{grupo:Grupo}) {
  const [colunas,setColunas] = useState<Coluna[]>();
  const [erro,setErro] = useState("");
  const [busca,setBusca] = useState("");
  const [pagina,setPagina] = useState(0);
  const [filtros,setFiltros] = useState<Record<number,string>>({});
  useEffect(()=>{
    const controle = new AbortController();
    async function ler() {
      const r = await fetch(DATA_ROOT+"/inteligencia-patrimonial/catalogo/"+grupo.arquivo+".json.gz",{signal:controle.signal});
      if (!r.ok) throw Error("HTTP "+r.status);
      const bytes = new Uint8Array(await r.arrayBuffer());
      const conteudo = bytes[0] === 31 && bytes[1] === 139
        ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
        : new TextDecoder().decode(bytes);
      if (!controle.signal.aborted) setColunas(JSON.parse(conteudo));
    }
    ler().catch(e=>{if(!controle.signal.aborted)setErro(String(e));});
    return ()=>controle.abort();
  },[grupo.arquivo]);
  const itens = useMemo(()=>{
    if (!colunas) return [];
    const termos = normalizar(busca).trim().split(/\s+/).filter(Boolean);
    return Array.from({length:grupo.quantidade},(_,i)=>i).filter(i=>{
      if (Object.entries(filtros).some(([k,v])=>v && String(colunas[+k].v[colunas[+k].i[i]??0]??"N/D") !== v)) return false;
      if(!termos.length) return true;
      const ficha = normalizar([0,1,2,3,7,10,11,12].map(k=>colunas[k].v[colunas[k].i[i]??0]).join(" "));
      return termos.every(t=>ficha.includes(t));
    });
  },[colunas,grupo.quantidade,busca,filtros]);
  if(erro) return <DataError error={erro}/>;
  if(!colunas) return <LoadingBlock label="Carregando referências do recorte"/>;
  const valor = (k:number,i:number) => colunas[k].v[colunas[k].i[i]??0];
  const limite=20;
  return <><div className={s.filters}>{([[1,"Tensão"],[2,"TUC"],[3,"Data-base"],[10,"Confiabilidade"]] as const).map(([k,label])=><label key={k}>{label}<select value={filtros[k]??""} onChange={e=>{setFiltros({...filtros,[k]:e.target.value});setPagina(0);}}><option value="">Todos</option>{colunas[k].v.map(v=><option key={String(v)}>{v??"N/D"}</option>)}</select></label>)}
    <label>Buscar neste recorte<input type="search" value={busca} onChange={e=>{setBusca(e.target.value);setPagina(0);}} placeholder="Potência, tensão, material, TUC ou data"/></label></div>
    <p>{itens.length.toLocaleString("pt-BR")} referências encontradas</p>
    <div>{itens.slice(pagina*limite,(pagina+1)*limite).map(i=>{
      const preco=valor(5,i), atualizado=valor(13,i);
      const spec=JSON.parse(String(valor(12,i)??"{}"));
      return <details key={i} className={s.item}><summary>{valor(0,i)} · {preco==null? "Fórmula":moeda.format(Number(preco))} {valor(4,i) && "/ "+valor(4,i)}</summary>
        <dl><dt>Data-base</dt><dd>{valor(3,i)??"N/D"}</dd><dt>Escopo</dt><dd>{valor(11,i)}</dd><dt>Fonte</dt><dd>{grupo.fonte} · {valor(10,i)}</dd>
        <dt>Especificação</dt><dd>{Object.entries(spec).map(([k,v])=>k+" = "+v).join(" · ")}</dd><dt>Atualização</dt><dd>{valor(9,i)} · Valor atualizado {atualizado==null?"N/D":moeda.format(Number(atualizado))}</dd>
        {valor(6,i)&&<><dt>Fórmula</dt><dd>{valor(6,i)}</dd></>}<dt>Aplicação</dt><dd>{valor(14,i)}</dd><dt>Documento</dt><dd><a target="_blank" rel="noreferrer" href={String(valor(8,i))}>{valor(7,i)}</a></dd></dl></details>;
    })}</div>
    {itens.length>limite && <div className={s.filters}><button className={s.step} disabled={!pagina} onClick={()=>setPagina(p=>p-1)}>Anterior</button><span>Página {pagina+1} de {Math.ceil(itens.length/limite)}</span><button className={s.step} disabled={(pagina+1)*limite>=itens.length} onClick={()=>setPagina(p=>p+1)}>Próxima</button></div>}</>;
}
export function Catalogo(){
  const {data,error}=useAsset<Grupo[]>("inteligencia-patrimonial/catalogo.json");
  const [fonte,setFonte]=useState("Pregão 094/2024, Campo Verde");
  const [id,setId]=useState<number|null>(null);
  if(error)return <DataError error={error}/>;
  if(!data)return <LoadingBlock/>;
  const fontes = [...new Set(data.map(g=>g.fonte))];
  const grupos = data.filter(g=>g.fonte===fonte);
  const grupo = grupos.find(g=>g.arquivo===id)??grupos[0];
  return <section className={s.section}><h2>Catálogo de preços referenciais</h2><p>Consulte o preço no mês-base e abra a ficha para conferir a especificação, a unidade e a origem.</p>
    <ConsultaPrecos />
    <a download href={DATA_ROOT+"/inteligencia-patrimonial/precos-distribuicao.csv"}>Baixar preços de compras e propostas de distribuição (CSV)</a>
    <div className={s.filters}><label>Fonte<select value={fonte} onChange={e=>{setFonte(e.target.value);setId(null);}}>{fontes.map(f=><option key={f}>{f}</option>)}</select></label>
    <label>Categoria e região<select value={grupo?.arquivo} onChange={e=>setId(Number(e.target.value))}>{grupos.map(g=><option key={g.arquivo} value={g.arquivo}>{g.categoria} · {g.regiao??"Abrangência do documento"}</option>)}</select></label></div>
    {grupo&&<Itens key={grupo.arquivo} grupo={grupo}/>}</section>;
}

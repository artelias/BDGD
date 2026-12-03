/** NUC-61: carteira econômica = estoque físico BDGD + monetização PARCIAL verificável.
 * Não há extrapolação, valoração de 0 como ausência ou soma de escopos distintos. */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dir=resolve(dirname(fileURLToPath(import.meta.url)),"../public/data/2025-12-31/inteligencia-patrimonial");
const fonte=x=>JSON.parse(readFileSync(resolve(dir,x),"utf8"));
const cobertura=fonte("cobertura.json"), panorama=fonte("panorama.json"), atribuicoes=fonte("atribuicoes.json");
const nomes={26:"EAC",6585:"EMR",6600:"EPB"},dists=[26,6585,6600];
if(cobertura.length!==63||panorama.length!==3||atribuicoes.length!==5)throw Error("Produtos de origem alterados: reconciliar antes de publicar.");
const valorProduto=r=>({dist:r.dist,ativo:r.ativo,medida:r.medida,unidade:r.unidade,status:r.status,estoque:r.estoque,com_preco:r.valorados,sem_preco:r.sem_preco,cobertura_pct:r.cobertura_pct,subtotal_nominal_centavos:r.subtotal===null?null:Math.round(r.subtotal*100),escopo:r.escopo,mes_base:r.base,motivo:r.motivo});
const empresas=dists.map(dist=>{
 const linhas=cobertura.filter(x=>x.dist===dist).sort((a,b)=>a.ativo.localeCompare(b.ativo));
 const p=panorama.find(x=>x.dist===dist),postes=linhas.find(x=>x.ativo==="postes");
 if(!p||!postes||linhas.length!==21)throw Error("Inventário não reconciliado "+dist);
 const fisicos=Object.fromEntries(["rede_mt","rede_bt","rede_at","postes","trafo_dist","subestacoes","chaves","religadores"].map(k=>[k,linhas.find(x=>x.ativo===k)?.estoque??null]));
 const grupos=p.parcelas.map(x=>{
  const fichas=atribuicoes.filter(a=>a.dist===dist&&a.base===x.base&&a.escopo===x.escopo);
  if(fichas.reduce((v,a)=>v+a.quantidade,0)!==x.quantidade||
      fichas.reduce((v,a)=>v+Math.round(a.subtotal*100),0)!==Math.round(x.subtotal*100)) throw Error("Fichas de preço não reconciliadas "+dist+":"+x.base);
  return {municipio:x.municipio,escopo:x.escopo,mes_base:x.base,quantidade:x.quantidade,subtotal_nominal_centavos:Math.round(x.subtotal*100),
    itens_precificados:fichas.map(a=>({descricao:a.descricao,quantidade:a.quantidade,preco_unitario_centavos:Math.round(a.preco*100),subtotal_centavos:Math.round(a.subtotal*100),origem:a.origem,url:a.url}))};
});
 if(grupos.reduce((v,x)=>v+x.quantidade,0)!==postes.valorados)throw Error("Quantidade de postes divergiu "+dist);
 if(p.subtotal!==null&&grupos.reduce((v,x)=>v+x.subtotal_nominal_centavos,0)!==Math.round(p.subtotal*100))throw Error("Subtotal monetário divergiu "+dist);
 return {dist,empresa:nomes[dist],categorias:linhas.map(valorProduto),qtd_categorias:linhas.length,categorias_com_preco:linhas.filter(x=>x.valorados>0).map(x=>x.ativo),fisicos_base_expansao:fisicos,postes:{estoque:postes.estoque,com_preco:postes.valorados,sem_preco:postes.sem_preco,cobertura_pct:postes.cobertura_pct},parcelas_monetarias:grupos,subtotal_postes_unificado_centavos:p.subtotal===null?null:Math.round(p.subtotal*100),motivo_sem_total:p.subtotal===null&&grupos.length?"Valores de meses-base ou escopos diferentes, não agregáveis como total monetário homogêneo.":p.subtotal===null?"Nenhuma correspondência monetária de poste auditada.":null};
});
const total=empresas.reduce((x,e)=>x+e.postes.estoque,0),com=empresas.reduce((x,e)=>x+e.postes.com_preco,0);
const doc={schema:"carteira-economica-20261203-v1",competencia_bdgd:"2025-12-31",distribuidoras_piloto:3,fonte_estoque:"inteligencia-patrimonial/cobertura.json (inventário físico BDGD 2025, 21 categorias por DIST)",fonte_correspondencias:"inteligencia-patrimonial/atribuicoes.json (5 correspondências classe C)",fonte_parcelas:"inteligencia-patrimonial/panorama.json (subtotal por escopo e mês-base)",interpretacao:"Painel de estoque físico e custo referencial SOMENTE da parte precificada. A ausência de correspondência técnica é N/D, nunca zero. Estoques de unidades diferentes não são somados. Valores de escopos ou meses-base diferentes não formam patrimônio total nem CAPEX.",valoracao_total_empresa:"N/D — cobertura monetária incompleta; não há preço de reposição homologado para todo o inventário.",expansao_rede:"N/D — exige composição de rede por tipologia e custo/km (materiais, acessórios, transformadores, proteção e instalação) e preço compatível com a base física.",cobertura_postes_piloto:{estoque:total,com_preco:com,sem_preco:total-com,pct:Number((100*com/total).toFixed(8))},empresas};
const json=JSON.stringify(doc,null,2)+"\n";
const campos=["dist","empresa","ativo","medida","unidade","estoque_bdgd","qtd_com_preco","qtd_sem_preco","cobertura_pct","subtotal_nominal_brl","escopo","mes_base","status","motivo"];
const esc=v=>/[;"\r\n]/.test(String(v??""))?'"'+String(v??"").replaceAll('"','""')+'"':String(v??"");
const csv="\uFEFF"+campos.join(";")+"\r\n"+empresas.flatMap(e=>e.categorias.map(x=>[e.dist,e.empresa,x.ativo,x.medida,x.unidade,x.estoque,x.com_preco,x.sem_preco,x.cobertura_pct,x.subtotal_nominal_centavos===null?"":(x.subtotal_nominal_centavos/100).toFixed(2).replace(".",","),x.escopo??"",x.mes_base??"",x.status,x.motivo??""].map(esc).join(";"))).join("\r\n")+"\r\n";
for(const [file,content] of [["carteira-economica.json",json],["carteira-economica.csv",csv]]){
 const path=resolve(dir,file);
 if(process.argv.includes("--check")){if(readFileSync(path,"utf8")!==content)throw Error("Produto não reproduzido: "+file);}
 else writeFileSync(path,content);
}
console.log("Cartei​ra econômica BDGD: 3 DIST, 21 categorias cada; estoque monetizado apenas quando há vínculo, produtos reproduzidos.");

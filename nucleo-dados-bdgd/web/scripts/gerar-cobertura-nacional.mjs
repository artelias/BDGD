/** NUC-69 — cobertura econômica do universo BDGD 2025, sem inferência financeira.
 * Gerar: node scripts/gerar-cobertura-nacional.mjs
 * Verificar: node scripts/gerar-cobertura-nacional.mjs --check
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../public/data/2025-12-31");
const ler=x=>JSON.parse(readFileSync(resolve(root,x),"utf8"));
const idx=ler("index.json");
const brr=ler("inteligencia-patrimonial/brr-divulgada.json");
const piloto=ler("inteligencia-patrimonial/carteira-economica.json");
const ids=new Set(idx.distribuidoras.map(x=>x.dist));
if(idx.distribuidoras.length!==99||ids.size!==99||brr.length!==9||piloto.empresas.length!==3) throw Error("Contrato nacional BDGD/BRR/carteira mudou; auditar antes de republicar.");
if(!brr.every(x=>ids.has(x.dist))||!piloto.empresas.every(x=>ids.has(x.dist)))throw Error("BRR ou piloto sem DIST no índice BDGD.");
const rows=idx.distribuidoras.map(d=>{
 const r=brr.find(x=>x.dist===d.dist),c=piloto.empresas.find(x=>x.dist===d.dist);
 return {
   dist:d.dist,sigla:d.sigla,nome:d.nome,grupo:d.grupo,grupo_status:d.grupo_status,ufs:d.ufs,
   bdgd:{status:"publicada_2025",competencia:"2025-12-31"},
   brr:r?{status:"valor_divulgado",valor_liquido_milhoes:r.brr_liquida_milhoes,data_ultima_revisao:r.ultima_revisao,fonte:r.fonte}:
     {status:"nao_catalogada",valor_liquido_milhoes:null,data_ultima_revisao:null,fonte:null},
   custo_referencial:c?{
      status:c.postes.com_preco>0?"precificacao_parcial":"piloto_sem_precos",
      categorias_auditadas:c.qtd_categorias,
      postes_estoque:c.postes.estoque,
      postes_com_preco:c.postes.com_preco,
      cobertura_postes_pct:c.postes.cobertura_pct
   }:{status:"nao_avaliado_no_piloto",categorias_auditadas:null,postes_estoque:null,postes_com_preco:null,cobertura_postes_pct:null}
 };
}).sort((a,b)=>a.dist-b.dist);
const summary={
  bdgd_distribuidoras:rows.length,
  com_brr_divulgada:rows.filter(x=>x.brr.status==="valor_divulgado").length,
  piloto_precificacao_auditado:rows.filter(x=>x.custo_referencial.status!=="nao_avaliado_no_piloto").length,
  com_preco_compativel:rows.filter(x=>x.custo_referencial.status==="precificacao_parcial").length,
  piloto_sem_preco:rows.filter(x=>x.custo_referencial.status==="piloto_sem_precos").length,
  fora_do_piloto:rows.filter(x=>x.custo_referencial.status==="nao_avaliado_no_piloto").length
};
if(summary.bdgd_distribuidoras!==99||summary.com_brr_divulgada!==9||summary.piloto_precificacao_auditado!==3)throw Error("Cobertura nacional inesperada.");
const product={
  schema:"cobertura-economica-nacional-v1",
  competencia_bdgd:"2025-12-31",
  fonte_bdgd:"index.json — 99 distribuidores com BDGD 2025",
  fonte_brr:"inteligencia-patrimonial/brr-divulgada.json — somente BRR selecionadas do RI Energisa",
  fonte_precos:"inteligencia-patrimonial/carteira-economica.json — somente pilotos EAC, EMR e EPB",
  criterio:"Sem BRR catalogada não significa BRR inexistente; fora do piloto não significa ausência de preço no mercado. Valor de BRR não equivale a custo do estoque BDGD. Não agregar monetariamente revisões diferentes.",
  resumo:summary,distribuidoras:rows
};
const raw=JSON.stringify(product,null,2)+"\n";
const headings=["DIST","Distribuidora","Sigla BDGD","Grupo conforme índice","Grupo validado?","UF","BDGD 2025","BRR catálogo","BRR líquida (R$ milhões)","Data revisão BRR","Preço de estoque","Categorias auditadas","Postes existentes piloto","Postes com preço piloto","Cobertura postes piloto (%)","Fonte BRR"];
const safeCSV=v=>{
 const str=String(v??"");
 const escaped=/^[=+@\t\r]/.test(str)?"'"+str:str;
 return '"'+escaped.replaceAll('"','""')+'"';
};
const makeRows=product.distribuidoras.map(r=>[
 r.dist,r.nome,r.sigla,r.grupo??"",r.grupo_status==="verificado"?"Sim":"Não",r.ufs.join("|"),r.bdgd.status,r.brr.status,
 r.brr.valor_liquido_milhoes===null?"":String(r.brr.valor_liquido_milhoes).replace(".",","),
 r.brr.data_ultima_revisao??"",r.custo_referencial.status,
 r.custo_referencial.categorias_auditadas??"",
 r.custo_referencial.postes_estoque??"",
 r.custo_referencial.postes_com_preco??"",
 r.custo_referencial.cobertura_postes_pct===null?"":String(r.custo_referencial.cobertura_postes_pct).replace(".",","),
 r.brr.fonte??""
]);
const csv="\uFEFF"+[headings,...makeRows].map(row=>row.map(safeCSV).join(";")).join("\r\n")+"\r\n";
const destino=resolve(root,"investimentos/cobertura-nacional.json");
const csvDestino=resolve(root,"investimentos/cobertura-nacional.csv");
if(process.argv.includes("--check")){
 if(readFileSync(destino,"utf8")!==raw||readFileSync(csvDestino,"utf8")!==csv)
   throw Error("Cobertura nacional (JSON/CSV) não reproduzida byte a byte.");
 console.log("Cobertura nacional reconciliada: 99 BDGD, 9 BRR catalogadas, 3 pilotos de preço.");
}else{
 writeFileSync(destino,raw);writeFileSync(csvDestino,csv);
 console.log("Cobertura nacional materializada: JSON e CSV.");
}

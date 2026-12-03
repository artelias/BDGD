import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { anoPdd, csvPdd, formatarMontanteFonte, selecionarPdd, validarPddIndex, type PddProduto } from "../src/lib/investimentos-pdd";

const path = resolve(__dirname,"../public/data/2025-12-31/investimentos/pdd/index.json");
const manifest=()=>JSON.parse(readFileSync(path,"utf8"));

describe("NUC-69 — PDD produto regulatório auditável",()=>{
 it("a fonte oficial é rastreável; dados não importados não recebem valores inventados",()=>{
  const d=validarPddIndex(manifest());
  expect(d.fonte).toBe("https://dadosabertos.aneel.gov.br/dataset/pdd");
  if(d.status==="aguardando_ingestao"){
    expect(d.agentes).toHaveLength(0);
    expect(d.linhas_origem).toBe(0);
    expect(d.sha256).toBeNull();
  } else {
    expect(d.agentes_distintos).toBeGreaterThan(0);
    expect(d.sha256).toMatch(/^[a-f0-9]{64}$/);
    for(const a of d.agentes){
      expect(a.arquivo).toMatch(/^agentes\/[a-f0-9]{16}\.json$/);
    }
    const brasil=resolve(__dirname,"../public/data/2025-12-31/investimentos/pdd/brasil.json");
    expect(readFileSync(brasil,"utf8")).toContain('"projecoes"');
  }
 });
 it("recusa manifesto falso de publicação sem fontes",()=>{
  expect(()=>validarPddIndex({...manifest(),status:"publicado",agentes:[],sha256:null})).toThrow();
  expect(()=>validarPddIndex({schema:"desconhecido",status:"publicado",agentes:[]})).toThrow();
 });
 it("consulta agregação offline exata, sem somar ou interpolar no browser",()=>{
  const doc:PddProduto={schema:"aneel-pdd-v1",agente:{id:"teste",sigla:"TESTE",cnpj:"",uf:"",regiao:""},
    anos:[2025],tipos:["Expansão"],classes:["MT"],projecoes:[{
      ano:2025,tipo:"Expansão",classe:"MT",planejado_centavos:100000,realizado_centavos:0,
      n_planejado:1,n_realizado:1,n_pares:1,cobertura_pares_pct:100,linhas:1,execucao_pct:0
    },{
      ano:2025,tipo:"*",classe:"*",planejado_centavos:100000,realizado_centavos:null,
      n_planejado:1,n_realizado:0,n_pares:0,cobertura_pares_pct:0,linhas:1,execucao_pct:null
    }]};
  expect(selecionarPdd(doc,2025,"Expansão","MT")?.realizado_centavos).toBe(0);
  expect(selecionarPdd(doc,2025,"Expansão","MT")?.cobertura_pares_pct).toBe(100);
  expect(selecionarPdd(doc,2025,"*","*")?.realizado_centavos).toBeNull();
  expect(selecionarPdd(doc,2024,"*","*")).toBeNull();
  expect(formatarMontanteFonte(0)).toBe("0,00");
  expect(formatarMontanteFonte(null)).toBe("N/D");
  expect(anoPdd("*")).toBe("*");
  expect(anoPdd("2025")).toBe(2025);
  expect(()=>anoPdd("2050.5")).toThrow();
 });
 it("exporta CSV com preservação da origem e unidade não homologada",()=>{
   const csv=csvPdd({ano:2025,tipo:"Expansão",classe:"MT",planejado_centavos:2540357,
     realizado_centavos:null,execucao_pct:null,n_planejado:1,n_realizado:0,linhas:1},"EPB");
   expect(csv).toContain('"25403,57"');
   expect(csv).toContain('"EPB"');
   expect(csv).toContain('"não confirmada no dicionário ANEEL"');
   expect(csv).not.toContain('"null"');
 });
});

describe("NUC-69 — cobertura econômica nacional, sem rateio ou preços presumidos",()=>{
 const dir=resolve(__dirname,"../public/data/2025-12-31");
 const national=()=>JSON.parse(readFileSync(resolve(dir,"investimentos/cobertura-nacional.json"),"utf8"));
 const raw=(file:string)=>JSON.parse(readFileSync(resolve(dir,file),"utf8"));
 it("reconcilia exatamente 99 BDGD, 9 BRR catalogadas e 3 empresas piloto",()=>{
   const x=national(),bdgd=raw("index.json"),brr=raw("inteligencia-patrimonial/brr-divulgada.json"),
   piloto=raw("inteligencia-patrimonial/carteira-economica.json");
   expect(x.schema).toBe("cobertura-economica-nacional-v1");
   expect(x.distribuidoras).toHaveLength(99);
   expect(new Set(x.distribuidoras.map((z:{dist:number})=>z.dist)).size).toBe(99);
   expect(x.resumo).toMatchObject({
      bdgd_distribuidoras:99,com_brr_divulgada:9,piloto_precificacao_auditado:3,
      com_preco_compativel:2,piloto_sem_preco:1,fora_do_piloto:96
   });
   for(const r of bdgd.distribuidoras){
     const z=x.distribuidoras.find((q:{dist:number})=>q.dist===r.dist);
     expect(z).toBeDefined();
     expect(z.sigla).toBe(r.sigla);
     expect(z.nome).toBe(r.nome);
     const br=brr.find((q:{dist:number})=>q.dist===r.dist);
     expect(z.brr.status).toBe(br?"valor_divulgado":"nao_catalogada");
     expect(z.brr.valor_liquido_milhoes).toBe(br?.brr_liquida_milhoes??null);
     const pt=piloto.empresas.find((q:{dist:number})=>q.dist===r.dist);
     expect(z.custo_referencial.status).toBe(!pt?"nao_avaliado_no_piloto":pt.postes.com_preco>0?"precificacao_parcial":"piloto_sem_precos");
     expect(z.custo_referencial.postes_com_preco).toBe(pt?.postes.com_preco??null);
   }
 });
 it("separa EMR com custo N/D de 96 empresas ainda não avaliadas",()=>{
   const x=national().distribuidoras;
   const emr=x.find((z:{dist:number})=>z.dist===6585);
   expect(emr.custo_referencial.status).toBe("piloto_sem_precos");
   expect(emr.custo_referencial.postes_com_preco).toBe(0);
   const outras=x.filter((z:{custo_referencial:{status:string}})=>z.custo_referencial.status==="nao_avaliado_no_piloto");
   expect(outras).toHaveLength(96);
   expect(outras.every((z:{custo_referencial:{postes_com_preco:number|null}})=>z.custo_referencial.postes_com_preco===null)).toBe(true);
 });
 it("exporta 99 linhas CSV auditáveis, preservando status e sem inventar preço",()=>{
   const csv=readFileSync(resolve(dir,"investimentos/cobertura-nacional.csv"),"utf8");
   const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
   expect(lines).toHaveLength(100);
   expect(lines[0]).toContain('"BRR líquida (R$ milhões)"');
   const epb=lines.find(x=>x.startsWith('"6600";'));
   expect(epb).toContain('"precificacao_parcial"');
   expect(epb).not.toContain('"nao_avaliado_no_piloto"');
   const noPrice=lines.find(x=>x.includes('"nao_avaliado_no_piloto"'));
   expect(noPrice).toBeDefined();
 });
});

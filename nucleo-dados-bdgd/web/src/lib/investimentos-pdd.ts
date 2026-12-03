/** NUC-69 — leitura estrita dos agregados PDD materializados, sem somas financeiras no navegador. */
export type PddLinha = {
 ano: number | "*"; tipo: string; classe: string; planejado_centavos: number | null;
 realizado_centavos: number | null; n_planejado: number; n_realizado: number; n_pares?: number;
 cobertura_planejado_pct?: number; cobertura_realizado_pct?: number; cobertura_pares_pct?: number;
 linhas: number; execucao_pct: number | null; barra_planejado_pct?: number; barra_realizado_pct?: number;
};
export type PddAgente = { id:string; sigla:string; cnpj:string; uf:string; regiao:string; arquivo?:string; anos?:number[]; linhas?:number };
export type PddIndex = {
 schema:string; status:"publicado"|"aguardando_ingestao"; fonte:string; csv:string;
 sha256:string|null; capturado_em:string|null; linhas_origem:number; agentes_distintos:number;
 agentes:PddAgente[]; anos:number[]; tipos:string[]; classes:string[];
 unidade_monetaria:string; nota:string; identidade_bdgd:string;
};
export type PddProduto = {
 schema:string; agente:PddAgente; anos:number[]; tipos:string[]; classes:string[];
 projecoes:PddLinha[];
};
export function validarPddIndex(x:unknown):PddIndex {
 if(!x||typeof x!=="object")throw Error("Manifesto PDD ausente");
 const a=x as Partial<PddIndex>;
 if(a.schema!=="aneel-pdd-v1" || !["publicado","aguardando_ingestao"].includes(a.status??"") ||
 !Array.isArray(a.agentes) || !Array.isArray(a.anos) || typeof a.fonte!=="string" ||
 !a.fonte.startsWith("https://dadosabertos.aneel.gov.br/")) throw Error("Manifesto PDD inválido");
 if(a.status==="publicado" && (!a.sha256 || a.agentes.length===0 || !a.linhas_origem))
   throw Error("PDD indevidamente marcado como publicado");
 return a as PddIndex;
}
export function selecionarPdd(p:PddProduto,ano:number|"*",tipo:string,classe:string):PddLinha|null {
 if(p.schema!=="aneel-pdd-v1" || !Array.isArray(p.projecoes)) return null;
 return p.projecoes.find(r=>r.ano===ano&&r.tipo===tipo&&r.classe===classe)??null;
}
export function anoPdd(ano:string):number|"*" {
 if(ano==="*")return "*";
 const n=Number(ano);
 if(!Number.isSafeInteger(n)||n<2000||n>2100)throw Error("Ano inválido");
 return n;
}
export function formatarMontanteFonte(cents:number|null):string {
 if(cents===null || !Number.isSafeInteger(cents))return "N/D";
 return new Intl.NumberFormat("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100);
}
export function csvPdd(s:PddLinha,agente:string):string {
 const cab=["agente","ano","tipo_obra","classe_obra","planejado_moeda_fonte","realizado_moeda_fonte","execucao_pct","registros","unidade_monetaria"];
 const vals=[agente,s.ano,s.tipo,s.classe,s.planejado_centavos===null?"":(s.planejado_centavos/100).toFixed(2).replace(".",","),
 s.realizado_centavos===null?"":(s.realizado_centavos/100).toFixed(2).replace(".",","),
 s.ano==="*"||s.execucao_pct===null?"":s.execucao_pct,s.linhas,"não confirmada no dicionário ANEEL"];
 const quote=(s:string|number)=>{ const val=String(s); return '"' + (/^[=+@\t\r]/.test(val) ? "'" + val : val).replaceAll('"','""') + '"'; };
 return "\uFEFF"+cab.map(quote).join(";")+"\r\n"+vals.map(quote).join(";")+"\r\n";
}

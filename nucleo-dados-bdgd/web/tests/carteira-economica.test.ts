import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(__dirname, "../public/data/2025-12-31/inteligencia-patrimonial");
const json = <T>(nome:string):T=>JSON.parse(readFileSync(resolve(raiz,nome),"utf8"));
type Categoria={dist:number;ativo:string;estoque:number;unidade:string;com_preco:number;sem_preco:number;cobertura_pct:number;subtotal_nominal_centavos:number|null;escopo:string|null;mes_base:string|null};
type Empresa={dist:number;empresa:string;qtd_categorias:number;categorias:Categoria[];categorias_com_preco:string[];postes:{estoque:number;com_preco:number;sem_preco:number;cobertura_pct:number};parcelas_monetarias:{municipio:string;escopo:string;mes_base:string;quantidade:number;subtotal_nominal_centavos:number;itens_precificados:{descricao:string;quantidade:number;preco_unitario_centavos:number;subtotal_centavos:number;origem:string;url:string}[]}[];subtotal_postes_unificado_centavos:number|null;fisicos_base_expansao:Record<string,number|null>};
type Produto={empresas:Empresa[];cobertura_postes_piloto:{estoque:number;com_preco:number;sem_preco:number;pct:number};valoracao_total_empresa:string;expansao_rede:string;};
type Cobertura={dist:number;ativo:string;estoque:number;unidade:string;valorados:number;sem_preco:number;cobertura_pct:number;subtotal:number|null;base:string|null;escopo:string|null};
type Panorama={dist:number;subtotal:number|null;parcelas:{municipio:string;escopo:string;base:string;quantidade:number;subtotal:number}[]};
const d=()=>json<Produto>("carteira-economica.json");

describe("NUC-61 — economia real da infraestrutura física, não calculadora hipotética",()=>{
  it("reconcilia as 63 linhas BDGD 2025, 21 categorias em cada uma das três DIST",()=>{
    const produto=d();
    expect(produto.empresas.map(x=>x.dist)).toEqual([26,6585,6600]);
    expect(produto.empresas.map(x=>x.qtd_categorias)).toEqual([21,21,21]);
    const source=json<Cobertura[]>("cobertura.json");
    expect(source).toHaveLength(63);
    for(const e of produto.empresas)for(const x of e.categorias){
      const orig=source.find(z=>z.dist===e.dist&&z.ativo===x.ativo);
      expect(orig).toBeDefined();
      expect(x.estoque).toBe(orig!.estoque);
      expect(x.com_preco).toBe(orig!.valorados);
      expect(x.sem_preco).toBe(orig!.sem_preco);
      expect(x.unidade).toBe(orig!.unidade);
      expect(x.cobertura_pct).toBe(orig!.cobertura_pct);
      expect(x.subtotal_nominal_centavos).toBe(orig!.subtotal===null?null:Math.round(orig!.subtotal*100));
      expect(x.com_preco+x.sem_preco).toBeCloseTo(x.estoque,5);
    }
  });
  it("valoriza apenas 15.296 postes do estoque de 1.849.830 e nunca 100% do piloto",()=>{
    const x=d().cobertura_postes_piloto;
    expect(x.estoque).toBe(1849830);
    expect(x.com_preco).toBe(15296);
    expect(x.sem_preco).toBe(1834534);
    expect(x.pct).toBeCloseTo(0.8268868,6);
    expect(d().valoracao_total_empresa).toContain("N/D");
    expect(d().expansao_rede).toContain("N/D");
  });
  it("não soma valores EPB de março/agosto de 2025, nem preço de fornecimento com instalação",()=>{
    const epb=d().empresas.find(x=>x.empresa==="EPB")!;
    expect(epb.postes.com_preco).toBe(13936);
    expect(epb.subtotal_postes_unificado_centavos).toBeNull();
    expect(epb.parcelas_monetarias.map(x=>x.mes_base)).toEqual(["2025-08","2025-03"]);
    expect(epb.parcelas_monetarias.map(x=>x.subtotal_nominal_centavos)).toEqual([11500000,1875180000]);
    const emr=d().empresas.find(x=>x.empresa==="EMR")!;
    expect(emr.postes.com_preco).toBe(0);
    expect(emr.subtotal_postes_unificado_centavos).toBeNull();
  });
  it("confronta preços e quantidades por município com o panorama de origem",()=>{
    const source=json<Panorama[]>("panorama.json");
    for(const e of d().empresas){
      const orig=source.find(x=>x.dist===e.dist)!;
      expect(e.parcelas_monetarias).toHaveLength(orig.parcelas.length);
      e.parcelas_monetarias.forEach((x,i)=>{
        expect(x.municipio).toBe(orig.parcelas[i].municipio);
        expect(x.quantidade).toBe(orig.parcelas[i].quantidade);
        expect(x.mes_base).toBe(orig.parcelas[i].base);
        expect(x.subtotal_nominal_centavos).toBe(Math.round(orig.parcelas[i].subtotal*100));
      });
    }
  });
  it("toda parcela monetária informa as fichas verificáveis dos postes, centavos e URL",()=>{
    const p=d();
    for(const e of p.empresas)for(const parcela of e.parcelas_monetarias){
      const linhas=parcela.itens_precificados;
      expect(linhas.length).toBeGreaterThan(0);
      expect(linhas.reduce((v,x)=>v+x.quantidade,0)).toBe(parcela.quantidade);
      expect(linhas.reduce((v,x)=>v+x.subtotal_centavos,0)).toBe(parcela.subtotal_nominal_centavos);
      for(const item of linhas){
        expect(item.url).toMatch(/^https:\/\//);
        expect(item.preco_unitario_centavos).toBeGreaterThan(0);
        expect(item.origem).not.toBe("");
      }
    }
    expect(p.empresas.flatMap(e=>e.parcelas_monetarias.flatMap(p=>p.itens_precificados))).toHaveLength(5);
  });
  it("o CSV exportado preserva 63 linhas, números, N/D monetário e unidades",()=>{
    const raw=readFileSync(resolve(raiz,"carteira-economica.csv"),"utf8");
    const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
    expect(lines).toHaveLength(64);
    const cells=lines.slice(1).map(x=>x.split(";"));
    expect(cells.every(x=>x.length===14)).toBe(true);
    const epb=cells.find(r=>r[0]==="6600"&&r[2]==="postes")!;
    expect(epb[5]).toBe("1260233");
    expect(epb[6]).toBe("13936");
    expect(epb[9]).toBe("");
    const eac=cells.find(r=>r[0]==="26"&&r[2]==="postes")!;
    expect(eac[9]).toBe("3644981,87");
    const rede=cells.find(r=>r[0]==="6600"&&r[2]==="rede_mt")!;
    expect(rede[4]).toBe("km");
    expect(rede[9]).toBe("");
  });
});

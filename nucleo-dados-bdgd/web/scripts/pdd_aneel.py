#!/usr/bin/env python3
"""NUC-69 | PDD/ANEEL -> agregados publicados para o dashboard.

Fonte primária: https://dadosabertos.aneel.gov.br/dataset/pdd
Sem dependências externas, sem preços inferidos, não confunde PDD com BRR ou BDGD.
Uso:
  python scripts/pdd_aneel.py --ingest [--input arquivo.csv]
  python scripts/pdd_aneel.py --self-test
  python scripts/pdd_aneel.py --check
Os valores são mantidos como CENTAVOS da unidade monetária reportada; a moeda
não foi confirmada pelo dicionário do PDD, e o frontend não os rotula como BRL.
"""
from __future__ import annotations
import argparse
import csv
import hashlib
import io
import json
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path

SOURCE="https://dadosabertos.aneel.gov.br/dataset/6838f13d-7ea5-4482-a2b9-1515fa56ef42/resource/30b8fbb7-4d7a-49d1-8985-97e9bb7d65e0/download/pdd-distribuicao-aneel.csv"
DATA=Path(__file__).resolve().parents[1]/"public"/"data"/"2025-12-31"/"investimentos"/"pdd"
SOURCE_PAGE="https://dadosabertos.aneel.gov.br/dataset/pdd"
RESOURCE_ID="30b8fbb7-4d7a-49d1-8985-97e9bb7d65e0"

def download_pdd()->tuple[bytes,str]:
    """Primeiro CSV primário; alternativa: datastore público CKAN, sem floats imprecisos.
    Na alternativa, SHA256 identifica a reconstrução CSV da API, NÃO o arquivo original.
    """
    try:
        req=urllib.request.Request(SOURCE,headers={"User-Agent":"BDGD-Research-Dashboard/1.0 (public open data ingestion)"})
        with urllib.request.urlopen(req,timeout=22) as resp:
            if resp.status!=200: raise ValueError("CSV ANEEL HTTP "+str(resp.status))
            return resp.read(),"csv_original"
    except Exception as e:
        print("CSV original inacessível; tentando CKAN DataStore:",type(e).__name__,str(e)[:120],file=sys.stderr)
    from urllib.parse import urlencode
    records=[]
    offset=0
    total=None
    while True:
        url="https://dadosabertos.aneel.gov.br/api/3/action/datastore_search?"+urlencode({
            "resource_id":RESOURCE_ID,"limit":1000,"offset":offset
        })
        req=urllib.request.Request(url,headers={"User-Agent":"BDGD-Research-Dashboard/1.0"})
        with urllib.request.urlopen(req,timeout=22) as resp:
            obj=json.loads(resp.read().decode("utf-8"),parse_float=Decimal)
        if not obj.get("success"): raise ValueError("CKAN API sem success=true")
        result=obj.get("result") or {}
        batch=result.get("records") or []
        count=int(result.get("total") or 0)
        if not batch or count==0: break
        if total is None: total=count
        if count!=total or total>200_000: raise ValueError("CKAN DataStore alterou contagem durante paginação")
        records.extend(batch)
        offset+=len(batch)
        if offset>=total: break
    if not records or total!=len(records): raise ValueError("CKAN API incompleta: total diverge dos registros")
    # Preserva somente campos de origem; IDs técnicos internos CKAN são descartados.
    fields=[str(k) for k in records[0] if not k.startswith("_")]
    if not fields: raise ValueError("CKAN API sem cabeçalho")
    out=io.StringIO(newline="")
    writer=csv.DictWriter(out,fieldnames=fields,delimiter=";",lineterminator="\n")
    writer.writeheader()
    for row in records:
        if any(isinstance(v,float) for v in row.values()):
            raise ValueError("CKAN API retornou ponto flutuante; precisão monetária não garantida")
        writer.writerow({k:"" if row.get(k) is None else str(row[k]) for k in fields})
    return out.getvalue().encode("utf-8"),"ckan_datastore_reconstruido"

MISSING={"", "N/D", "NA", "N/A", "NULL", "NONE", "-"}

def num_centavos(value: str) -> int|None:
    s=str(value or "").strip().upper().replace("\u00a0","").replace(" ","")
    if s in MISSING: return None
    s=s.replace("R$","")
    if not re.fullmatch(r"-?[\d.,]+",s): raise ValueError(f"Valor não numérico: {value!r}")
    if "," in s and "." in s:
        sep="," if s.rfind(",")>s.rfind(".") else "."
        sep_thou="." if sep=="," else ","
        if not re.fullmatch(rf"-?\d{{1,3}}(?:{re.escape(sep_thou)}\d{{3}})*{re.escape(sep)}\d{{1,2}}",s):
            raise ValueError(f"Agrupamento monetário ambíguo: {value!r}")
        s=s.replace(sep_thou,"").replace(sep,".")
    elif "," in s or "." in s:
        sep="," if "," in s else "."
        if s.count(sep)!=1: raise ValueError(f"Separador monetário ambíguo: {value!r}")
        a,b=s.split(sep)
        if not (a.lstrip("-").isdigit() and b.isdigit() and 1<=len(b)<=2):
            raise ValueError(f"Formato monetário de escala ambígua: {value!r}")
        s=a+"."+b
    try:
        c=Decimal(s)*Decimal(100)
        n=int(c.quantize(Decimal(1),rounding=ROUND_HALF_UP))
    except InvalidOperation as ex: raise ValueError(f"Decimal inválido: {value!r}") from ex
    if abs(n)>9_000_000_000_000_000: raise ValueError("Valor excede a precisão segura do navegador")
    return n

def parse_csv(data:bytes)->list[dict[str,str]]:
    try: text=data.decode("utf-8-sig")
    except UnicodeError: text=data.decode("cp1252")
    first=text.splitlines()[0]
    delimiter=";" if first.count(";")>first.count(",") else ","
    reader=csv.DictReader(io.StringIO(text,newline=""),delimiter=delimiter)
    if not reader.fieldnames: raise ValueError("Cabeçalho ausente")
    def canon(s:str)->str: return re.sub(r"[^a-z0-9]","",s.lower().replace("\ufeff",""))
    wanted=["SigAgente","NumCpfCnpj","SigUF","DscRegiao","AnoReferencia",
            "DscTipoObra","DscTipoObraClasse","VlrTotalRealizado","VlrTotalPlanejado"]
    field={canon(x):x for x in reader.fieldnames}
    missing=[x for x in wanted if canon(x) not in field]
    if missing: raise ValueError("Contrato PDD mudou; campos ausentes: "+", ".join(missing))
    rows=[]
    for idx,row in enumerate(reader,start=2):
        if None in row: raise ValueError(f"Colunas excedentes na linha {idx}")
        obj={x:(row.get(field[canon(x)]) or "").strip() for x in wanted}
        if not obj["SigAgente"] or not re.fullmatch(r"\d{4}",obj["AnoReferencia"]):
            raise ValueError(f"Agente/ano inválido na linha {idx}")
        obj["NumCpfCnpj"]=re.sub(r"\D","",obj["NumCpfCnpj"])
        for k in ("VlrTotalRealizado","VlrTotalPlanejado"):
            obj[k+"_centavos"]=num_centavos(obj.pop(k))
        rows.append(obj)
    if not rows: raise ValueError("CSV PDD sem registros")
    return rows

ALL="*"
def projections(rows:list[dict])->list[dict]:
    groups={}
    years=sorted({int(r["AnoReferencia"]) for r in rows})
    tipos=sorted({r["DscTipoObra"] or "(não especificado)" for r in rows})
    classes=sorted({r["DscTipoObraClasse"] or "(não especificada)" for r in rows})
    for r in rows:
        year=int(r["AnoReferencia"])
        tipo=r["DscTipoObra"] or "(não especificado)"
        classe=r["DscTipoObraClasse"] or "(não especificada)"
        for y in (ALL,year):
            for t in (ALL,tipo):
                for c in (ALL,classe):
                    key=(y,t,c)
                    if key not in groups:
                        groups[key]={"ano":y,"tipo":t,"classe":c,"planejado_centavos":0,
                                     "realizado_centavos":0,"n_planejado":0,"n_realizado":0,"n_pares":0,"linhas":0}
                    z=groups[key];z["linhas"]+=1
                    if r["VlrTotalPlanejado_centavos"] is not None and r["VlrTotalRealizado_centavos"] is not None:
                        z["n_pares"]+=1
                    for campo,acc,count in (("VlrTotalPlanejado_centavos","planejado_centavos","n_planejado"),
                                            ("VlrTotalRealizado_centavos","realizado_centavos","n_realizado")):
                        v=r[campo]
                        if v is not None:
                            z[acc]+=v;z[count]+=1
                            if abs(z[acc])>9_000_000_000_000_000:
                                raise ValueError("Somatório PDD excede precisão segura em centavos")
    out=[]
    for g in groups.values():
        p=g["planejado_centavos"] if g["n_planejado"] else None
        v=g["realizado_centavos"] if g["n_realizado"] else None
        # Execução só é comparável quando TODAS as linhas do recorte possuem ambos
        # os montantes: somas de populações diferentes não são taxa de execução.
        complete=g["n_pares"]==g["linhas"]
        out.append({**g,"planejado_centavos":p,"realizado_centavos":v,
                    "cobertura_planejado_pct":round(100*g["n_planejado"]/g["linhas"],4),
                    "cobertura_realizado_pct":round(100*g["n_realizado"]/g["linhas"],4),
                    "cobertura_pares_pct":round(100*g["n_pares"]/g["linhas"],4),
                    "execucao_pct":round(v/p*100,4) if complete and g["ano"]!=ALL and p is not None and v is not None and p>0 else None})
    yearly=[r for r in out if r["ano"]!=ALL and r["tipo"]==ALL and r["classe"]==ALL]
    escala=max([abs(v) for r in yearly for v in (r["planejado_centavos"],r["realizado_centavos"]) if v is not None] or [1])
    for r in yearly:
        r["barra_planejado_pct"]=round(100*max(0,r["planejado_centavos"] or 0)/escala,2)
        r["barra_realizado_pct"]=round(100*max(0,r["realizado_centavos"] or 0)/escala,2)
    return sorted(out,key=lambda r:(str(r["ano"]),r["tipo"],r["classe"]))

def export(rows:list[dict],sha:str,now:str,capture_mode:str="csv_original")->dict[str,str]:
    agents=defaultdict(list)
    for row in rows:
        k=(row["SigAgente"],row["NumCpfCnpj"],row["SigUF"],row["DscRegiao"])
        agents[k].append(row)
    exports={}
    agents_list=[]
    for key,parts in sorted(agents.items()):
        sig,cnpj,uf,regiao=key
        tag=hashlib.sha256(("|".join(key)).encode()).hexdigest()[:16]
        file=f"agentes/{tag}.json"
        proj=projections(parts)
        years=sorted({int(r["AnoReferencia"]) for r in parts})
        agents_list.append({"id":tag,"sigla":sig,"cnpj":cnpj,"uf":uf,"regiao":regiao,
                            "arquivo":file,"anos":years,"linhas":len(parts)})
        content={"schema":"aneel-pdd-v1","agente":{"id":tag,"sigla":sig,"cnpj":cnpj,"uf":uf,"regiao":regiao},
                 "anos":years,"tipos":sorted({r["DscTipoObra"] or "(não especificado)" for r in parts}),
                 "classes":sorted({r["DscTipoObraClasse"] or "(não especificada)" for r in parts}),
                 "projecoes":proj}
        exports[file]=json.dumps(content,ensure_ascii=False,separators=(",",":"))+"\n"
        grand=next(p for p in proj if p["ano"]==ALL and p["tipo"]==ALL and p["classe"]==ALL)
        # Somatório por CNPJ e agente, nunca atribui DIST sem de/para auditado
        if grand["linhas"]!=len(parts): raise ValueError(f"Reconciliação falhou: {sig}")
    ambiguous=Counter((r["SigAgente"],r["NumCpfCnpj"],r["SigUF"],r["DscRegiao"],r["AnoReferencia"],
                       r["DscTipoObra"],r["DscTipoObraClasse"],r["VlrTotalPlanejado_centavos"],r["VlrTotalRealizado_centavos"])
                      for r in rows)
    duplicate_count=sum(n-1 for n in ambiguous.values() if n>1)
    # Registros idênticos são um risco monetário grave. Não publicar até verificar no arquivo original.
    if duplicate_count: raise ValueError(f"{duplicate_count} linhas PDD idênticas; somatório não homologado")
    index={
        "schema":"aneel-pdd-v1","status":"publicado","fonte":SOURCE_PAGE,"csv":SOURCE,
        "sha256":sha,"capturado_em":now,"captura_modo":capture_mode,"linhas_origem":len(rows),
        "agentes_distintos":len(agents_list),"agentes":agents_list,
        "anos":sorted({int(r["AnoReferencia"]) for r in rows}),
        "tipos":sorted({r["DscTipoObra"] or "(não especificado)" for r in rows}),
        "classes":sorted({r["DscTipoObraClasse"] or "(não especificada)" for r in rows}),
        "unidade_monetaria":"não confirmada no dicionário do dataset; valores centesimais originais sem conversão",
        "conversao_brr":"proibida","identidade_bdgd":"sem de/para CNPJ-DIST aprovado; análise contextual independente",
        "granularidade":"agente/CNPJ/UF/região/ano/tipo/classe; sem identificador de obra ou ativo BDGD",
        "nota":"Série nominal conforme arquivo ANEEL; não é custo unitário, BRR, CAPEX da BDGD nem índice de eficiência. O dicionário não comprova a unidade monetária; não rotular os valores como R$ sem confirmação."
    }
    # Total nacional reportado é uma agregação de agentes, sem atribuição automática à BDGD.
    national=projections(rows)
    exports["brasil.json"]=json.dumps({
        "schema":"aneel-pdd-v1","agente":{"id":"brasil","sigla":"Brasil (agentes reportados)",
        "cnpj":"","uf":"","regiao":""},
        "anos":index["anos"],"tipos":index["tipos"],"classes":index["classes"],"projecoes":national
    },ensure_ascii=False,separators=(",",":"))+"\n"
    # Comparador financeiro nacional, já ordenado offline e sem cálculo de ranking no navegador.
    rankings={}
    for ano in index["anos"]:
        ranking=[]
        for agente in agents_list:
            serie=json.loads(exports[agente["arquivo"]])["projecoes"]
            p=next((x for x in serie if x["ano"]==ano and x["tipo"]==ALL and x["classe"]==ALL),None)
            # Ranking nacional exige valor planejado integral do agente no ano.
            if not p or p["planejado_centavos"] is None or p["n_planejado"]!=p["linhas"]: continue
            ranking.append({"id":agente["id"],"sigla":agente["sigla"],"uf":agente["uf"],
                "cnpj":agente["cnpj"],"ano":ano,
                "planejado_centavos":p["planejado_centavos"],
                "realizado_centavos":p["realizado_centavos"],
                "execucao_pct":p["execucao_pct"]})
        ranking.sort(key=lambda x:(-x["planejado_centavos"],x["sigla"],x["id"]))
        for pos,item in enumerate(ranking,start=1): item["posicao"]=pos
        rankings[str(ano)]=ranking
    exports["ranking.json"]=json.dumps({
        "schema":"aneel-pdd-v1","dimensoes":"agente/UF/ano; todos os tipos e classes",
        "status":"dados declarados PDD; não representa ranking de custo unitário ou eficiência",
        "anos":index["anos"],"por_ano":rankings
    },ensure_ascii=False,separators=(",",":"))+"\n"
    exports["index.json"]=json.dumps(index,ensure_ascii=False,indent=2)+"\n"
    return exports

def self_test():
    assert num_centavos("0")==0
    assert num_centavos("1.234,56")==123456
    assert num_centavos("1,234.56")==123456
    assert num_centavos("2,5")==250
    assert num_centavos("") is None
    for invalid in ("1.234","x","1,2,3"):
        try: num_centavos(invalid);raise AssertionError(invalid)
        except ValueError: pass
    sample=("SigAgente;NumCpfCnpj;SigUF;DscRegiao;AnoReferencia;DscTipoObra;DscTipoObraClasse;VlrTotalRealizado;VlrTotalPlanejado\n"
            "EMPRESA TESTE;00000000000001;PB;Nordeste;2025;Expansão;MT;1.000,00;2.000,00\n"
            "EMPRESA TESTE;00000000000001;PB;Nordeste;2026;Renovação;BT;;1.234,00\n").encode()
    rows=parse_csv(sample);assert len(rows)==2
    blob=export(rows,hashlib.sha256(sample).hexdigest(),"2026-12-03T00:00:00Z")
    idx=json.loads(blob["index.json"])
    assert idx["agentes_distintos"]==1
    file=idx["agentes"][0]["arquivo"]
    g=json.loads(blob[file])["projecoes"]
    grand=next(x for x in g if x["ano"]==ALL and x["tipo"]==ALL and x["classe"]==ALL)
    assert grand["planejado_centavos"]==323400 and grand["realizado_centavos"]==100000
    assert grand["n_realizado"]==1 and grand["n_planejado"]==2
    assert grand["n_pares"]==1 and grand["cobertura_pares_pct"]==50
    assert grand["execucao_pct"] is None
    ano2025=next(x for x in g if x["ano"]==2025 and x["tipo"]==ALL and x["classe"]==ALL)
    assert ano2025["execucao_pct"]==50 and ano2025["cobertura_pares_pct"]==100
    ano2026=next(x for x in g if x["ano"]==2026 and x["tipo"]==ALL and x["classe"]==ALL)
    assert ano2026["execucao_pct"] is None and ano2026["cobertura_pares_pct"]==0
    print("PDD self-test OK: centavos, ausência vs zero, pares comparáveis e somatório")

def main():
    ap=argparse.ArgumentParser()
    a=ap.add_mutually_exclusive_group(required=True)
    a.add_argument("--ingest",action="store_true")
    a.add_argument("--self-test",action="store_true")
    a.add_argument("--check",action="store_true")
    ap.add_argument("--input",type=Path,help="CSV ANEEL local; omitido para download da fonte original")
    args=ap.parse_args()
    if args.self_test: self_test();return
    if args.check:
        p=DATA/"index.json"
        if not p.exists(): raise ValueError("Manifesto PDD ausente")
        x=json.loads(p.read_text(encoding="utf-8"))
        if x.get("status")!="publicado":
            print("PDD ainda não publicado. Interface usará N/D de maneira explícita.")
            return
        if not x.get("sha256") or not x.get("agentes"): raise ValueError("Manifesto PDD publicado sem evidência")
        if not (DATA/"brasil.json").exists(): raise ValueError("Produto Brasil não encontrado")
        if not (DATA/"ranking.json").exists(): raise ValueError("Ranking anual não encontrado")
        for a in x["agentes"]:
            path=DATA/a["arquivo"]
            if not path.exists(): raise ValueError("Produto por agente não encontrado: "+str(path))
            d=json.loads(path.read_text(encoding="utf-8"))
            if d["agente"]["id"]!=a["id"]: raise ValueError("Agente não reconciliado")
        print("PDD publicado: contratos e produtos por agente OK",len(x["agentes"]))
        return
    if args.input: blob=args.input.read_bytes(); capture_mode="arquivo_local_fornecido"
    else: blob,capture_mode=download_pdd()
    if len(blob)>30_000_000: raise ValueError("Arquivo PDD excede limite de segurança")
    sha=hashlib.sha256(blob).hexdigest()
    rows=parse_csv(blob)
    print("PDD linhas:",len(rows),"SHA256:",sha)
    now=datetime.now(timezone.utc).isoformat().replace("+00:00","Z")
    exports=export(rows,sha,now,capture_mode)
    for path,body in exports.items():
        dest=DATA/path;dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text(body,encoding="utf-8")
    print("PDD materializado:",len(exports)-1,"agentes; registros reais, sem imputação monetária.")
if __name__=="__main__":
    try: main()
    except Exception as exc:
        print("PDD ETL bloqueado:",exc,file=sys.stderr);sys.exit(1)

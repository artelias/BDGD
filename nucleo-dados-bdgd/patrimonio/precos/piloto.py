"""Materializa valores nominais com escopo, competência e fonte preservados."""
import argparse
import csv
import io
import gzip
import json
from decimal import Decimal
from pathlib import Path
from .hipoteses import hipoteses_piloto

import duckdb

from patrimonio.parquet import hashfile
from .estoque import PILOTO, RAIZ
from .fontes import HERE, gravar, serializar
from .postes import referencias_postes
from .cinep import referencias_cinep

DADOS = HERE / "dados"
WEB = RAIZ / "web/public/data/2025-12-31/inteligencia-patrimonial"
ALTURA = {9: "9", 10: "10", 11: "12", 12: "13"}
ESFORCO = {300: "7", 600: "11"}
EMPRESAS = {26: "EAC", 6585: "EMR", 6600: "EPB"}


def linhas(db, sql):
    consulta = db.execute(sql)
    nomes = [c[0] for c in consulta.description]
    return [dict(zip(nomes, r)) for r in consulta.fetchall()]


def publicar(nome, rows):
    def moeda(obj):
        if isinstance(obj, Decimal):
            return float(obj)
        raise TypeError(type(obj))
    gravar(WEB / (nome + ".json"), json.dumps(rows, ensure_ascii=False, allow_nan=False,
           separators=(",", ":"), default=moeda).encode())


def executar(memoria=768):
    if memoria < 1:
        raise ValueError("Memória deve ser positiva")
    db = duckdb.connect(config={"memory_limit": f"{memoria}MB", "threads": 1})
    def salvar(nome, sql):
        db.sql(sql).write_parquet(str(DADOS / (nome + ".parquet")), compression="zstd")

    arquivos = []
    registros = {}
    for dist in PILOTO:
        arq = DADOS / "estoque2025" / f"postes-{dist}.parquet"
        meta = json.loads(arq.with_suffix(".json").read_bytes())
        if hashfile(arq) != meta["produto_sha256"] or meta["dist"] != dist or meta["ano"] != 2025:
            raise ValueError(f"Estoque inválido em {dist}")
        arquivos.append(str(arq))
        registros[int(dist)] = meta["registros"]
    db.read_parquet(arquivos).create_view("estoque")
    db.execute("""create table regras(mun varchar, estr varchar, alt varchar, esf varchar, id varchar,
               escopo varchar, base varchar, preco decimal(16,2), primary key(mun,estr,alt,esf))""")
    for ref in [*referencias_postes(), *(r for r in referencias_cinep() if r["categoria"] == "postes")]:
        s = json.loads(ref["especificacoes"])
        db.execute("insert into regras values(?,?,?,?,?,?,?,?)", [s["municipio"], s["secao"],
            ALTURA[s["altura_m"]], ESFORCO[s["esforco_dan"]], ref["id"], ref["escopo"], ref["data_base"], ref["preco_original"]])
    db.read_parquet(str(DADOS / "catalogo_precos_referenciais.parquet")).create_view("catalogo")
    if db.sql("select count(*) from regras r left join catalogo c on r.id=c.id where c.preco_original is distinct from r.preco or c.data_base is distinct from r.base").fetchall()[0][0]:
        raise ValueError("Regra sem correspondência no catálogo")
    salvar("mapeamento_bdgd_precos", """select *, 'CO' mat, 'PD' pos, 'AT1' sitcont, '255' tuc,
           'POS' tip_pn, 'C' classe from regras order by mun,alt,esf""")
    db.sql("""select e.*, r.id referencia, coalesce(r.escopo,'Sem referência') escopo,
           r.base data_base_monetaria, r.preco preco_nominal, e.quantidade*r.preco valor_nominal,
           case when r.id is null then 'D' else 'C' end classe
           from estoque e left join regras r on e.mun=r.mun and e.estr=r.estr and e.alt=r.alt and e.esf=r.esf
           and e.mat='CO' and e.pos='PD' and e.sitcont='AT1' and e.tuc='255'""").create_view("avaliado")
    if dict(db.sql("select dist,sum(quantidade) from avaliado group by dist").fetchall()) != registros:
        raise ValueError("Reconciliação do estoque falhou")
    salvar("ativos_valorados", "select * from avaliado order by all")
    auditar_correspondencia(db)
    medidas = "classe,escopo,data_base_monetaria,sum(quantidade)::bigint quantidade,sum(valor_nominal) valor_nominal"
    for produto, dimensoes in [("distribuidora","dist"),("municipio","dist,mun"),("conjunto","dist,conj"),
                                ("area","dist,are_loc"),("piloto","'Piloto de três distribuidoras' universo")]:
        salvar("patrimonio_"+produto, f"select {dimensoes},ano,{medidas} from avaliado group by all order by all")
    fisico = RAIZ / "output-publicavel/2025-12-31/ativos_totais.csv"
    db.read_csv(str(fisico),all_varchar=True).create_view("inventario")
    # Quantidades são aditivas. Um subtotal único exige escopo e mês compatíveis.
    db.sql("""select dist,mun,escopo,data_base_monetaria base,sum(quantidade)::bigint quantidade,
              sum(valor_nominal) subtotal from avaliado where classe='C' group by all""").create_view("parcelas")
    parcelas = linhas(db,"select dist as distribuidora, mun as municipio, escopo,base,quantidade,subtotal from parcelas order by dist,mun")
    db.sql("""select dist,sum(quantidade) filter(where classe='C') qtd_c,
           case when count(distinct (escopo,data_base_monetaria)) filter(where classe='C')=1 then sum(valor_nominal) end subtotal,
           case when count(distinct data_base_monetaria) = 1 then max(data_base_monetaria) end base,
           case when count(distinct escopo) filter(where classe='C')=1 then max(escopo) filter(where classe='C') end escopo
           from avaliado group by dist""").create_view("por_empresa")
    db.sql("""select i.dist::int dist, ativo, medida, unidade, status, motivo, try_cast(valor as double) estoque,
           case when status='aprovado' then case when ativo='postes' then coalesce(qtd_c,0) else 0 end end valorados,
           case when ativo='postes' then subtotal end subtotal, case when ativo='postes' then base end base,
           case when ativo='postes' then p.escopo end escopo
           from inventario i join por_empresa p on p.dist=i.dist::int
           where medida <> 'potencia_kva' and ativo not in ('consumidores','conjuntos','alimentadores','circuitos_at')""").create_view("cob_base")
    db.sql("""select *, 100.0*valorados/nullif(estoque,0) cobertura_pct,
           case when status='aprovado' then estoque-valorados end sem_preco from cob_base""").create_view("cob")
    salvar("cobertura_valoracao","select * from cob order by dist,ativo")
    panorama = linhas(db,"select * from cob where ativo='postes' order by dist")
    for row in panorama:
        row["parcelas"] = [p for p in parcelas if p["distribuidora"] == row["dist"]]
    publicar("panorama",panorama)
    publicar_cotacoes(db)
    publicar("cobertura",linhas(db,"select * from cob order by ativo,dist"))
    publicar("territorio",linhas(db,"""select dist,mun,conj,are_loc,escopo,data_base_monetaria, sum(quantidade)::int quantidade,
          sum(valor_nominal) valor from avaliado where classe='C' group by all order by all"""))
    hist = RAIZ / "output-historico/2022-2025/serie_ativos_original.csv"
    db.read_csv(str(hist),all_varchar=True).create_view("historico")
    historico = """select h.dist::int dist,h.ano::int ano,h.status,h.comparabilidade,h.motivo_comparabilidade,
        try_cast(h.valor as bigint) postes,p.subtotal valor_nominal,p.base,p.escopo from historico h
        left join por_empresa p on h.dist::int=p.dist and h.ano='2025'
        where h.dist in ('26','6585','6600') and h.ativo='postes' and h.medida='quantidade' order by dist,ano"""
    salvar("patrimonio_historico",historico)
    publicar("historico",linhas(db,historico))
    db.execute("create table continuidade(dist int primary key, dec double, fec double, nuc int, estado varchar, regra varchar)")
    for dist in registros:
        arq = RAIZ / f"web/public/data/confiabilidade/distribuidoras/{dist}.json"
        q = json.loads(arq.read_bytes())["anual"]["2025"]
        db.execute("insert into continuidade values(?,?,?,?,?,?)",[dist,q["dec"] if q["completo_dec"] else None,
                   q["fec"] if q["completo_fec"] else None,q["nuc"],q["estado"],q["regra"]])
    qualidade = """select c.*,2025 ano,p.subtotal,p.base,p.escopo from continuidade c join por_empresa p using(dist) order by dist"""
    salvar("patrimonio_dec_fec",qualidade)
    publicar("qualidade",linhas(db,qualidade))
    publicar("hipoteses", hipoteses_piloto())
    exportar_csv("precos-distribuicao",linhas(db,"""select fonte,regiao,categoria,descricao,escopo,
        data_base as mes_base,unidade,preco_original as preco_unitario_brl,origem,url,limitacoes
        from catalogo where segmento in ('compras públicas municipais','orçamento público local',
        'proposta comercial em licitação pública') order by fonte,categoria,descricao,escopo"""))
    exportar_csv("postes-valorados",linhas(db,"""select p.dist as distribuidora,p.mun as municipio_ibge,
        c.descricao,c.escopo,c.data_base as mes_base,p.classe,c.preco_original as preco_unitario_brl,
        sum(p.quantidade)::bigint quantidade,sum(p.valor_nominal) as subtotal_brl,c.fonte,c.url
        from avaliado p join catalogo c on p.referencia=c.id group by all order by distribuidora,municipio_ibge,descricao"""))
    publicar_catalogo(db)
    db.close()


def publicar_cotacoes(db):
    # A lista mede o estoque endereçável por uma cotação local de uma especificação.
    rotulos = json.loads((WEB.parent / "conceitos/estruturas.json").read_bytes())["rotulos"]
    registros = linhas(db,"""select dist as empresa, mun as municipio, estr as secao, alt as altura,
        esf as esforco, sum(quantidade)::bigint as postes
        from avaliado where classe='D' and mat='CO' and pos='PD' and sitcont='AT1' and tuc='255'
        and estr in ('DT','CI') group by all order by empresa,postes desc,municipio,secao,altura,esforco""")
    saida = []
    por_empresa = {}
    for r in registros:
        municipio = rotulos["municipio"].get(r["municipio"])
        altura = rotulos["altura"].get(r["altura"], "")
        esforco = rotulos["esforco"].get(r["esforco"], "")
        if not municipio or not altura.endswith(" m") or not esforco.endswith(" daN"):
            continue
        dist = r["empresa"]
        ordem = por_empresa.get(dist, 0) + 1
        por_empresa[dist] = ordem
        saida.append({"dist":dist,"empresa":EMPRESAS[dist],"prioridade":ordem,"municipio_ibge":r["municipio"],
                      "municipio":municipio,"secao":rotulos["estrutura"][r["secao"]],"altura":altura,
                      "esforco":esforco,"postes":r["postes"]})
    publicar("proximas-cotacoes",[r for r in saida if r["prioridade"] <= 10])
    exportar_csv("proximas-cotacoes",saida)


def exportar_csv(nome, rows):
    out = io.StringIO(newline="")
    writer = csv.DictWriter(out, fieldnames=list(rows[0]), delimiter=";")
    writer.writeheader()
    for row in rows:
        writer.writerow({k:format(v.quantize(Decimal("0.01")), "f").replace(".",",") if isinstance(v,Decimal) else v
                         for k,v in row.items()})
    gravar(WEB / (nome + ".csv"), out.getvalue().encode("utf-8-sig"))


def auditar_correspondencia(db):
    # Uma razão primária por grupo mantém as contagens mutuamente exclusivas.
    criterio = """case when a.classe='C' then 'Referência local com especificação compatível'
        when a.mun is null or a.mun not in (select mun from regras) then 'Município sem referência local'
        when a.pos is distinct from 'PD' then 'Propriedade diferente de PD ou ausente'
        when a.sitcont is distinct from 'AT1' then 'Situação contábil diferente de AT1 ou ausente'
        when a.tuc is distinct from '255' then 'TUC diferente de 255 ou ausente'
        when a.mat is distinct from 'CO' then 'Material diferente de concreto ou ausente'
        else 'Sem combinação equivalente de seção, altura e esforço no município' end"""
    sql = f"""select a.dist dist, a.classe, {criterio} motivo, sum(a.quantidade)::bigint quantidade
              from avaliado a group by all order by a.dist,a.classe,quantidade desc"""
    publicar("motivos",linhas(db,sql))
    sql = """select a.dist dist,c.descricao,c.url,c.origem,a.data_base_monetaria base,a.escopo,
        a.preco_nominal preco, cast(json_extract_string(c.especificacoes,'$.material_unitario') as decimal(16,2)) material,
        cast(json_extract_string(c.especificacoes,'$.assentamento_unitario') as decimal(16,2)) assentamento,
        sum(a.quantidade)::int quantidade,sum(a.valor_nominal) subtotal
        from avaliado a join catalogo c on a.referencia=c.id where a.classe='C' group by all order by dist,descricao"""
    publicar("atribuicoes",linhas(db,sql))


def publicar_catalogo(db):
    # Uma ficha de metadados por fonte/categoria/região, linhas compactadas por dicionário de colunas.
    grupos = linhas(db,"""select fonte,categoria,regiao,count(*) quantidade from catalogo
                       group by fonte,categoria,regiao order by case when fonte='BPR LT' or fonte='BPR SE' then 1 else 0 end,1,2,3""")
    shards = {}
    for i,g in enumerate(grupos):
        consulta = db.execute("""select descricao,tensao,tuc,data_base,unidade,preco_original,formula,origem,url,
            metodo_atualizacao,confiabilidade_fonte,escopo,especificacoes,preco_atualizado,limitacoes from catalogo
            where fonte=? and categoria=? and regiao is not distinct from ? order by descricao,id""",
            [g["fonte"],g["categoria"],g["regiao"]])
        rows = consulta.fetchall()
        colunas = []
        for campo in zip(*rows):
            vals = list(dict.fromkeys(campo))
            lookup = {v:j for j,v in enumerate(vals)}
            colunas.append({"v":vals, "i":[lookup[v] for v in campo] if len(vals)>1 else []})
        shards[str(i)] = colunas
        g["arquivo"] = i
    payload = json.dumps(shards, ensure_ascii=False, separators=(",",":"), default=float).encode()
    gravar(RAIZ / "web/data-patrimonio/catalogo_web.json.gz", gzip.compress(payload,mtime=0))
    publicar("catalogo",grupos)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--memory-mb",type=int,default=768)
    executar(p.parse_args().memory_mb)

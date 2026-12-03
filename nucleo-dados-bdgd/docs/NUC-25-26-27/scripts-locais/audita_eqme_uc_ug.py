"""NUC-38 - auditoria do vinculo territorial dos medidores (EQME -> UC/UG). Somente leitura.

Por DIST:
  staging Parquet (junções sobre chaves distintas, 1 GB / 2 threads):
    - medidores (linhas EQME), COD_ID distintos e COD_ID repetidos (duplicacao de medidor na fonte);
    - UC_UG vazio; UC_UG que casa com UC (UCBT/UCMT/UCAT), so com UG, com as duas ou com nenhuma;
    - cardinalidade do alvo: codigos UC/UG apontados com mais de um registro e, entre eles, com SUB/CTMT/CONJ/MUN/ARE_LOC divergentes;
    - UCs/UGs com mais de um medidor (permitido: nao duplica o medidor).
  saida do gerador (vias_medidores.csv): medidores por via de vinculo - UC_UG, PAC_UNICO, PAC_CONCORDANTE (territorio inequivoco,
    UC nao unica), PAC_AMBIGUO (atributo divergente fica AMBIGUO) e SEM_VINCULO; a soma das vias tem de ser o total de EQME;
  cubo publicado (territorial/medidores/<dist>.json): resultado por dimensao (vinculado, SEM_VINCULO, AMBIGUO, SEM_CODIGO, NA)
  e a checagem de nao duplicacao (soma do cubo = linhas EQME; sai com codigo 1 se divergir).

Uso: python audita_eqme_uc_ug.py <staging_parquet> <web_public_data_2025-12-31> <vias_medidores.csv> <saida.csv>
"""
import csv, json, pathlib, sys
import duckdb

ST, WEB, VIAS, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3]), pathlib.Path(sys.argv[4])
UC, UG = ("UCBT", "UCMT", "UCAT"), ("UGBT", "UGMT", "UGAT")
ATTRS = ("SUB", "CTMT", "CONJ", "MUN", "ARE_LOC")
TEC = {"SEM_CODIGO", "NA", "SEM_VINCULO", "AMBIGUO"}
vias = {}
if VIAS.exists():
    with open(VIAS, encoding="utf-8") as fh:
        vias = {int(r["dist"]): r for r in csv.DictReader(fh)}


def cols(con, p):
    return {r[0] for r in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{p}')").fetchall()}


linhas, falhas = [], 0
for pasta in sorted(ST.glob("DIST=*"), key=lambda p: int(p.name.split("=")[1])):
    d = int(pasta.name.split("=")[1])
    base = pasta / "DATA_BASE=2025-12-31"
    pq = lambda e: (base / f"entidade={e}" / "part-0.parquet")
    if not pq("EQME").exists():
        continue
    con = duckdb.connect()
    con.execute(f"SET threads=2; SET memory_limit='1GB'; SET preserve_insertion_order=false; SET temp_directory='{(ST.parent / 'tmp_duckdb').as_posix()}'")
    me = pq("EQME").as_posix()
    r = {"dist": d}
    r["medidores"], r["cod_id_distintos"] = con.execute(f"SELECT count(*), count(DISTINCT COD_ID) FROM read_parquet('{me}')").fetchone()
    r["cod_id_repetidos"] = r["medidores"] - r["cod_id_distintos"]
    if "UC_UG" in cols(con, me):
        con.execute(f"CREATE TEMP TABLE m AS SELECT trim(CAST(UC_UG AS VARCHAR)) k, count(*) n FROM read_parquet('{me}') GROUP BY 1")
        def chaves(ents):
            ps = [f"SELECT trim(CAST(COD_ID AS VARCHAR)) k, " + ", ".join(f"CAST({a} AS VARCHAR) {a.lower()}" if a in cols(con, pq(e).as_posix()) else f"NULL::VARCHAR {a.lower()}" for a in ATTRS)
                  + f" FROM read_parquet('{pq(e).as_posix()}')" for e in ents if pq(e).exists()]
            return " UNION ALL ".join(ps) if ps else "SELECT NULL::VARCHAR k, " + ", ".join(f"NULL::VARCHAR {a.lower()}" for a in ATTRS) + " WHERE false"
        con.execute(f"CREATE TEMP TABLE t AS SELECT u.*, 'UC' fonte FROM ({chaves(UC)}) u SEMI JOIN m ON m.k = u.k UNION ALL SELECT u.*, 'UG' FROM ({chaves(UG)}) u SEMI JOIN m ON m.k = u.k")
        con.execute("CREATE TEMP TABLE kk AS SELECT k, bool_or(fonte = 'UC') uc, bool_or(fonte = 'UG') ug, count(*) regs, (" +
                    " OR ".join(f"count(DISTINCT {a.lower()}) > 1" for a in ATTRS) + ") diverge FROM t GROUP BY k")
        q = con.execute("""SELECT sum(n) FILTER (WHERE m.k IS NULL OR m.k = ''), sum(n) FILTER (WHERE kk.uc AND NOT kk.ug), sum(n) FILTER (WHERE kk.ug AND NOT kk.uc),
              sum(n) FILTER (WHERE kk.uc AND kk.ug), sum(n) FILTER (WHERE kk.k IS NULL AND m.k <> ''),
              count(*) FILTER (WHERE kk.regs > 1), count(*) FILTER (WHERE kk.diverge), count(*) FILTER (WHERE m.n > 1)
            FROM m LEFT JOIN kk ON kk.k = m.k""").fetchone()
        r.update(dict(zip(["uc_ug_vazio", "uc_ug_casa_so_uc", "uc_ug_casa_so_ug", "uc_ug_casa_uc_e_ug", "uc_ug_sem_cadastro",
                           "alvos_com_mais_de_um_registro", "alvos_com_atributo_divergente", "ucs_com_mais_de_um_medidor"], [int(x or 0) for x in q])))
    con.close()
    v = vias.get(d, {})
    VIAS_C = ("uc_ug", "pac_unico", "pac_concordante", "pac_ambiguo", "sem_vinculo")
    r.update({f"via_{k}": int(v.get(k, 0) or 0) for k in VIAS_C})
    soma_vias = sum(r[f"via_{k}"] for k in VIAS_C)
    cubo = WEB / "territorial" / "medidores" / f"{d}.json"
    if cubo.exists():
        o = json.loads(cubo.read_text(encoding="utf-8"))
        c = o["cubos"]["territorial"]
        iq = len(c["dims"]) + o["medidas"].index("quantidade")
        r["soma_cubo"] = sum(x[iq] or 0 for x in c["rows"])
        for dim in ("sub", "ctmt", "conj", "municipio", "area"):
            i = c["dims"].index(dim)
            cont = {}
            for x in c["rows"]:
                val = o["valores"][dim][x[i]]
                k = val.split(":", 1)[1] if ":" in val else val
                k = k if k in TEC else "VINCULADO"
                cont[k] = cont.get(k, 0) + (x[iq] or 0)
            for k in ("VINCULADO", "SEM_VINCULO", "AMBIGUO", "SEM_CODIGO", "NA"):
                r[f"{dim}_{k.lower()}"] = cont.get(k, 0)
        if r["soma_cubo"] != r["medidores"] or (v and soma_vias != r["medidores"]):
            falhas += 1
            print(f"DIST {d}: cubo {r['soma_cubo']} / vias {soma_vias} x EQME {r['medidores']}")
    linhas.append(r)
    print(d, r["medidores"], r.get("via_pac_unico"), r.get("via_pac_concordante"), r.get("via_pac_ambiguo"), r.get("via_sem_vinculo"), r.get("alvos_com_atributo_divergente"), flush=True)

campos = list(dict.fromkeys(k for r in linhas for k in r))
with open(OUT, "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=campos); w.writeheader(); w.writerows(linhas)
print(f"{len(linhas)} DISTs -> {OUT}; divergencias de contagem: {falhas}")
sys.exit(1 if falhas else 0)

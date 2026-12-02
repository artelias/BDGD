"""NUC-25/26 - consulta de referencia INDEPENDENTE para recortes universais compostos.  EXECUTAR SOMENTE NA MAQUINA LOCAL.

Para recortes sorteados de forma deterministica (SUB x CTMT x CONJ x MUN x ARE_LOC x caracteristica do ativo), compara:
  (a) o valor que o portal calcula: soma direta das linhas do cubo territorial PUBLICADO
      (web/public/data/2025-12-31/territorial/<conceito>/<dist>.json), sem o motor do portal;
  (b) uma consulta SQL escrita aqui, direto no staging Parquet, SEM 77_conceitos.fontes() nem tabelas lk_* do ETL:
      equipamento -> instalacao por COD_ID; atributo de instalacao repetida so vale quando unico entre as linhas do codigo.

Ativos cobertos (regras do catalogo, campo "tecnico" de cada ativo):
  trafo_dist  EQTRMT TUC 565 -> UNTRMT (UNI_TR_MT) ; EQTRAT TUC 565 -> UNTRAT (UNI_TR_AT)   quantidade e kVA nao (so quantidade)
  chaves      EQSE TUC 160 -> UNSEMT/UNSEBT/UNSEAT (UN_SE)
  rede_mt     SSDMT, soma de COMP / 1000 (campos proprios)
  iluminacao  PIP com SIT_ATIV = 'AT' (campos proprios)
Saida: <saida>/reconciliacao_recortes_parquet.csv ; codigo 1 se houver divergencia.
Uso:  python reconcilia_recortes_parquet.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25 [--dists 26,6600] [--por-dist 6]
"""
import argparse, csv, json, os, pathlib, random, sys
from decimal import Decimal

REPO = pathlib.Path(__file__).resolve().parents[3]
WEB = REPO / "web" / "public" / "data" / "2025-12-31"
R = pathlib.Path(os.environ.get("BDGD_ROOT", "D:/NUCLEO_BDGD_2025"))
PQ = R / "staging_parquet"
import duckdb  # noqa: E402

TEC = {"SEM_CODIGO", "NA", "SEM_VINCULO", "AMBIGUO"}
GEO = ["sub", "ctmt", "conj", "municipio", "area"]
CASOS = {
    "trafo_dist": ("transformadores", {"tipo": ["565"]}, "quantidade", "fases"),
    "chaves": ("seccionamento", {"tipo": ["160"]}, "quantidade", "fases"),
    "rede_mt": ("redes", {"nivel": ["MT"]}, "extensao_km", "fases"),
    "iluminacao": ("iluminacao", {"situacao": ["AT"]}, "quantidade", "lampada"),
}


def pq(d, e):
    p = PQ / f"DIST={d}" / "DATA_BASE=2025-12-31" / f"entidade={e}" / "part-0.parquet"
    return p.as_posix() if p.exists() else None


def cols(con, p):
    return {r[0] for r in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{p}')").fetchall()}


T = lambda x: f"trim(CAST({x} AS VARCHAR))"


def unico(sql, attrs):
    """instalacao por COD_ID: cada atributo so vale se for unico entre as linhas do mesmo codigo (regra documentada no ETL),
    escrita aqui de forma independente"""
    agg = ", ".join(f"CASE WHEN count(DISTINCT coalesce({x}, '')) = 1 THEN any_value({x}) END AS {x}" for x in attrs)
    return f"(SELECT k, {agg} FROM ({sql}) GROUP BY k)"


def portal(t, filtro, medida):
    """soma direta das linhas publicadas (arquivo sem a coluna DIST)"""
    c = t["cubos"]["territorial"]; dims = c["dims"]; pm = len(dims) + t["medidas"].index(medida)
    v = 0.0
    for r in c["rows"]:
        if all(t["valores"][d][r[dims.index(d)]] in codes for d, codes in filtro.items()):
            x = r[pm]
            if x is not None and x != -1: v += x
    return v


def sql_ref(con, d, aid, rec):
    """valor por SQL proprio no Parquet para o recorte rec = {sub, ctmt, conj, municipio, area, carac: (dim, cod)}"""
    def cond(campos):
        out = []
        for dim, col in campos.items():
            if dim in rec:
                cod = rec[dim].split(":", 1)[1] if dim in ("sub", "ctmt", "conj") else rec[dim]
                out.append(f"{T(col)} = '{cod}'")
        return out
    carac = rec.get("carac")
    if aid == "trafo_dist":
        total = Decimal(0)
        for eq, un, fk in (("EQTRMT", "UNTRMT", "UNI_TR_MT"), ("EQTRAT", "UNTRAT", "UNI_TR_AT")):
            pe, pu = pq(d, eq), pq(d, un)
            if not pe: continue
            ce = cols(con, pe)
            if "TUC" not in ce or fk not in ce:
                if any(k in rec for k in GEO): continue
            cu = cols(con, pu) if pu else set()
            campos = {k: c for k, c in (("sub", "SUB"), ("ctmt", "CTMT"), ("conj", "CONJ"), ("municipio", "MUN"), ("area", "ARE_LOC")) if c in cu}
            if any(k in rec and k not in campos for k in GEO): continue    # instalacao sem o campo: nenhum registro no recorte
            # instalacao unica por COD_ID com os campos do recorte (codigo com atributos conflitantes nao entra em nenhum recorte especifico)
            uni = unico(f"SELECT {T('u.COD_ID')} k, " + ", ".join(f"{T('u.' + c)} AS {k}" for k, c in campos.items()) + f" FROM read_parquet('{pu}') u", list(campos)) if pu and campos else None
            w = [f"{T('e.TUC')} = '565'"] + [f"i.{k} = '{rec[k].split(':', 1)[1] if k in ('sub', 'ctmt', 'conj') else rec[k]}'" for k in GEO if k in rec]
            if carac: w.append(f"{T('e.FAS_CON')} = '{carac[1]}'")
            j = f"JOIN {uni} i ON i.k = {T('e.' + fk)}" if uni and any(k in rec for k in GEO) else ""
            total += Decimal(con.execute(f"SELECT count(*) FROM read_parquet('{pe}') e {j} WHERE {' AND '.join(w)}").fetchone()[0])
        return total
    if aid == "chaves":
        pe = pq(d, "EQSE")
        if not pe: return Decimal(0)
        partes = []
        for un in ("UNSEAT", "UNSEMT", "UNSEBT"):
            pu = pq(d, un)
            if not pu: continue
            cu = cols(con, pu)
            sel = ", ".join(f"{T('u.' + c) if c in cu else 'NULL'} AS {k}" for k, c in (("sub", "SUB"), ("ctmt", "CTMT"), ("conj", "CONJ"), ("municipio", "MUN"), ("area", "ARE_LOC")))
            partes.append(f"SELECT {T('u.COD_ID')} k, {sel} FROM read_parquet('{pu}') u")
        if not partes: return Decimal(0)
        uni = unico(" UNION ALL ".join(partes), ["sub", "ctmt", "conj", "municipio", "area"])
        w = [f"{T('e.TUC')} = '160'"] + [f"i.{k} = '{rec[k].split(':', 1)[1] if k in ('sub', 'ctmt', 'conj') else rec[k]}'" for k in GEO if k in rec]
        if carac: w.append(f"{T('e.FAS_CON')} = '{carac[1]}'")
        return Decimal(con.execute(f"SELECT count(*) FROM read_parquet('{pe}') e JOIN {uni} i ON i.k = {T('e.UN_SE')} WHERE {' AND '.join(w)}").fetchone()[0])
    if aid == "rede_mt":
        p = pq(d, "SSDMT")
        if not p: return Decimal(0)
        c = cols(con, p)
        if any(k in rec and col not in c for k, col in (("sub", "SUB"), ("ctmt", "CTMT"), ("conj", "CONJ"), ("municipio", "MUN"), ("area", "ARE_LOC"))): return Decimal(0)
        w = cond({"sub": "SUB", "ctmt": "CTMT", "conj": "CONJ", "municipio": "MUN", "area": "ARE_LOC"})
        if carac: w.append(f"{T('FAS_CON')} = '{carac[1]}'")
        x = con.execute(f"SELECT sum(CAST(COMP AS DECIMAL(38,6))) FROM read_parquet('{p}') {('WHERE ' + ' AND '.join(w)) if w else ''}").fetchone()[0]
        return Decimal(str(x or 0)) / 1000
    if aid == "iluminacao":
        p = pq(d, "PIP")
        if not p: return Decimal(0)
        c = cols(con, p)
        if any(k in rec and col not in c for k, col in (("sub", "SUB"), ("ctmt", "CTMT"), ("conj", "CONJ"), ("municipio", "MUN"), ("area", "ARE_LOC"))): return Decimal(0)
        w = [f"{T('SIT_ATIV')} = 'AT'"] + cond({"sub": "SUB", "ctmt": "CTMT", "conj": "CONJ", "municipio": "MUN", "area": "ARE_LOC"})
        if carac: w.append(f"{T('TIPO_LAMP')} = '{carac[1]}'")
        return Decimal(con.execute(f"SELECT count(*) FROM read_parquet('{p}') WHERE {' AND '.join(w)}").fetchone()[0])
    raise ValueError(aid)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--saida", required=True); ap.add_argument("--dists", default="26,31,6600,4950,5370,390,47")
    ap.add_argument("--por-dist", type=int, default=6); a = ap.parse_args()
    rnd = random.Random(20261201)
    con = duckdb.connect(); con.execute(f"SET threads={os.environ.get('BDGD_DUCKDB_THREADS', '4')}")
    linhas, falhas = [], 0
    for d in [int(x) for x in a.dists.split(",") if x]:
        for aid, (cid, base, medida, cdim) in CASOS.items():
            arq = WEB / "territorial" / cid / f"{d}.json"
            if not arq.exists(): continue
            t = json.loads(arq.read_text(encoding="utf-8"))
            c = t["cubos"]["territorial"]; dims = c["dims"]
            # linhas da populacao do ativo com codigos validos: sorteia recortes que EXISTEM (e alguns que cruzam niveis)
            pop = [r for r in c["rows"] if all(t["valores"][k][r[dims.index(k)]] in v for k, v in base.items())]
            # dimensoes que o registro de fato tem (ex.: SSDMT nao tem MUN): sorteia so entre elas
            validas = lambda r: [k for k in GEO if t["valores"][k][r[dims.index(k)]].split(":")[-1] not in TEC]
            boas = [r for r in pop if validas(r)]
            if not boas: continue
            for i in range(a.por_dist):
                r = rnd.choice(boas)
                vk = validas(r)
                nivel = rnd.sample(vk, rnd.randint(1, len(vk)))
                rec = {k: t["valores"][k][r[dims.index(k)]] for k in nivel}
                filtro = {**base, **{k: [v] for k, v in rec.items()}}
                if i % 2 == 0 and cdim in dims:
                    cv = t["valores"][cdim][r[dims.index(cdim)]]
                    if cv not in TEC:
                        rec["carac"] = (cdim, cv); filtro[cdim] = [cv]
                vp = Decimal(str(portal(t, filtro, medida)))
                vs = sql_ref(con, d, aid, rec)
                ok = abs(vp - vs) <= Decimal("0.000001") * max(Decimal(1), abs(vs))
                falhas += not ok
                linhas.append({"dist": d, "ativo": aid, "medida": medida, "recorte": json.dumps(rec, ensure_ascii=False), "portal_cubo_territorial": str(vp), "parquet_sql_independente": str(vs), "ok": ok})
        print(f"DIST {d}: {len(linhas)} recortes acumulados, {falhas} divergencias", flush=True)
    dest = pathlib.Path(a.saida) / "reconciliacao_recortes_parquet.csv"
    with open(dest, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["dist", "ativo", "medida", "recorte", "portal_cubo_territorial", "parquet_sql_independente", "ok"]); w.writeheader(); w.writerows(linhas)
    print(f"{falhas} divergencias em {len(linhas)} recortes -> {dest}")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()

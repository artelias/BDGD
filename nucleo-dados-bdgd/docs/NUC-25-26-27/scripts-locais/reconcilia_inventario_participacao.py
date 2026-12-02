"""NUC-34 / NUC-37 - reconciliacao INDEPENDENTE no staging Parquet.  EXECUTAR SOMENTE NA MAQUINA LOCAL.

Parte A (NUC-34, inventario por subestacao): para cada SUB cadastrada das DISTs pedidas compara o inventario PUBLICADO
(web/public/data/2025-12-31/inventario/<dist>.json, linhas reais) com SQL escrito aqui, sem 77_conceitos nem tabelas lk_*:
  alimentadores  CTMT agrupado pelo campo SUB (linhas e codigos distintos: detecta duplicidade de COD_ID)
  trafo_dist     EQTRMT TUC 565 -> UNTRMT por COD_ID (atributo SUB so vale se unico entre linhas do mesmo codigo)
  chaves         EQSE TUC 160 -> UNSEAT/UNSEMT/UNSEBT por COD_ID (mesma regra)
  rede_mt_km     SSDMT soma de COMP / 1000 pelo campo SUB do proprio segmento
Tambem mede duplicidade de COD_ID nas entidades usadas (count(*) vs count(DISTINCT COD_ID)).

Parte B (NUC-37, "Do Brasil" de Fases de conexao): transformadores de distribuicao (TUC 565, EQTRMT + EQTRAT) por FAS_CON.
Numerador = DIST do escopo; denominador = soma das DISTs do pacote. Compara o cubo PRINCIPAL publicado
(conceitos/transformadores.json) com GROUP BY no Parquet, DIST a DIST, e registra o percentual resultante.

Memoria: respeita BDGD_DUCKDB_MEM / BDGD_DUCKDB_THREADS; uma DIST por vez.
Uso: python reconcilia_inventario_participacao.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25 [--dists 7019,26,6600,31] [--escopo 6600]
"""
import argparse, csv, json, os, pathlib, sys
from decimal import Decimal

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from reconcilia_recortes_parquet import PQ, T, WEB, cols, pq, unico  # noqa: E402
import duckdb  # noqa: E402

ESPECIAL = {"SEM_CODIGO", "NA", "SEM_VINCULO", "AMBIGUO"}


def por_sub_trafo(con, d):
    pe, pu = pq(d, "EQTRMT"), pq(d, "UNTRMT")
    if not pe or not pu or "SUB" not in cols(con, pu): return {}
    uni = unico(f"SELECT {T('u.COD_ID')} k, {T('u.SUB')} AS sub FROM read_parquet('{pu}') u", ["sub"])
    return dict(con.execute(f"SELECT i.sub, count(*) FROM read_parquet('{pe}') e JOIN {uni} i ON i.k = {T('e.UNI_TR_MT')} WHERE {T('e.TUC')} = '565' GROUP BY 1").fetchall())


def por_sub_chaves(con, d):
    pe = pq(d, "EQSE")
    if not pe: return {}
    partes = [f"SELECT {T('u.COD_ID')} k, {T('u.SUB') if 'SUB' in cols(con, pu) else 'NULL'} AS sub FROM read_parquet('{pu}') u" for pu in (pq(d, x) for x in ("UNSEAT", "UNSEMT", "UNSEBT")) if pu]
    if not partes: return {}
    uni = unico(" UNION ALL ".join(partes), ["sub"])
    return dict(con.execute(f"SELECT i.sub, count(*) FROM read_parquet('{pe}') e JOIN {uni} i ON i.k = {T('e.UN_SE')} WHERE {T('e.TUC')} = '160' GROUP BY 1").fetchall())


def por_sub_simples(con, d, ent, expr):
    p = pq(d, ent)
    if not p or "SUB" not in cols(con, p): return {}
    return dict(con.execute(f"SELECT {T('SUB')}, {expr} FROM read_parquet('{p}') GROUP BY 1").fetchall())


def duplicidade(con, d, ent):
    p = pq(d, ent)
    if not p: return None
    n, k = con.execute(f"SELECT count(*), count(DISTINCT {T('COD_ID')}) FROM read_parquet('{p}')").fetchone()
    return n, k


def parte_a(con, dists, linhas_a, dup):
    falhas = 0
    for d in dists:
        inv = json.loads((WEB / "inventario" / f"{d}.json").read_text(encoding="utf-8"))["sub"]
        ci = {c: i for i, c in enumerate(inv["cols"])}
        ref = {"alimentadores": por_sub_simples(con, d, "CTMT", "count(*)"), "alimentadores_codigos_distintos": por_sub_simples(con, d, "CTMT", f"count(DISTINCT {T('COD_ID')})"),
               "trafo_dist": por_sub_trafo(con, d), "chaves": por_sub_chaves(con, d), "rede_mt_km": por_sub_simples(con, d, "SSDMT", "sum(CAST(COMP AS DECIMAL(38,6))) / 1000")}
        for ent in ("CTMT", "EQTRMT", "UNTRMT", "EQSE", "SUB"):
            x = duplicidade(con, d, ent)
            if x: dup.append({"dist": d, "entidade": ent, "linhas": x[0], "cod_id_distintos": x[1], "duplicados": x[0] - x[1]})
        reais = [r for r in inv["rows"] if str(r[0]) not in ESPECIAL]
        for med in ("alimentadores", "trafo_dist", "chaves", "rede_mt_km"):
            for r in reais:
                vp = r[ci[med]] if med in ci else None
                vs = ref[med].get(str(r[0]))
                vp_ = Decimal(str(vp or 0)); vs_ = Decimal(str(vs or 0))
                ok = abs(vp_ - vs_) <= Decimal("0.001") * max(Decimal(1), abs(vs_))
                falhas += not ok
                linhas_a.append({"dist": d, "sub": r[0], "nome": r[1], "medida": med, "inventario_publicado": vp, "parquet_sql_independente": None if vs is None else str(vs),
                                 "ok": ok, **({"ctmt_cod_distintos": ref["alimentadores_codigos_distintos"].get(str(r[0]))} if med == "alimentadores" else {})})
        print(f"A DIST {d}: {len(reais)} SUB, {falhas} divergencias acumuladas", flush=True)
    return falhas


def fases_parquet(con, d):
    out = {}
    for ent in ("EQTRMT", "EQTRAT"):
        p = pq(d, ent)
        if not p or "FAS_CON" not in cols(con, p) or "TUC" not in cols(con, p): continue
        for k, n in con.execute(f"SELECT coalesce(nullif({T('FAS_CON')}, ''), 'SEM_CODIGO'), count(*) FROM read_parquet('{p}') WHERE {T('TUC')} = '565' GROUP BY 1").fetchall():
            out[k] = out.get(k, 0) + n
    return out


def fases_portal(cd, d):
    c = cd["cubos"]["principal"]; dims = c["dims"]; im = len(dims) + 1 + cd["medidas"].index("quantidade")
    out = {}
    for r in c["rows"]:
        if r[0] != d or cd["valores"]["tipo"][r[1 + dims.index("tipo")]] != "565": continue
        f = cd["valores"]["fases"][r[1 + dims.index("fases")]]
        v = r[im]
        if v is None or v == -1: continue
        out[f] = out.get(f, 0) + v
    return out


def parte_b(con, escopo, linhas_b):
    cd = json.loads((WEB / "conceitos" / "transformadores.json").read_text(encoding="utf-8"))
    assert "fases" in cd["cubos"]["principal"]["dims"], "cubo principal sem fases"
    dists = sorted({r[0] for r in cd["cubos"]["principal"]["rows"]})
    num_p, num_s = fases_portal(cd, escopo), fases_parquet(con, escopo)
    den_p, den_s, falhas = {}, {}, 0
    for d in dists:
        for k, v in fases_portal(cd, d).items(): den_p[k] = den_p.get(k, 0) + v
        for k, v in fases_parquet(con, d).items(): den_s[k] = den_s.get(k, 0) + v
    for k in sorted(set(num_p) | set(num_s), key=lambda x: -num_p.get(x, 0)):
        ok = num_p.get(k, 0) == num_s.get(k, 0) and den_p.get(k, 0) == den_s.get(k, 0)
        falhas += not ok
        linhas_b.append({"escopo": escopo, "fases": k, "numerador_portal": num_p.get(k), "numerador_parquet": num_s.get(k), "denominador_portal": den_p.get(k), "denominador_parquet": den_s.get(k),
                         "pct_do_brasil_observado": round(100 * num_p[k] / den_p[k], 4) if num_p.get(k) and den_p.get(k) else None, "distribuidoras_no_denominador": len(dists), "ok": ok})
    print(f"B escopo {escopo}: {len(linhas_b)} categorias, {falhas} divergencias", flush=True)
    return falhas


def grava(dest, linhas):
    if not linhas: return
    campos = list(dict.fromkeys(k for l in linhas for k in l))
    with open(dest, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=campos); w.writeheader(); w.writerows(linhas)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--saida", required=True); ap.add_argument("--dists", default="7019,26,6600,31"); ap.add_argument("--escopo", type=int, default=6600)
    a = ap.parse_args()
    con = duckdb.connect()
    con.execute(f"SET threads={os.environ.get('BDGD_DUCKDB_THREADS', '2')}"); con.execute(f"SET memory_limit='{os.environ.get('BDGD_DUCKDB_MEM', '768MB')}'")
    la, lb, dup = [], [], []
    fa = parte_a(con, [int(x) for x in a.dists.split(",") if x], la, dup)
    fb = parte_b(con, a.escopo, lb)
    s = pathlib.Path(a.saida)
    grava(s / "reconciliacao_inventario_sub.csv", la); grava(s / "duplicidade_cod_id.csv", dup); grava(s / "reconciliacao_participacao_fases.csv", lb)
    print(f"Parte A: {fa} divergencias em {len(la)} comparacoes; Parte B: {fb} divergencias em {len(lb)} categorias")
    sys.exit(1 if fa or fb else 0)


if __name__ == "__main__":
    main()

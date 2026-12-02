"""NUC-25 - divergencia entre o campo SUB do ativo e o SUB do alimentador cadastrado (CTMT.SUB).  EXECUTAR SOMENTE NA MAQUINA LOCAL.

O portal NAO usa o cadastro CTMT.SUB para cruzar subestacao x alimentador: na base publicada, a soma dos alimentadores
de uma SE (pelo cadastro) diverge do total da SE (pelo campo SUB dos ativos) em boa parte das SEs. Este script mede a
divergencia registro a registro na base local, para decidir se um cruzamento poderia ser publicado e por qual campo.

Para cada DIST e entidade que tenha CTMT e SUB (direto ou via instalacao vinculada):
  com_ambos     registros com CTMT e SUB informados
  sub_diverge   registros cujo SUB difere do SUB do CTMT cadastrado
Saida: <saida>/vinculo_sub_ctmt.csv  (somente leitura das bases originais)

Uso:  python verifica_vinculo_sub_ctmt.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25 [--dists 26,6600]
"""
import argparse, csv, importlib.util, os, pathlib, sys

ETL = pathlib.Path(__file__).resolve().parents[3] / "etl" / "bdgd2025"
sys.path.insert(0, str(ETL))
spec = importlib.util.spec_from_file_location("conceitos77", ETL / "77_conceitos.py")
C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C)
import duckdb  # noqa: E402

# (entidade, expressao do CTMT, expressao do SUB, join adicional)
VIAS = [
    ("EQTRMT", "u.ctmt", "u.sub", 'LEFT JOIN lk_trmt u ON u.k = trim(CAST(s."UNI_TR_MT" AS VARCHAR))'),
    ("EQSE", "u.ctmt", "u.sub", 'LEFT JOIN lk_se u ON u.k = trim(CAST(s."UN_SE" AS VARCHAR))'),
    ("EQRE", "u.ctmt", "u.sub", 'LEFT JOIN lk_re u ON u.k = trim(CAST(s."UN_RE" AS VARCHAR))'),
    ("EQCR", "u.ctmt", "u.sub", 'LEFT JOIN lk_cr u ON u.k = trim(CAST(s."UN_CR" AS VARCHAR))'),
    ("SSDMT", "CTMT", "SUB", ""), ("SSDBT", "CTMT", "SUB", ""), ("RAMLIG", "CTMT", "SUB", ""), ("PIP", "CTMT", "SUB", ""),
    ("UGBT", "CTMT", "SUB", ""), ("UGMT", "CTMT", "SUB", ""),
]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--saida", required=True); ap.add_argument("--dists", default=""); a = ap.parse_args()
    K = C.E.Conhecimento()
    ds = sorted((p.parent.name.split("=")[1] for p in C.PROC.glob("DIST=*/_OK")), key=int)
    if a.dists: ds = [d for d in ds if d in a.dists.split(",")]
    out = []
    for d in ds:
        con = duckdb.connect(); con.execute(f"SET threads={os.environ.get('BDGD_DUCKDB_THREADS', '2')}")
        D = C.Dist(d, con); C.prepara(D, K)
        if not D.tem("CTMT"): continue
        con.execute(f"CREATE OR REPLACE TEMP TABLE cad AS SELECT {C.nz('s.COD_ID')} k, {D.c('CTMT', 'SUB')} sub FROM v_CTMT s")
        for ent, ectmt, esub, join in VIAS:
            if not D.tem(ent) or (join and join.split('"')[1] not in D.cols(ent)): continue
            if not join and not {"CTMT", "SUB"} <= D.cols(ent): continue
            ct = ectmt if join else C.nz(f's."{ectmt}"'); sb = esub if join else C.nz(f's."{esub}"')
            r = con.execute(f"""SELECT count(*), count(*) FILTER (WHERE {ct} NOT IN ('{C.SEM}','{C.NA}','{C.ORF}') AND {sb} NOT IN ('{C.SEM}','{C.NA}','{C.ORF}')),
                count(*) FILTER (WHERE {ct} NOT IN ('{C.SEM}','{C.NA}','{C.ORF}') AND {sb} NOT IN ('{C.SEM}','{C.NA}','{C.ORF}') AND c.sub IS NOT NULL AND c.sub <> {sb})
                FROM v_{ent} s {join} LEFT JOIN cad c ON c.k = {ct}""").fetchone()
            out.append({"dist": d, "entidade": ent, "registros": r[0], "com_ambos": r[1], "sub_diverge": r[2], "pct": round(100 * r[2] / r[1], 3) if r[1] else None})
        con.close()
        print(f"DIST {d} ok", flush=True)
    dest = pathlib.Path(a.saida); dest.mkdir(parents=True, exist_ok=True)
    with open(dest / "vinculo_sub_ctmt.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["dist", "entidade", "registros", "com_ambos", "sub_diverge", "pct"]); w.writeheader(); w.writerows(out)
    print(f"-> {dest / 'vinculo_sub_ctmt.csv'}")


if __name__ == "__main__":
    main()

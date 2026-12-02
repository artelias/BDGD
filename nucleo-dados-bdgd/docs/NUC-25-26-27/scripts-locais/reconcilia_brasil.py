"""NUC-27 - subtotais nacionais recalculados direto do Parquet, por SQL independente do ETL.  EXECUTAR SOMENTE NA MAQUINA LOCAL.

Na nuvem, o subtotal nacional do portal foi reconciliado com o PACOTE PUBLICADO (output-publicavel/2025-12-31,
SHA-256 do manifesto; tests/cobertura-nacional.test.ts). Falta a reconciliacao com a base canonica: este script
recalcula, por DIST, ativos representativos com SQL escrito aqui (sem 77_conceitos.fontes()) e compara com
web/public/data/2025-12-31/index.json (ativosTotais). Tambem levanta, para as 15 distribuidoras historicas sem BDGD
2025, se ha qualquer insumo local (decisao de homologacao: declarar ou nao o universo 2025 completo).

Saida: <saida>/reconciliacao_brasil.csv e <saida>/universo_2025.csv ; codigo 1 se houver divergencia.
Uso:   python reconcilia_brasil.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25
"""
import argparse, csv, json, os, pathlib, sys
from decimal import Decimal

REPO = pathlib.Path(__file__).resolve().parents[3]
WEB = REPO / "web" / "public" / "data" / "2025-12-31"
R = pathlib.Path(os.environ.get("BDGD_ROOT", "D:/NUCLEO_BDGD_2025"))
PQ, DB = R / "staging_parquet", "2025-12-31"
import duckdb  # noqa: E402

tuc = lambda t: f"trim(CAST(TUC AS VARCHAR)) = '{t}'"
# ativo, medida, [(entidade, expressao, where)]  - regras do catalogo (index.json, campo "tecnico" de cada ativo)
CONSULTAS = [
    ("rede_mt", "extensao_km", [("SSDMT", "sum(CAST(COMP AS DECIMAL(38,6)))/1000", None)]),
    ("rede_bt", "extensao_km", [("SSDBT", "sum(CAST(COMP AS DECIMAL(38,6)))/1000", None)]),
    ("rede_at", "extensao_km", [("SSDAT", "sum(CAST(COMP AS DECIMAL(38,6)))/1000", None)]),
    ("ramais", "extensao_km", [("RAMLIG", "sum(CAST(COMP AS DECIMAL(38,6)))/1000", None)]),
    ("trafo_dist", "quantidade", [("EQTRMT", "count(*)", tuc("565")), ("EQTRAT", "count(*)", tuc("565"))]),
    ("trafo_forca", "quantidade", [("EQTRMT", "count(*)", tuc("570")), ("EQTRAT", "count(*)", tuc("570"))]),
    ("chaves", "quantidade", [("EQSE", "count(*)", tuc("160"))]),
    ("disjuntores", "quantidade", [("EQSE", "count(*)", tuc("210"))]),
    ("religadores", "quantidade", [("EQSE", "count(*)", tuc("345"))]),
    ("iluminacao", "quantidade", [("PIP", "count(*)", "SIT_ATIV = 'AT'")]),
    ("geradores", "quantidade", [("UGBT", "count(*)", "SIT_ATIV = 'AT'"), ("UGMT", "count(*)", "SIT_ATIV = 'AT'"), ("UGAT", "count(*)", "SIT_ATIV = 'AT'")]),
    ("subestacoes", "quantidade", [("SUB", "count(*)", None)]),
    ("alimentadores", "quantidade", [("CTMT", "count(*)", None)]),
    ("conjuntos", "quantidade", [("CONJ", "count(*)", None)]),
]


def parquet(d, e):
    p = PQ / f"DIST={d}" / f"DATA_BASE={DB}" / f"entidade={e}" / "part-0.parquet"
    return p if p.exists() else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--saida", required=True); a = ap.parse_args()
    idx = json.loads((WEB / "index.json").read_text(encoding="utf-8"))
    tot = idx["ativosTotais"]; dists = [x["dist"] for x in idx["distribuidoras"]]
    con = duckdb.connect()
    linhas, falhas = [], 0
    for ativo, med, partes in CONSULTAS:
        oficial = {r[0]: r for r in tot.get(ativo, {}).get(med, [])}
        nac_p, nac_w = Decimal(0), Decimal(0)
        for d in dists:
            v, tem = Decimal(0), False
            for e, expr, where in partes:
                p = parquet(d, e)
                if not p: continue
                cols = {r[0] for r in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{p.as_posix()}')").fetchall()}
                if where and any(c in where and c not in cols for c in ("TUC", "SIT_ATIV")): continue  # campo ausente na tabela: nada a somar
                x = con.execute(f"SELECT {expr} FROM read_parquet('{p.as_posix()}') {('WHERE ' + where) if where else ''}").fetchone()[0]
                v += Decimal(str(x or 0)); tem = True
            of = oficial.get(d)
            web = None if not of or of[1] is None or of[2] in ("b", "n") else Decimal(str(of[1]))
            ok = web is None or (tem and abs(v - web) <= Decimal("0.000001") * max(Decimal(1), abs(web)))
            if web is not None: nac_w += web; nac_p += v
            if not ok: falhas += 1
            linhas.append({"ativo": ativo, "medida": med, "dist": d, "parquet": str(v) if tem else "", "portal": "" if web is None else str(web),
                           "status_portal": of[2] if of else "ausente", "ok": ok})
        linhas.append({"ativo": ativo, "medida": med, "dist": "SUBTOTAL_NACIONAL", "parquet": str(nac_p), "portal": str(nac_w), "status_portal": "", "ok": abs(nac_p - nac_w) <= Decimal("0.000001") * max(Decimal(1), abs(nac_w))})
        print(f"{ativo}/{med}: subtotal parquet {nac_p} portal {nac_w}", flush=True)
    dest = pathlib.Path(a.saida); dest.mkdir(parents=True, exist_ok=True)
    with open(dest / "reconciliacao_brasil.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["ativo", "medida", "dist", "parquet", "portal", "status_portal", "ok"]); w.writeheader(); w.writerows(linhas)
    # universo 2025: insumos locais para as historicas sem BDGD 2025 (nao decide nada; so levanta evidencia)
    sem = idx["release"]["cobertura"]["sem_publicacao_2025"]
    with open(dest / "universo_2025.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh); w.writerow(["dist", "staging_raw_2025", "staging_parquet_2025", "proc_ok", "insumos_locais"])
        # so nos diretorios de insumo, pela pasta da DIST (busca recursiva no raiz varreria worktrees e node_modules com falsos positivos)
        for d in sem:
            achados = [str(p) for base in ("staging_raw", "staging_parquet", "proc") for p in (R / base).glob(f"DIST={d}/**/*") if p.is_file()][:5]
            w.writerow([d, (R / "staging_raw" / f"DIST={d}").exists(), (PQ / f"DIST={d}" / f"DATA_BASE={DB}").exists(), (R / "proc" / f"DIST={d}" / "_OK").exists(), " | ".join(achados)])
    print(f"{falhas} divergencias -> {dest / 'reconciliacao_brasil.csv'}; universo -> {dest / 'universo_2025.csv'}")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()

"""NUC-50 — bitola (seção nominal) do condutor de fase da rede, por DIST × nível × bitola × material × localização. EXECUTAR LOCALMENTE.

Fonte oficial (BDGD 2025, staging Parquet; somente leitura):
  trecho de rede SSDBT / SSDMT / SSDAT  --TIP_CND-->  SEGCON.COD_ID (tipo de condutor)  --BIT_FAS_1-->  domínio DDA TCABOBIT
Mesma ligação do ETL para o material do condutor (77_conceitos: lk_seg por TIP_CND, função link()): um registro por código de
condutor; atributo divergente entre registros do mesmo código -> AMBIGUO; TIP_CND sem cadastro em SEGCON -> SEM_VINCULO; TIP_CND
vazio -> SEM_CODIGO; entidade sem o campo -> NA.

Grandeza: EXTENSÃO DA REDE (comprimento declarado do trecho, SUM(COMP)/1000 em km), cada trecho uma única vez — NÃO é comprimento
acumulado de condutores (não multiplica por fases nem por condutores paralelos). A bitola publicada é a do condutor de FASE 1
(BIT_FAS_1). Auditoria (02/12/2026, domínio TCABOBIT): o código 0 ("Não informado") em BIT_FAS_2/3 é a fase AUSENTE do condutor
mono/bifásico, não bitola diferente; a divergência só conta fase PRESENTE (código <> 0) com bitola diferente da fase 1. O neutro
(BIT_NEU) pode ter seção menor que a fase: registrado à parte, informativo. Fase 1 sem bitola (0/vazio) é publicada como "Não informado".

Saída (--saida): bitola/<dist>.json  {dist, rows: [[nivel, bitola, material, area, trechos, km_m]], qa}
                 bitola/reconciliacao.csv  (km por nível = km do mesmo nível somado direto de SSD*.COMP; sai com código 1 se divergir)
Uso: python etl/bdgd2025/93_bitola_rede.py --saida D:/NUCLEO_BDGD_2025/saida_nuc50 [--dists 26,7019] [--pular-existentes]
"""
import argparse, csv, importlib.util, json, os, pathlib, sys, time
from decimal import Decimal

ETL = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ETL))
spec = importlib.util.spec_from_file_location("conceitos77", ETL / "77_conceitos.py")
C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C)
import duckdb  # noqa: E402

NIVEIS = (("SSDBT", "BT"), ("SSDMT", "MT"), ("SSDAT", "AT"))


def processa(d, con):
    D = C.Dist(d, con)
    if not D.tem("SEGCON"):
        C.link(D, "lk_segb", {}, ["BIT_FAS_1", "BIT_FAS_2", "BIT_FAS_3", "BIT_NEU", "MAT_FAS_1"])
    else:
        C.link(D, "lk_segb", {"SEGCON": "-"}, ["BIT_FAS_1", "BIT_FAS_2", "BIT_FAS_3", "BIT_NEU", "MAT_FAS_1"])
    rows, qa = [], []
    for e, n in NIVEIS:
        if not D.tem(e):
            continue
        tem = "TIP_CND" in D.cols(e)
        km = "sum(CAST(s.COMP AS DECIMAL(38,6)))"
        if tem:
            tip = f"nullif(trim(CAST(s.TIP_CND AS VARCHAR)), '')"
            bit = f"CASE WHEN {tip} IS NULL THEN '{C.SEM}' WHEN g.k IS NULL THEN '{C.ORF}' ELSE coalesce(nullif(trim(g.bit_fas_1), ''), '{C.SEM}') END"
            mat = f"CASE WHEN {tip} IS NULL THEN '{C.SEM}' WHEN g.k IS NULL THEN '{C.ORF}' ELSE coalesce(nullif(trim(g.mat_fas_1), ''), '{C.SEM}') END"
            frm = f"v_{e} s LEFT JOIN lk_segb g ON g.k = trim(CAST(s.TIP_CND AS VARCHAR))"
        else:
            bit = mat = C.lit(C.NA)
            frm = f"v_{e} s"
        area = D.c(e, "ARE_LOC")
        q = f"SELECT {bit} b, {mat} m, {area} a, count(*) n, {km} km FROM {frm} GROUP BY ALL"
        tot = [0, Decimal(0)]
        for b, m, a, cnt, k in D.con.execute(q).fetchall():
            rows.append([n, str(b), str(m), str(a), int(cnt), float(k or 0)])
            tot[0] += int(cnt); tot[1] += Decimal(str(k or 0))
        ref = D.con.execute(f"SELECT count(*), {km} FROM v_{e} s").fetchone()
        rf = [int(ref[0]), Decimal(str(ref[1] or 0))]
        presente = lambda c: f"coalesce(trim(g.{c}), '') NOT IN ('', '0', '{C.AMB}')"
        if tem:
            diverge = (f"g.k IS NOT NULL AND {presente('bit_fas_1')} AND (({presente('bit_fas_2')} AND trim(g.bit_fas_2) <> trim(g.bit_fas_1)) "
                       f"OR ({presente('bit_fas_3')} AND trim(g.bit_fas_3) <> trim(g.bit_fas_1)))")
            difases = D.con.execute(f"SELECT count(*), coalesce({km}, 0) FROM {frm} WHERE {diverge}").fetchone()
            neutro = D.con.execute(f"SELECT count(*), coalesce({km}, 0) FROM {frm} WHERE g.k IS NOT NULL AND {presente('bit_fas_1')} AND {presente('bit_neu')} AND trim(g.bit_neu) <> trim(g.bit_fas_1)").fetchone()
            f1nd = D.con.execute(f"SELECT count(*), coalesce({km}, 0) FROM {frm} WHERE g.k IS NOT NULL AND coalesce(trim(g.bit_fas_1), '') IN ('', '0')").fetchone()
        else:
            difases = neutro = f1nd = (0, 0)
        qa.append(dict(dist=d, entidade=e, nivel=n, trechos=tot[0], ref_trechos=rf[0], km_m=str(tot[1]), ref_km_m=str(rf[1]),
                       trechos_fases_com_bitolas_diferentes=int(difases[0]), km_m_fases_com_bitolas_diferentes=str(difases[1]),
                       trechos_neutro_secao_diferente=int(neutro[0]), km_m_neutro_secao_diferente=str(neutro[1]),
                       trechos_fase1_nao_informada=int(f1nd[0]), km_m_fase1_nao_informada=str(f1nd[1]),
                       ok=tot[0] == rf[0] and abs(tot[1] - rf[1]) <= Decimal("0.000001")))
    return rows, qa


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", required=True)
    ap.add_argument("--dists", default="")
    ap.add_argument("--pular-existentes", action="store_true")
    a = ap.parse_args()
    out = pathlib.Path(a.saida) / "bitola"
    out.mkdir(parents=True, exist_ok=True)
    ds = sorted((p.parent.name.split("=")[1] for p in C.PROC.glob("DIST=*/_OK")), key=int)
    if a.dists:
        ds = [d for d in ds if d in a.dists.split(",")]
    th, mem = os.environ.get("BDGD_DUCKDB_THREADS", "2"), os.environ.get("BDGD_DUCKDB_MEM", "1GB")
    rec = out / "reconciliacao.csv"
    todos = []
    if a.pular_existentes and rec.exists():
        with open(rec, encoding="utf-8") as fh:
            todos = list(csv.DictReader(fh))
        feitos = {r["dist"] for r in todos}
        ds = [d for d in ds if not (d in feitos and (out / f"{d}.json").exists())]
    falhas = 0
    for d in ds:
        t0 = time.time()
        con = duckdb.connect()
        con.execute(f"SET threads={th}; SET memory_limit='{mem}'; SET preserve_insertion_order=false; SET temp_directory='{(C.R / 'tmp_duckdb').as_posix()}'")
        try:
            rows, qa = processa(int(d), con)
        finally:
            con.close()
        (out / f"{d}.json").write_text(json.dumps(dict(dist=int(d), campos=["nivel", "bitola", "material", "area", "trechos", "km_m"], rows=rows, qa=qa), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        todos = [r for r in todos if r["dist"] != str(d)] + [{k: str(v) for k, v in x.items()} for x in qa]
        with open(rec, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=list(qa[0].keys()) if qa else ["dist"]); w.writeheader(); w.writerows(todos)
        f = sum(1 for x in qa if not x["ok"])
        falhas += f
        print(f"DIST {d}: {len(rows)} linhas, {f} divergencias, {time.time() - t0:.0f}s", flush=True)
    print(f"reconciliacao: {len(todos)} linhas -> {rec}")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()

"""NUC-25/26 - cubo territorial exato por conceito e DIST.  EXECUTAR SOMENTE NA MAQUINA LOCAL (nao executado na nuvem).

O pacote publicado (web/public/data/2025-12-31) nao tem o cruzamento ativo x SUB x CTMT x CONJ x MUN x ARE_LOC:
  - os cubos por conceito tem ARE_LOC e MUN, mas nunca juntos, e nao tem SUB/CTMT/CONJ;
  - o inventario por DIST tem o TOTAL do ativo por subestacao, alimentador e conjunto, sem caracteristicas.
Este script gera esse cruzamento a partir do staging Parquet da BDGD 2025, reutilizando as fontes e os vinculos do
ETL oficial (etl/bdgd2025/77_conceitos.py: prepara(), fontes(), tabelas lk_*), para que a regra de contagem seja
identica a dos cubos ja publicados.

Somente leitura das bases originais. Nada do pacote publicado e alterado.

Saida em --saida:
  territorial/<conceito>/<dist>.json  formato ConceitoData (web/src/lib/types.ts) com UM cubo "territorial";
                                      codigos de sub/ctmt/conj = "<dist>:<chave>" (os mesmos de u_sub/u_ctmt/u_conj na URL);
                                      chaves sem cadastro viram SEM_VINCULO, sem codigo SEM_CODIGO, sem o campo NA (igual ao inventario)
  territorial/reconciliacao.csv       por DIST, conceito e entidade: soma de cada medida no cubo territorial x total da fonte
                                      (sai com codigo 1 se qualquer linha divergir)

Uso (PowerShell, na raiz do repositorio):
  $env:BDGD_ROOT = "D:/NUCLEO_BDGD_2025"; $env:BDGD_KNOWLEDGE = "C:/GEOIA/GEOIA_DATA_HUB/knowledge"
  python nucleo-dados-bdgd/docs/NUC-25-26-27/scripts-locais/gera_cubo_territorial.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25 --dists 26,6600
"""
import argparse, csv, importlib.util, json, os, pathlib, re, sys, time
from decimal import Decimal

AQUI = pathlib.Path(__file__).resolve()
REPO = AQUI.parents[3]                      # .../nucleo-dados-bdgd
ETL = REPO / "etl" / "bdgd2025"
INDEX_WEB = REPO / "web" / "public" / "data" / "2025-12-31" / "index.json"
sys.path.insert(0, str(ETL))


def carrega_etl():
    spec = importlib.util.spec_from_file_location("conceitos77", ETL / "77_conceitos.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


C = carrega_etl()
E = C.E
import duckdb  # noqa: E402  (mesma versao do ETL: etl/bdgd2025/requirements.txt)

# dimensoes de caracteristica mantidas no cubo territorial (as "essenciais" da interface, web/src/lib/ativos.ts),
# sem area/municipio, que ja sao dimensoes territoriais
ESSENCIAIS = {
    "consumidores": ["nivel", "situacao", "classe", "fases"], "geradores": ["nivel", "situacao", "fases"], "iluminacao": ["lampada", "situacao", "fases"],
    "redes": ["nivel", "fases", "instalacao"], "ramais": ["fases", "instalacao"], "transformadores": ["tipo", "a1", "fases", "potencia_nominal"],
    "seccionamento": ["tipo", "a1", "fases", "nivel"], "reguladores": ["tipo", "nivel", "tipo_regulador", "fases"], "compensacao": ["tipo", "nivel"],
    "medidores": ["tipo", "tecnologia", "fases"], "estruturas": ["tipo_estrutura", "tipo", "material"],
}
TERRITORIO = ["sub", "ctmt", "conj", "municipio", "area"]
MEDIDAS = ("quantidade", "extensao_km", "potencia_kva")
# regras de potencia da publicacao (etl/bdgd2025/85_assets_web.py): kVA so existe para EQTRMT/EQTRAT/EQRE; nas demais
# entidades vale -1 (nao se aplica: nem soma nem gera N/D); potencia bloqueada no fato-base da DIST fica N/D (null)
POT_ENTS = ("EQTRMT", "EQTRAT", "EQRE")
PACOTE = pathlib.Path(os.environ.get("BDGD_ROOT", "D:/NUCLEO_BDGD_2025")) / "output-publicavel" / "2025-12-31"


def potencia_bloqueada():
    with open(PACOTE / "ativos_agregados.csv", encoding="utf-8") as fh:
        return {(int(f["dist"]), f["entidade"]) for f in csv.DictReader(fh) if f["entidade"] in POT_ENTS and f["potencia_kva"] == ""}


POT_BLOQ = potencia_bloqueada()


def cadastro(D, ent):
    """tabela temporaria com os COD_ID do cadastro de SUB/CTMT/CONJ (chaves sem cadastro viram SEM_VINCULO)"""
    nome = f"cad_{ent.lower()}"
    if D.tem(ent):
        D.con.execute(f"CREATE OR REPLACE TEMP TABLE {nome} AS SELECT DISTINCT {C.nz('s.COD_ID')} k FROM v_{ent} s")
    else:
        D.con.execute(f"CREATE OR REPLACE TEMP TABLE {nome} AS SELECT NULL::VARCHAR k WHERE false")
    return nome


def expr_infra(D, d, ent, frm, campo, cad):
    """codigo '<dist>:<chave>' do vinculo do registro, pela mesma via do ETL (instalacao vinculada ou campo proprio)"""
    if ent == "UC*":
        bruto = f"s.{campo}"
    else:
        m = re.search(r"LEFT JOIN (lk_\w+) u ON", frm)
        if m:  # equipamento: vinculo vem da instalacao (lk_trmt, lk_se, lk_re, lk_cr...), como no inventario
            cols = {r[0] for r in D.con.execute(f"DESCRIBE {m.group(1)}").fetchall()}
            bruto = f"coalesce(u.{campo}, '{C.ORF}')" if campo in cols else C.lit(C.NA)
        else:
            bruto = D.c(ent, campo.upper())
    norm = f"(CASE WHEN {bruto} IN ('{C.SEM}', '{C.NA}', '{C.ORF}', '{C.AMB}') THEN {bruto} WHEN {bruto} IN (SELECT k FROM {cad}) THEN {bruto} ELSE '{C.ORF}' END)"
    return f"'{d}:' || {norm}"


def processa(d, K, con, conceitos_web, pedidos):
    D = C.Dist(d, con)
    C.prepara(D, K)
    F = C.fontes(D)
    cads = {c: cadastro(D, c.upper()) for c in ("sub", "ctmt", "conj")}
    saida, qa = {}, []
    for cid, fs in F.items():
        if pedidos and cid not in pedidos:
            continue
        if cid not in ESSENCIAIS or cid not in conceitos_web:
            continue
        dims = TERRITORIO + ESSENCIAIS[cid]
        linhas = []
        for (ent, frm, where, dmap, meds) in fs:
            sel = []
            for dm in dims:
                if dm in ("sub", "ctmt", "conj"):
                    sel.append(expr_infra(D, d, ent, frm, dm, cads[dm]))
                else:
                    sel.append(dmap.get(dm, C.lit(C.NA)))
            mcols = [meds.get(m, "NULL") for m in MEDIDAS]
            q = f"SELECT {', '.join(sel + mcols)} FROM {frm} {('WHERE ' + where) if where else ''} GROUP BY ALL"
            res = D.con.execute(q).fetchall()
            tot = [0, Decimal(0), Decimal(0)]
            for r in res:
                k, (qt, ext, pw) = list(r[:len(dims)]), r[len(dims):]
                linhas.append((ent, k, qt, ext, pw))
                tot[0] += int(qt or 0); tot[1] += Decimal(str(ext or 0)); tot[2] += Decimal(str(pw or 0))
            ref = D.con.execute(f"SELECT {', '.join(mcols)} FROM {frm} {('WHERE ' + where) if where else ''}").fetchone()
            rf = [int(ref[0] or 0), Decimal(str(ref[1] or 0)), Decimal(str(ref[2] or 0))]
            ok = tot[0] == rf[0] and abs(tot[1] - rf[1]) <= Decimal("0.000001") and abs(tot[2] - rf[2]) <= Decimal("0.000001")
            qa.append({"dist": d, "conceito": cid, "entidade": ent, "quantidade": tot[0], "ref_quantidade": rf[0],
                       "extensao_m": str(tot[1]), "ref_extensao_m": str(rf[1]), "potencia": str(tot[2]), "ref_potencia": str(rf[2]), "ok": ok})
        # formato compacto ConceitoData: [dist, idx_dim..., medidas do conceito]
        medidas = conceitos_web[cid]["medidas"]
        valores = {dm: [] for dm in dims}
        pos = {dm: {} for dm in dims}
        rows = []
        for ent, k, qt, ext, pw in linhas:
            idx = []
            for dm, v in zip(dims, k):
                v = str(v)
                if v not in pos[dm]:
                    pos[dm][v] = len(valores[dm]); valores[dm].append(v)
                idx.append(pos[dm][v])
            pot = -1 if ent not in POT_ENTS else None if (d, ent) in POT_BLOQ or pw is None else float(pw)
            val = {"quantidade": None if qt is None else int(qt),
                   "extensao_km": None if ext is None else float(Decimal(str(ext)) / 1000),
                   "potencia_kva": pot}
            rows.append([d, *idx, *[val[m] for m in medidas]])
        saida[cid] = {"id": cid, "medidas": medidas, "valores": valores, "rotulos": {}, "dist": d,
                      "cubos": {"territorial": {"dims": dims, "entidades": sorted({x[0] for x in linhas}), "rows": rows}},
                      "fonte": "gera_cubo_territorial.py (NUC-25/26) sobre staging_parquet; regra de 77_conceitos.fontes()"}
    return saida, qa


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", required=True)
    ap.add_argument("--dists", default="", help="lista de DIST; vazio = todas com _OK em proc/")
    ap.add_argument("--conceitos", default="")
    a = ap.parse_args()
    out = pathlib.Path(a.saida) / "territorial"
    out.mkdir(parents=True, exist_ok=True)
    conceitos_web = json.loads(INDEX_WEB.read_text(encoding="utf-8"))["conceitos"]["conceitos"]
    K = E.Conhecimento()
    ds = sorted((p.parent.name.split("=")[1] for p in C.PROC.glob("DIST=*/_OK")), key=int)
    if a.dists:
        ds = [d for d in ds if d in a.dists.split(",")]
    pedidos = set(filter(None, a.conceitos.split(",")))
    th, mem = os.environ.get("BDGD_DUCKDB_THREADS", "2"), os.environ.get("BDGD_DUCKDB_MEM", "2GB")
    todos_qa, falhas = [], 0
    for d in ds:
        t0 = time.time()
        con = duckdb.connect()
        con.execute(f"SET threads={th}; SET memory_limit='{mem}'; SET temp_directory='{(C.R / 'tmp_duckdb').as_posix()}'")
        saida, qa = processa(int(d), K, con, conceitos_web, pedidos)
        con.close()
        for cid, obj in saida.items():
            (out / cid).mkdir(exist_ok=True)
            (out / cid / f"{d}.json").write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        todos_qa += qa
        f = sum(1 for x in qa if not x["ok"])
        falhas += f
        print(f"DIST {d}: {len(saida)} conceitos, {f} divergencias, {time.time() - t0:.0f}s", flush=True)
    with open(out / "reconciliacao.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(todos_qa[0].keys()) if todos_qa else ["dist"])
        w.writeheader(); w.writerows(todos_qa)
    print(f"reconciliacao: {len(todos_qa)} linhas, {falhas} divergentes -> {out / 'reconciliacao.csv'}")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()

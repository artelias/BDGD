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


UC_UG = {"UCBT": "BT", "UCMT": "MT", "UCAT": "AT", "UGBT": "BT", "UGMT": "MT", "UGAT": "AT"}
VIAS = {}   # dist -> {via: medidores}


def vincula_medidores(D, F):
    """NUC-38: o medidor (EQME) nao tem SUB/CTMT/CONJ/MUN/ARE_LOC proprios; o vinculo oficial e o campo EQME.UC_UG
    (unidade consumidora ou geradora medida). Territorio do medidor = territorio da UC/UG apontada, pela mesma funcao
    link() do ETL (uma linha por codigo; atributo divergente entre registros do mesmo codigo -> AMBIGUO; codigo sem
    cadastro -> SEM_VINCULO). Sem o campo UC_UG o vinculo fica NA (nao se aplica), como antes. Contagem inalterada
    (LEFT JOIN numa tabela deduplicada por codigo; a reconciliacao por fonte continua obrigatoria)."""
    if not F.get("medidores") or "UC_UG" not in D.cols("EQME"):
        return
    # mesma semantica de C.link() (count(DISTINCT x) = 1 -> o valor; 0 ou > 1 -> AMBIGUO; nulos ignorados), escrita com min/max
    # (equivalente e sem count DISTINCT) e restrita aos codigos que algum medidor aponta: nas DISTs com milhoes de UCs o
    # count(DISTINCT) de 5 atributos transbordava a memoria. Verificado identico ao link() na DIST 7019.
    attrs = ["ARE_LOC", "MUN", "CTMT", "SUB", "CONJ"]
    alvo = [e for e in UC_UG if D.tem(e)]
    def uniao(chave):
        return " UNION ALL ".join(f"SELECT {chave} k, " + ", ".join(f"{D.c(e, a)} AS {a.lower()}" for a in attrs) + f" FROM v_{e} s" for e in alvo)
    agg = ", ".join(f"CASE WHEN min({a.lower()}) = max({a.lower()}) THEN min({a.lower()}) ELSE '{C.AMB}' END {a.lower()}" for a in attrs)
    tem_pac = "PAC" in D.cols("EQME")
    pac_me = "coalesce(trim(CAST(PAC AS VARCHAR)), '')" if tem_pac else "''"
    # pares (UC_UG, PAC) dos medidores; tabelas comuns no banco em arquivo (transbordam para o disco)
    D.con.execute(f"CREATE OR REPLACE TABLE me_alvo AS SELECT DISTINCT trim(CAST(UC_UG AS VARCHAR)) k, {pac_me} pac FROM v_EQME")
    # 1) vinculo principal: EQME.UC_UG = COD_ID da UC/UG
    D.con.execute(f"CREATE OR REPLACE TABLE me_uc AS SELECT u.* FROM ({uniao('trim(CAST(s.COD_ID AS VARCHAR))')}) u SEMI JOIN (SELECT DISTINCT k FROM me_alvo) a ON a.k = u.k")
    D.con.execute(f"CREATE OR REPLACE TABLE lk_uc AS SELECT k, {agg} FROM me_uc GROUP BY k")
    # 2) reserva (NUC-38): so para medidores cujo UC_UG nao casa, o ponto de acoplamento oficial EQME.PAC = PAC da UC/UG,
    #    classificado (PAC_UNICO / PAC_CONCORDANTE / PAC_AMBIGUO) e publicado em separado na auditoria.
    #    Necessario onde os codigos UC_UG e COD_ID foram pseudonimizados de forma incompativel (ex.: DISTs 43, 46 e 5370);
    #    PAC compartilhado por UCs com atributos diferentes -> AMBIGUO (mesma regra); sem casamento -> SEM_VINCULO.
    pacs = [e for e in alvo if "PAC" in D.cols(e)]
    if tem_pac and pacs:
        uni_pac = " UNION ALL ".join(f"SELECT trim(CAST(s.PAC AS VARCHAR)) k, trim(CAST(s.COD_ID AS VARCHAR)) uc, " + ", ".join(f"{D.c(e, a)} AS {a.lower()}" for a in attrs) + f" FROM v_{e} s" for e in pacs)
        D.con.execute(f"""CREATE OR REPLACE TABLE me_pac AS SELECT u.* FROM ({uni_pac}) u
            SEMI JOIN (SELECT DISTINCT pac FROM me_alvo WHERE pac <> '' AND k NOT IN (SELECT k FROM lk_uc)) a ON a.pac = u.k""")
        # n_uc = UCs/UGs distintas no ponto de acoplamento: 1 -> PAC_UNICO; > 1 com TODOS os atributos territoriais iguais ->
        # PAC_CONCORDANTE (território inequívoco, UC não única); qualquer atributo divergente -> PAC_AMBIGUO (atributo = AMBIGUO)
        D.con.execute(f"CREATE OR REPLACE TABLE lk_pac AS SELECT k, count(DISTINCT uc) n_uc, {agg} FROM me_pac GROUP BY k")
    else:
        D.con.execute("CREATE OR REPLACE TABLE lk_pac AS SELECT NULL::VARCHAR k, 0 n_uc, " + ", ".join(f"NULL::VARCHAR {a.lower()}" for a in attrs) + " WHERE false")
    concorda = " AND ".join(f"p.{a.lower()} <> '{C.AMB}'" for a in attrs)
    via_sql = (f"CASE WHEN c.k IS NOT NULL THEN 'UC_UG' WHEN p.k IS NOT NULL AND p.n_uc = 1 THEN 'PAC_UNICO' "
               f"WHEN p.k IS NOT NULL AND {concorda} THEN 'PAC_CONCORDANTE' WHEN p.k IS NOT NULL THEN 'PAC_AMBIGUO' ELSE 'SEM_VINCULO' END")
    # modo estrito (BDGD_PAC_SOMENTE_UNICO=1): só o PAC com uma única UC/UG atribui território; os demais ficam sem vínculo
    aceita_pac = "p.n_uc = 1" if os.environ.get("BDGD_PAC_SOMENTE_UNICO") == "1" else "true"
    D.con.execute(f"""CREATE OR REPLACE TABLE lk_me AS SELECT a.k, a.pac, {via_sql} via,
        {", ".join(f"CASE WHEN c.k IS NOT NULL THEN c.{a.lower()} WHEN p.k IS NOT NULL AND {aceita_pac} THEN p.{a.lower()} END {a.lower()}" for a in attrs)}
        FROM me_alvo a LEFT JOIN lk_uc c ON c.k = a.k LEFT JOIN lk_pac p ON p.k = a.pac""")
    D.con.execute("DROP TABLE IF EXISTS me_uc; DROP TABLE IF EXISTS me_pac; DROP TABLE me_alvo")
    # contagem de medidores por via de vinculo (auditoria NUC-38)
    via = dict(D.con.execute(f"SELECT u.via, count(*) FROM v_EQME s LEFT JOIN lk_me u ON u.k = trim(CAST(s.UC_UG AS VARCHAR)) AND u.pac = {pac_me.replace('PAC', 's.PAC')} GROUP BY 1").fetchall())
    VIAS[D.d] = via
    ent, _frm, where, dmap, meds = F["medidores"][0]
    dmap = {**dmap, "municipio": C.lk("mun"), "area": C.lk("are_loc")}
    F["medidores"] = [(ent, f"v_EQME s LEFT JOIN lk_me u ON u.k = trim(CAST(s.UC_UG AS VARCHAR)) AND u.pac = {pac_me.replace('PAC', 's.PAC')}", where, dmap, meds)]


def processa(d, K, con, conceitos_web, pedidos):
    D = C.Dist(d, con)
    if pedidos and pedidos <= {"medidores"}:
        # caminho enxuto (NUC-38): a fonte de medidores nao usa a regra UC v3 nem as instalacoes (lk_*) do prepara(); fontes() so
        # consulta a contagem de ucu, que vai vazia. A contagem de medidores e a mesma (reconciliada abaixo contra v_EQME).
        con.execute("CREATE OR REPLACE TEMP TABLE ucu AS SELECT NULL::VARCHAR cod WHERE false")
        con.execute("CREATE OR REPLACE TEMP TABLE pot AS SELECT NULL::VARCHAR cod, NULL::DOUBLE pot WHERE false")
    else:
        C.prepara(D, K)
    F = C.fontes(D)
    vincula_medidores(D, F)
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


def grava_qa(rec, todos_qa):
    with open(rec, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(todos_qa[0].keys()) if todos_qa else ["dist"])
        w.writeheader(); w.writerows(todos_qa)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", required=True)
    ap.add_argument("--dists", default="", help="lista de DIST; vazio = todas com _OK em proc/")
    ap.add_argument("--conceitos", default="")
    ap.add_argument("--pular-existentes", action="store_true", help="NUC-38: retoma uma execucao interrompida (mantem a reconciliacao ja gravada)")
    a = ap.parse_args()
    out = pathlib.Path(a.saida) / "territorial"
    out.mkdir(parents=True, exist_ok=True)
    conceitos_web = json.loads(INDEX_WEB.read_text(encoding="utf-8"))["conceitos"]["conceitos"]
    K = E.Conhecimento()
    ds = sorted((p.parent.name.split("=")[1] for p in C.PROC.glob("DIST=*/_OK")), key=int)
    if a.dists:
        pedidas = a.dists.split(",")
        ds = sorted([d for d in ds if d in pedidas], key=pedidas.index)
    pedidos = set(filter(None, a.conceitos.split(",")))
    th, mem = os.environ.get("BDGD_DUCKDB_THREADS", "2"), os.environ.get("BDGD_DUCKDB_MEM", "2GB")
    todos_qa, falhas = [], 0
    rec = out / "reconciliacao.csv"
    if a.pular_existentes and rec.exists():
        with open(rec, encoding="utf-8") as fh:
            todos_qa = [{**r, "ok": r["ok"] == "True"} for r in csv.DictReader(fh)]
        feitos = {r["dist"] for r in todos_qa}
        ds = [d for d in ds if d not in feitos or not all((out / c / f"{d}.json").exists() for c in (pedidos or []))]
    # NUC-38: so medidores -> banco DuckDB em arquivo temporario (tabelas grandes de UC/UG transbordam para o disco em vez de
    # estourar o limite de memoria de 1 GB); o arquivo e apagado ao fim de cada DIST
    enxuto = bool(pedidos) and pedidos <= {"medidores"}
    for d in ds:
        t0 = time.time()
        tmpdb = C.R / "tmp_duckdb" / f"nuc38_{d}.duckdb"
        tmpdb.parent.mkdir(exist_ok=True)
        con = duckdb.connect(str(tmpdb)) if enxuto else duckdb.connect()
        con.execute(f"SET threads={th}; SET memory_limit='{mem}'; SET temp_directory='{(C.R / 'tmp_duckdb').as_posix()}'; SET preserve_insertion_order=false")
        try:
            saida, qa = processa(int(d), K, con, conceitos_web, pedidos)
        finally:
            con.close()
            if enxuto:
                for f in (tmpdb, tmpdb.with_suffix(".duckdb.wal")):
                    f.unlink(missing_ok=True)
        for cid, obj in saida.items():
            (out / cid).mkdir(exist_ok=True)
            (out / cid / f"{d}.json").write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        todos_qa += qa
        f = sum(1 for x in qa if not x["ok"])
        falhas += f
        print(f"DIST {d}: {len(saida)} conceitos, {f} divergencias, {time.time() - t0:.0f}s", flush=True)
        grava_qa(rec, todos_qa)   # a cada DIST: uma interrupcao nao perde a reconciliacao ja feita
        if int(d) in VIAS:
            vf = out / "vias_medidores.csv"
            linhas_v = {}
            if vf.exists():
                with open(vf, encoding="utf-8") as fh:
                    linhas_v = {r["dist"]: r for r in csv.DictReader(fh)}
            v = VIAS[int(d)]
            linhas_v[str(d)] = {"dist": str(d), "uc_ug": v.get("UC_UG", 0), "pac_unico": v.get("PAC_UNICO", 0), "pac_concordante": v.get("PAC_CONCORDANTE", 0),
                                "pac_ambiguo": v.get("PAC_AMBIGUO", 0), "sem_vinculo": v.get("SEM_VINCULO", 0) + v.get(None, 0)}
            campos_v = ["dist", "uc_ug", "pac_unico", "pac_concordante", "pac_ambiguo", "sem_vinculo"]
            with open(vf, "w", newline="", encoding="utf-8") as fh:
                w = csv.DictWriter(fh, fieldnames=campos_v); w.writeheader(); w.writerows({k: r.get(k, "") for k in campos_v} for r in linhas_v.values())
    grava_qa(rec, todos_qa)
    print(f"reconciliacao: {len(todos_qa)} linhas, {falhas} divergentes -> {out / 'reconciliacao.csv'}")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()

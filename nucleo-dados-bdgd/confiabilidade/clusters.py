"""NUC-39 a NUC-42 — base longitudinal, clusters de contexto operacional e referências reais (excelência 2025 e evolução 2024→2025).

Somente leitura do produto público já auditado do módulo (web/public/data/confiabilidade: nacional/<ano>.json, distribuidoras/<d>.json,
indice.json). Nenhum valor oficial é alterado; o produto novo é EXPLORATÓRIO (não regulatório).

Desenho (documentado em docs/CONFIABILIDADE/CLUSTERS.md):
  * Unidade: conjunto × ano, identidade (DIST, CONJ, ANO).
  * Contexto (formação dos clusters): log1p(uc), log1p(km_mt), log1p(uc_por_km2), pct_uc_rural. DEC, FEC e limites NUNCA entram.
    km_mt_por_mil_uc fica fora por ser redundante (log km_mt − log uc). Escala robusta (mediana/IQR) do ano de referência.
  * Ano de referência 2024: os clusters são treinados uma vez em 2024 e os demais anos são ATRIBUÍDOS ao centro mais próximo com o mesmo
    escalonamento — a identidade dos grupos não muda entre anos, e a evolução 2024→2025 usa o perfil de 2024 (sem vazamento do desfecho).
  * k-means (scikit-learn, já fixado em motor_universal/requirements-ml.txt), k de 4 a 10, 20 inicializações, semente fixa. Escolha
    de k: tamanho mínimo (≥ 30 conjuntos e ≥ 5 distribuidoras por grupo), estabilidade por reamostragem (ARI mediano ≥ 0,80 em 30
    bootstraps, e P10 ≥ 0,60) e, entre os aprovados, maior silhueta. Conjuntos com distância ao centro acima do percentil 97,5 do treino ficam
    "atípicos" (não forçados a um grupo homogêneo).
  * Elegibilidade separada: contexto (variáveis completas, sem consumidores divergentes ANEEL×BDGD) e desfecho (12 meses de DEC e de
    FEC e limites publicados). Exclusões com motivo, nunca zero fictício.
  * Excelência 2025 (NUC-41): por cluster, um conjunto REAL com 12 meses e limites em 2024 e 2025, abaixo do limite de DEC e de FEC
    nos dois anos, de menor média dos percentis (no cluster) de DEC/limite e FEC/limite em 2025; empate → menor distância ao centro.
    Menos de 10 elegíveis no cluster → "sem referência validada".
  * Evolução (NUC-42): candidatos B no mesmo cluster de 2024, com 12 meses e limites nos dois anos, sem alerta de variação cadastral
    nem consumidores divergentes; melhoria = queda de DEC/limite e de FEC/limite acima da variação mediana do cluster (corrige
    tendência geral) e ponto de partida fora do decil pior do cluster em 2024 (contra regressão à média). Para cada A: até 5 B reais
    ordenados pela distância de contexto em 2024 entre os que melhoraram nos dois indicadores (ou, se nenhum, em um, sinalizado).

Uso: python -m confiabilidade.clusters [--dados web/public/data/confiabilidade] [--saida <dados>/clusters]
"""
import argparse
import hashlib
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_rand_score, silhouette_score

VERSAO = "clusters-contexto-2"
ANOS = (2022, 2023, 2024, 2025)
ANO_REF = 2024
FEATURES = [("uc", "log"), ("km_mt", "log"), ("uc_por_km2", "log"), ("pct_uc_rural", "lin")]
K_FAIXA = range(4, 11)
SEMENTE = 20261202
N_INIT = 20
N_BOOT = 30
MIN_CONJ, MIN_DIST = 30, 5
ARI_MIN = 0.80
ARI_P10_MIN = 0.60   # estabilidade também nos piores bootstraps (10% piores), não só na mediana
P_ATIPICO = 97.5
MIN_EXCELENCIA = 10
RTM_FATOR = 1.2      # B com 2024 (÷ limite) > 1,2 × a própria média 2022–2023: "melhora" pode ser volta à média; vai para o fim da fila
INFRA_DELTA = ["uc", "km_mt", "km_bt", "alim", "subs", "sec_religador", "sec_tlcd", "sec", "trafos", "trafo_pot_kva", "eq345", "reg_eq"]
PERFIL = ["uc", "km_mt", "uc_por_km2", "pct_uc_rural", "km_mt_por_mil_uc", "km_mt_por_alim", "alim", "relig_por_100km", "tlcd_por_100km", "mwh_por_uc"]
RAIZ = Path(__file__).resolve().parents[1]
DADOS = RAIZ / "web" / "public" / "data" / "confiabilidade"


def fin(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def carregar(dados):
    linhas = {}
    for a in ANOS:
        o = json.loads((dados / "nacional" / f"{a}.json").read_text(encoding="utf-8"))
        ix = {c: i for i, c in enumerate(o["campos"])}
        for r in o["linhas"]:
            linhas[(r[ix["dist"]], str(r[ix["c"]]), a)] = {c: r[i] for c, i in ix.items()}
    alertas, nomes_dist = {}, {}
    ind = json.loads((dados / "indice.json").read_text(encoding="utf-8"))
    for d in ind["distribuidoras"]:
        nomes_dist[d["dist"]] = d
        p = dados / "distribuidoras" / f"{d['dist']}.json"
        if not p.exists():
            continue
        doc = json.loads(p.read_text(encoding="utf-8"))
        for c in doc["conjuntos"]:
            for a, b in c["a"].items():
                alertas[(d["dist"], str(c["c"]), int(a))] = b.get("alertas") or []
    return linhas, alertas, nomes_dist


def elegibilidade(r, al):
    """(contexto_ok, motivo_contexto, desfecho_ok, motivo_desfecho)"""
    mc = []
    for f, _ in FEATURES:
        if not fin(r.get(f)):
            mc.append(f"{f} ausente")
    if fin(r.get("uc")) and r["uc"] <= 0:
        mc.append("uc zero")
    if fin(r.get("km_mt")) and r["km_mt"] <= 0:
        mc.append("km_mt zero")
    if "consumidores_divergentes" in al:
        mc.append("consumidores ANEEL × BDGD divergentes (>15%)")
    md = []
    if r.get("meses_dec") != 12 or r.get("meses_fec") != 12:
        md.append("apuração com menos de 12 meses")
    if not fin(r.get("dec")) or not fin(r.get("fec")):
        md.append("DEC/FEC ausente")
    if not fin(r.get("ld")) or not fin(r.get("lf")) or not r.get("ld") or not r.get("lf"):
        md.append("sem limite regulatório")
    return not mc, "; ".join(mc), not md, "; ".join(md)


def matriz(rs):
    cols = []
    for f, t in FEATURES:
        v = np.array([float(r[f]) for r in rs])
        cols.append(np.log1p(np.maximum(v, 0)) if t == "log" else v)
    return np.column_stack(cols)


def escala_robusta(X):
    med = np.median(X, axis=0)
    iqr = np.percentile(X, 75, axis=0) - np.percentile(X, 25, axis=0)
    iqr[iqr == 0] = 1.0
    return med, iqr


def escolher_k(Z, dists):
    rng = np.random.default_rng(SEMENTE)
    tabela = []
    for k in K_FAIXA:
        km = KMeans(n_clusters=k, n_init=N_INIT, random_state=SEMENTE).fit(Z)
        lab = km.labels_
        tam = Counter(lab.tolist())
        nd = {g: len({dists[i] for i in np.where(lab == g)[0]}) for g in range(k)}
        sil = float(silhouette_score(Z, lab, sample_size=min(3000, len(Z)), random_state=SEMENTE))
        aris = []
        for b in range(N_BOOT):
            idx = rng.choice(len(Z), size=len(Z), replace=True)
            kb = KMeans(n_clusters=k, n_init=5, random_state=SEMENTE + b + 1).fit(Z[idx])
            aris.append(adjusted_rand_score(lab, kb.predict(Z)))
        ari = float(np.median(aris))
        ok = min(tam.values()) >= MIN_CONJ and min(nd.values()) >= MIN_DIST and ari >= ARI_MIN and float(np.percentile(aris, 10)) >= ARI_P10_MIN
        tabela.append(dict(k=k, silhueta=round(sil, 4), ari_mediano=round(ari, 4), ari_p10=round(float(np.percentile(aris, 10)), 4),
                           menor_grupo=min(tam.values()), menor_n_dist=min(nd.values()), aprovado=ok, inercia=round(float(km.inertia_), 2)))
        print(tabela[-1], flush=True)
    aprov = [t for t in tabela if t["aprovado"]]
    escolhido = max(aprov, key=lambda t: (t["silhueta"], -t["k"]))["k"] if aprov else max(tabela, key=lambda t: t["ari_mediano"])["k"]
    return escolhido, tabela


def tercil(v, cortes):
    return 0 if v <= cortes[0] else 1 if v <= cortes[1] else 2


def rotulo(perfil, cortes):
    """Rótulo leigo pelas medianas do grupo contra os tercis nacionais de 2024 (auditável: mostra as medianas ao lado)."""
    porte = ["Porte pequeno", "Porte médio", "Porte grande"][tercil(perfil["uc"], cortes["uc"])]
    rede = ["rede curta", "rede média", "rede extensa"][tercil(perfil["km_mt"], cortes["km_mt"])]
    dens = ["baixa densidade", "densidade média", "alta densidade"][tercil(perfil["uc_por_km2"], cortes["uc_por_km2"])]
    rur = ["predominantemente urbano", "misto urbano/rural", "predominantemente rural"][tercil(perfil["pct_uc_rural"], cortes["pct_uc_rural"])]
    return f"{porte} · {rede} · {dens} · {rur}"


def pct_rank(vals, v):
    a = np.sort(np.asarray(vals, dtype=float))
    return float(np.searchsorted(a, v, side="right")) / len(a)


def chave_excelencia(x, campo="escore"):
    """Menor escore, depois distância ao centro; identidade resolve empate exato.
    DIST e CONJ textual reproduzem a ordenação original de base por (DIST, CONJ, ANO).
    Não usar o escore arredondado da publicação para classificar.
    """
    b = x["b"]
    return (x[campo], b["dc"], b["dist"], str(b["c"]))


def resumo(vals):
    v = [x for x in vals if fin(x)]
    if not v:
        return None
    q = np.percentile(v, [25, 50, 75])
    return dict(n=len(v), p25=round(float(q[0]), 4), mediana=round(float(q[1]), 4), p75=round(float(q[2]), 4))


def rodar(dados=DADOS, saida=None):
    saida = saida or dados / "clusters"
    linhas, alertas, nomes = carregar(dados)
    base = []
    for (d, c, a), r in sorted(linhas.items()):
        al = alertas.get((d, c, a), [])
        ctx, mctx, des, mdes = elegibilidade(r, al)
        base.append(dict(dist=d, c=c, ano=a, n=r.get("n"), r=r, alertas=al, ctx=ctx, mctx=mctx, des=des, mdes=mdes))
    ref = [b for b in base if b["ano"] == ANO_REF and b["ctx"]]
    X = matriz([b["r"] for b in ref])
    med, iqr = escala_robusta(X)
    Z = (X - med) / iqr
    k, tabela_k = escolher_k(Z, [b["dist"] for b in ref])
    km = KMeans(n_clusters=k, n_init=N_INIT, random_state=SEMENTE).fit(Z)
    dist_treino = np.min(km.transform(Z), axis=1)
    corte_atip = float(np.percentile(dist_treino, P_ATIPICO))
    # reordena os grupos por porte (mediana de uc) para rótulos estáveis e legíveis: C1 = menor porte
    ordem = np.argsort([np.median([b["r"]["uc"] for b, l in zip(ref, km.labels_) if l == g]) for g in range(k)])
    novo = {int(g): i + 1 for i, g in enumerate(ordem)}
    # atribuição de todos os anos com o escalonamento e os centros de 2024
    for b in base:
        if not b["ctx"]:
            b["cl"], b["dc"] = None, None
            continue
        z = (matriz([b["r"]]) - med) / iqr
        dd = km.transform(z)[0]
        g = int(np.argmin(dd))
        b["dc"] = round(float(dd[g]), 4)
        b["cl"] = novo[g] if dd[g] <= corte_atip else 0       # 0 = atípico (sem grupo)
    cortes = {f: np.percentile([b["r"][f] for b in ref], [100 / 3, 200 / 3]).tolist() for f, _ in FEATURES}
    # perfis por grupo (2024 e 2025)
    grupos = []
    for g in range(0, k + 1):
        mem24 = [b for b in base if b["ano"] == ANO_REF and b.get("cl") == g]
        if not mem24:
            continue
        perfil_med = {f: float(np.median([b["r"][f] for b in mem24])) for f, _ in FEATURES}
        grupos.append(dict(id=g, rotulo="Atípicos (sem grupo homogêneo)" if g == 0 else rotulo(perfil_med, cortes),
                           conjuntos_2024=len(mem24), distribuidoras_2024=len({b["dist"] for b in mem24}),
                           perfil={a: {f: resumo([b["r"].get(f) for b in base if b["ano"] == a and b.get("cl") == g and (f in PERFIL or b["des"])]) for f in PERFIL + ["dec", "fec", "ld", "lf"]} for a in ANOS},
                           desfecho={a: dict(dec_lim=resumo([b["r"]["dec"] / b["r"]["ld"] for b in base if b["ano"] == a and b.get("cl") == g and b["des"]]),
                                             fec_lim=resumo([b["r"]["fec"] / b["r"]["lf"] for b in base if b["ano"] == a and b.get("cl") == g and b["des"]])) for a in ANOS}))
    idx = {(b["dist"], b["c"], b["ano"]): b for b in base}

    def razoes(b):
        return b["r"]["dec"] / b["r"]["ld"], b["r"]["fec"] / b["r"]["lf"]

    # ---------------- excelência 2025 (NUC-41)
    excelencia, destaques = {}, []
    CRIT = ("12 meses de DEC e FEC e limites publicados em 2024 e 2025; abaixo do limite de DEC e de FEC nos dois anos; identidade contínua "
            "(sem alerta de variação cadastral de UC/km MT nem consumidores ANEEL × BDGD divergentes em 2025); escore = média dos percentis "
            "no grupo de DEC/limite e FEC/limite em 2024 e em 2025 (desempenho sustentado, não um ano isolado); empate: menor distância ao centro. "
            "Valores oficiais não são descartados por parecerem improváveis; DEC/FEC oficial igual a zero é sinalizado.")
    for g in range(1, k + 1):
        elig = {a: [b for b in base if b["ano"] == a and b.get("cl") == g and b["des"]] for a in (2024, 2025)}
        refs = {a: ([razoes(b)[0] for b in elig[a]], [razoes(b)[1] for b in elig[a]]) for a in (2024, 2025)}
        cand = []
        for b in elig[2025]:
            b24 = idx.get((b["dist"], b["c"], 2024))
            if not b24 or not b24["des"] or b24.get("cl") is None:
                continue
            if any(x.startswith("variacao_cadastral") or x == "consumidores_divergentes" for x in b["alertas"]):
                continue
            r25, r24 = razoes(b), razoes(b24)
            if max(r25) <= 1 and max(r24) <= 1:
                p = [pct_rank(refs[2025][0], r25[0]), pct_rank(refs[2025][1], r25[1]), pct_rank(refs[2024][0], r24[0]), pct_rank(refs[2024][1], r24[1])]
                cand.append(dict(b=b, b24=b24, escore=sum(p) / 4, escore_2025=(p[0] + p[1]) / 2, pcts=p))
        if len(elig[2025]) < MIN_EXCELENCIA or not cand:
            excelencia[g] = dict(validada=False, motivo=f"{len(elig[2025])} conjuntos elegíveis em 2025 no grupo; {len(cand)} com 12 meses, limites e abaixo dos limites nos dois anos" + ("" if len(elig[2025]) >= MIN_EXCELENCIA else f" (mínimo {MIN_EXCELENCIA})"))
            continue
        ordem = sorted(cand, key=chave_excelencia)
        e = ordem[0]; b = e["b"]
        alt_2025 = sorted(cand, key=lambda x: chave_excelencia(x, "escore_2025"))[0]["b"]
        com_uc = [x for x in ordem if (x["b"]["r"].get("uc") or 0) >= 1000]
        alt_uc = com_uc[0]["b"] if com_uc else None
        zero = [k_ for k_ in ("dec", "fec") if b["r"][k_] == 0 or e["b24"]["r"][k_] == 0]
        nz = [x for x in ordem if min(x["b"]["r"]["dec"], x["b"]["r"]["fec"], x["b24"]["r"]["dec"], x["b24"]["r"]["fec"]) > 0]
        alt_nz = nz[0]["b"] if nz else None
        r25e, r24e = razoes(b), razoes(e["b24"])
        piora = [nome for j, nome in ((0, "DEC"), (1, "FEC")) if r24e[j] > 0 and r25e[j] > 2 * r24e[j]]
        excelencia[g] = dict(
            validada=True, dist=b["dist"], c=b["c"], n=b["n"], ano=2025, dec=b["r"]["dec"], fec=b["r"]["fec"], ld=b["r"]["ld"], lf=b["r"]["lf"],
            dec_2024=e["b24"]["r"]["dec"], fec_2024=e["b24"]["r"]["fec"], uc=b["r"].get("uc"), escore=round(e["escore"], 4),
            pct_dec_lim=round(e["pcts"][0], 4), pct_fec_lim=round(e["pcts"][1], 4), pct_dec_lim_2024=round(e["pcts"][2], 4), pct_fec_lim_2024=round(e["pcts"][3], 4),
            elegiveis=len(elig[2025]), candidatos=len(cand), criterio=CRIT,
            alerta=("valor oficial de " + " e ".join(x.upper() for x in zero) + " igual a zero em 2024 ou 2025") if zero else None,
            alerta_piora=("÷ limite de " + " e ".join(piora) + " mais que dobrou de 2024 para 2025, embora abaixo do limite nos dois anos") if piora else None,
            top3=[dict(dist=x["b"]["dist"], c=x["b"]["c"], n=x["b"]["n"], escore=round(x["escore"], 4), uc=x["b"]["r"].get("uc")) for x in ordem[:3]],
            sensibilidade=dict(
                so_2025=dict(dist=alt_2025["dist"], c=alt_2025["c"], n=alt_2025["n"], mesma=(alt_2025["dist"], alt_2025["c"]) == (b["dist"], b["c"])),
                sem_valor_oficial_zero=(dict(dist=alt_nz["dist"], c=alt_nz["c"], n=alt_nz["n"], mesma=(alt_nz["dist"], alt_nz["c"]) == (b["dist"], b["c"])) if alt_nz else None),
                sem_conjuntos_abaixo_de_1000_uc=(dict(dist=alt_uc["dist"], c=alt_uc["c"], n=alt_uc["n"], mesma=(alt_uc["dist"], alt_uc["c"]) == (b["dist"], b["c"])) if alt_uc else None)))
        elig = elig[2025]
        # destaques reais por empresa × grupo: melhor DEC/limite e melhor FEC/limite da própria empresa no grupo (2025)
        por_emp = defaultdict(list)
        for b in elig:
            por_emp[b["dist"]].append(b)
        for d, bs in por_emp.items():
            for nome, j in (("dec_lim", 0), ("fec_lim", 1)):
                m = min(bs, key=lambda b: razoes(b)[j])
                destaques.append(dict(cl=g, dist=d, medida=nome, c=m["c"], n=m["n"], valor=round(razoes(m)[j], 4), conjuntos_da_empresa_no_grupo=len(bs)))

    # ---------------- evolução 2024 → 2025 (NUC-42)
    por_g24 = defaultdict(list)
    for b in base:
        if b["ano"] == 2024 and b.get("cl"):
            b25 = idx.get((b["dist"], b["c"], 2025))
            ok = b["des"] and b25 and b25["des"] and b25["ctx"] and not any(x.startswith("variacao_cadastral") or x == "consumidores_divergentes" for x in b25["alertas"])
            if ok:
                (d24, f24), (d25, f25) = razoes(b), razoes(b25)
                por_g24[b["cl"]].append(dict(b=b, b25=b25, dd=d25 - d24, df=f25 - f24, d24=d24, f24=f24))
    evol_cand = {}
    for g, xs in por_g24.items():
        md, mf = np.median([x["dd"] for x in xs]), np.median([x["df"] for x in xs])
        p90d, p90f = np.percentile([x["d24"] for x in xs], 90), np.percentile([x["f24"] for x in xs], 90)
        for x in xs:
            hist = [idx.get((x["b"]["dist"], x["b"]["c"], a)) for a in (2022, 2023)]
            hist = [razoes(h) for h in hist if h and h["des"]]
            x["hist"] = (float(np.mean([h[0] for h in hist])), float(np.mean([h[1] for h in hist]))) if hist else None
            x["rtm"] = bool(x["hist"] and (x["d24"] > RTM_FATOR * x["hist"][0] or x["f24"] > RTM_FATOR * x["hist"][1]))
            x["melhora_dec"] = x["dd"] < md and x["dd"] < 0
            x["melhora_fec"] = x["df"] < mf and x["df"] < 0
            x["extremo_2024"] = x["d24"] > p90d or x["f24"] > p90f
        evol_cand[g] = [x for x in xs if (x["melhora_dec"] or x["melhora_fec"]) and not x["extremo_2024"]]
    Zall = {}
    for b in base:
        if b["ano"] == 2024 and b["ctx"]:
            Zall[(b["dist"], b["c"])] = ((matriz([b["r"]]) - med) / iqr)[0]
    evolucao = {}
    for b in base:
        if b["ano"] != 2024 or not b.get("cl"):
            continue
        za = Zall[(b["dist"], b["c"])]
        cs = [x for x in evol_cand.get(b["cl"], []) if (x["b"]["dist"], x["b"]["c"]) != (b["dist"], b["c"])]
        if not cs:
            continue
        def chave(x):
            ambos = x["melhora_dec"] and x["melhora_fec"]
            return (1 if x["rtm"] else 0, 0 if ambos else 1, 0 if x["b"]["dist"] != b["dist"] else 1, float(np.linalg.norm(Zall[(x["b"]["dist"], x["b"]["c"])] - za)))
        top = sorted(cs, key=chave)[:5]
        evolucao[f"{b['dist']}:{b['c']}"] = [dict(dist=x["b"]["dist"], c=x["b"]["c"], n=x["b"]["n"], dist_contexto=round(chave(x)[3], 4),
                                                  alerta_regressao_media=x["rtm"], dec_lim_2022_2023=round(x["hist"][0], 4) if x["hist"] else None,
                                                  dec_lim_2024=round(x["d24"], 4), dec_lim_2025=round(x["d24"] + x["dd"], 4),
                                                  melhora="DEC e FEC" if x["melhora_dec"] and x["melhora_fec"] else "só DEC" if x["melhora_dec"] else "só FEC",
                                                  mesma_empresa=x["b"]["dist"] == b["dist"]) for x in top]
    # infraestrutura e desfecho por conjunto e ano (para A×B, gráfico e tabela): compacto, colunar
    campos = ["dist", "c", "ano", "cl", "dc", "ctx", "des", "dec", "fec", "ld", "lf"] + PERFIL + [x for x in INFRA_DELTA if x not in PERFIL] + ["alertas", "motivo"]
    rows = []
    for b in base:
        r = b["r"]
        rows.append([b["dist"], b["c"], b["ano"], b.get("cl"), b.get("dc"), b["ctx"], b["des"], r.get("dec"), r.get("fec"), r.get("ld"), r.get("lf")]
                    + [r.get(f) for f in PERFIL] + [r.get(f) for f in INFRA_DELTA if f not in PERFIL]
                    + [b["alertas"], "; ".join(x for x in (b["mctx"], b["mdes"]) if x)])
    nomes_c = {(b["dist"], b["c"]): b["n"] for b in base}
    saida.mkdir(parents=True, exist_ok=True)
    cont = Counter((b["ano"], "ctx" if b["ctx"] else "sem_ctx", "des" if b["des"] else "sem_des") for b in base)
    excl = Counter((b["ano"], m) for b in base for m in (b["mctx"].split("; ") if b["mctx"] else []) + (b["mdes"].split("; ") if b["mdes"] else []))
    produto = dict(
        versao=VERSAO, ano_referencia=ANO_REF, anos=list(ANOS), estado="DERIVADO_EXPLORATORIO",
        metodo=dict(features=[f for f, _ in FEATURES], transformacoes=dict(FEATURES), escala=dict(mediana=med.round(6).tolist(), iqr=iqr.round(6).tolist()),
                    algoritmo="k-means (scikit-learn)", k=k, semente=SEMENTE, n_init=N_INIT, bootstrap=N_BOOT, ari_min=ARI_MIN, ari_p10_min=ARI_P10_MIN, min_conjuntos=MIN_CONJ,
                    min_distribuidoras=MIN_DIST, percentil_atipico=P_ATIPICO, corte_atipico=round(corte_atip, 4), selecao_k=tabela_k,
                    nota="DEC, FEC e limites não entram na formação dos grupos; eixos do gráfico não alteram os grupos. Grupos treinados em 2024 e atribuídos aos demais anos com o mesmo escalonamento."),
        cobertura={str(a): dict(conjuntos=sum(v for (aa, _, _), v in cont.items() if aa == a), contexto=sum(v for (aa, c, _), v in cont.items() if aa == a and c == "ctx"),
                                desfecho=sum(v for (aa, _, dd), v in cont.items() if aa == a and dd == "des"),
                                ambos=cont.get((a, "ctx", "des"), 0), exclusoes={m: v for (aa, m), v in excl.items() if aa == a}) for a in ANOS},
        grupos=grupos, excelencia={str(g): v for g, v in excelencia.items()}, destaques=destaques,
        arquivos=dict(conjuntos="conjuntos.json", evolucao="evolucao.json"),
        regras_evolucao="grupo de 2024 fixado; 12 meses e limites em 2024 e 2025; sem alerta de variação cadastral (UC/km MT > 30%) nem consumidores divergentes em 2025; "
                        "melhora = queda de DEC/limite (ou FEC/limite) maior que a variação mediana do grupo; exclui ponto de partida no decil pior do grupo em 2024 (regressão à média); "
                        "B real ordenado por: sem sinal de regressão à média (2024 até 1,2 × a média 2022–2023 do próprio B), melhora nos dois indicadores, outra distribuidora, "
                        "menor distância de contexto em 2024. Mudança de infraestrutura observada não é prova de causa.")
    docs = {"clusters.json": produto,
            "conjuntos.json": dict(versao=VERSAO, campos=campos, linhas=rows, nomes={f"{d}:{c}": n for (d, c), n in nomes_c.items()}),
            "evolucao.json": dict(versao=VERSAO, regras=produto["regras_evolucao"], candidatos=evolucao)}
    man = dict(versao=VERSAO, arquivos=[])
    txt = ""
    for nome, doc in docs.items():
        t = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
        (saida / nome).write_text(t, encoding="utf-8")
        man["arquivos"].append(dict(caminho=nome, bytes=len(t.encode()), sha256=hashlib.sha256(t.encode()).hexdigest()))
        txt += t
    (saida / "manifesto.json").write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(dict(k=k, grupos=[(g["id"], g["rotulo"], g["conjuntos_2024"]) for g in grupos], bytes=len(txt), evolucao=len(evolucao),
                          excelencia=sum(1 for v in excelencia.values() if v["validada"])), ensure_ascii=False))
    return produto


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dados", default=str(DADOS))
    ap.add_argument("--saida", default=None)
    a = ap.parse_args()
    rodar(Path(a.dados), Path(a.saida) if a.saida else None)

"""Validação científica reprodutível dos grupos de contexto DEC/FEC (NUC-39, 40, 41, 42 e 45).

Independente do pipeline de publicação: relê os arquivos BRUTOS da ANEEL (Parquet de indicadores e CSV de limites, com SHA-256)
e os produtos versionados em web/public/data/confiabilidade, e mede:

  V1  reconciliação DEC/FEC anual (soma dos 12 meses), limites, meses apurados e identidade (agente, nome) contra a ANEEL;
  V2  exclusões por motivo e por distribuidora; caso Elektro 2025 (FEC sem um mês);
  V3  reprodução exata do k-means (transformações, escala robusta, semente, seleção de k);
  V4  estabilidade: reamostragem (bootstrap e subamostra 80%), sementes, features, escala, k vizinhos, ano de treino,
      distribuidora e grupo econômico deixados de fora; estabilidade por grupo (Jaccard de Hennig) e transições entre anos;
  V5  distância aos centros, fronteira entre grupos (margem) e atípicos;
  V6  risco cadastral 2024→2025 (variação de UC/km MT, nome, agente, códigos novos/extintos);
  V7  referências de excelência (inclui o zero oficial do grupo 5) e de evolução (período, identidade, infraestrutura, regressão à média).

Não altera nenhum produto publicado. Saída: docs/CONFIABILIDADE/validacao/{resultados.json, *.csv}.
Uso: python -m confiabilidade.validacao_clusters [--B 200]   (ambiente .venv-motor: numpy, scipy, scikit-learn, duckdb)
"""
import argparse
import csv
import hashlib
import json
import math
import os
from collections import Counter, defaultdict
from pathlib import Path

import duckdb
import numpy as np
from scipy.optimize import linear_sum_assignment
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_rand_score, silhouette_samples, silhouette_score

from . import clusters as CL

RAIZ = Path(__file__).resolve().parents[1]
DADOS = CL.DADOS
BRUTO = Path(os.environ.get("CONF_TRABALHO", "D:/NUCLEO_BDGD_2025/confiabilidade")) / "aneel_raw"
SAIDA = RAIZ / "docs" / "CONFIABILIDADE" / "validacao"
TOL = 0.011          # arredondamento de 2 casas da ANEEL na soma de 12 meses
SEM = CL.SEMENTE
AGENTES_DIF = set()


def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def q(v, ps=(10, 50, 90)):
    v = [x for x in v if x is not None and math.isfinite(x)]
    return {f"p{p}": round(float(np.percentile(v, p)), 4) for p in ps} | {"n": len(v)} if v else {"n": 0}


def gravar_csv(nome, cab, linhas):
    with open(SAIDA / nome, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cab)
        w.writerows(linhas)


def casar(ref, outro, k):
    """Rótulos de `outro` renomeados para casar com `ref` (Hungarian sobre a matriz de confusão)."""
    m = np.zeros((k, k))
    for a, b in zip(ref, outro):
        if 0 <= a < k and 0 <= b < k:
            m[a, b] += 1
    r, c = linear_sum_assignment(-m)
    mapa = {int(cc): int(rr) for rr, cc in zip(r, c)}
    return np.array([mapa.get(int(b), -1) for b in outro])


# ------------------------------------------------------------------ V1 ANEEL bruto
def aneel_bruto():
    ind = BRUTO / "indicadores-continuidade-coletivos-2020-2029.parquet"
    lim = BRUTO / "indicadores-continuidade-coletivos-limite.csv"
    con = duckdb.connect()
    con.execute("SET memory_limit='2GB'; SET threads=4")
    mens = con.execute(f"""SELECT IdeConjUndConsumidoras::BIGINT c, AnoIndice::INT ano, SigIndicador ind, NumPeriodoIndice::INT mes,
            max(VlrIndiceEnviado) v, count(DISTINCT VlrIndiceEnviado) nv, any_value(trim(SigAgente)) ag, any_value(trim(DscConjUndConsumidoras)) nome
        FROM read_parquet('{ind.as_posix()}') WHERE AnoIndice BETWEEN 2022 AND 2025 AND SigIndicador IN ('DEC','FEC','NumCon')
        GROUP BY ALL""").fetchall()
    anual = defaultdict(lambda: dict(dec=0.0, fec=0.0, md=0, mf=0, mdec=[], mfec=[], conflito=0, agentes=set(), nomes=set(), numcon=[]))
    for c, ano, i, mes, v, nv, ag, nome in mens:
        a = anual[(int(c), int(ano))]
        a["conflito"] += nv > 1
        a["agentes"].add(ag); a["nomes"].add(nome)
        if v is None:
            continue
        if i == "DEC":
            a["dec"] += v; a["md"] += 1; a["mdec"].append((mes, v))
        elif i == "FEC":
            a["fec"] += v; a["mf"] += 1; a["mfec"].append((mes, v))
        else:
            a["numcon"].append(v)
    L = f"read_csv('{lim.as_posix()}', delim=';', header=true, all_varchar=true, quote='\"')"
    lims = {(int(c), int(a), i): float(v) for c, a, i, v in con.execute(
        f"SELECT IdeConjUndConsumidoras::BIGINT, AnoLimiteQualidade::INT, SigIndicador, replace(VlrLimite, ',', '.')::DOUBLE FROM {L} "
        f"WHERE AnoLimiteQualidade::INT BETWEEN 2022 AND 2025 AND SigIndicador IN ('DEC','FEC')").fetchall()}
    gerado = str(con.execute(f"SELECT max(DatGeracaoConjuntoDados) FROM read_parquet('{ind.as_posix()}')").fetchone()[0])
    return anual, lims, dict(indicadores=dict(arquivo=ind.name, bytes=ind.stat().st_size, sha256=sha256(ind)),
                             limites=dict(arquivo=lim.name, bytes=lim.stat().st_size, sha256=sha256(lim)),
                             baixado_em=(BRUTO / "BAIXADO_EM.txt").read_text(encoding="utf-8").strip() if (BRUTO / "BAIXADO_EM.txt").exists() else None,
                             gerado_pela_aneel_em=gerado)


def v1_reconciliacao(base, nac, anual, lims, indice):
    ag_dist = {d["dist"]: d.get("agente_aneel") for d in indice["distribuidoras"]}
    por_ano = defaultdict(Counter)
    difs, falhas = [], []
    for b in base:
        a, r = b["ano"], b["r"]
        x = anual.get((int(b["c"]), a))
        cont = por_ano[a]
        cont["linhas"] += 1
        if not x:
            cont["sem_aneel"] += 1; falhas.append([a, b["dist"], b["c"], "conjunto-ano ausente no bruto", "", ""]); continue
        cont["conflito_mensal"] += x["conflito"] > 0
        for k, kk, mk in (("dec", "dec", "md"), ("fec", "fec", "mf")):
            pub = r.get(k)
            calc = round(x[kk], 2) if x[mk] else None
            if pub is None and calc is None:
                cont[f"{k}_ambos_nd"] += 1; continue
            if pub is None or calc is None or abs(pub - calc) > TOL:
                cont[f"{k}_diverge"] += 1
                falhas.append([a, b["dist"], b["c"], f"{k.upper()} publicado {pub} × bruto {calc}", x[mk], ""])
            else:
                cont[f"{k}_ok"] += 1; difs.append(abs(pub - calc))
        for k, mk in (("meses_dec", "md"), ("meses_fec", "mf")):
            if nac.get((b["dist"], b["c"], a), {}).get(k) != x[mk]:
                cont[f"{k}_diverge"] += 1; falhas.append([a, b["dist"], b["c"], f"{k} publicado {nac.get((b['dist'], b['c'], a), {}).get(k)} × bruto {x[mk]}", "", ""])
        for k, i in (("ld", "DEC"), ("lf", "FEC")):
            lb, lp = lims.get((int(b["c"]), a, i)), r.get(k)
            if lb is None and lp is None:
                cont[f"{k}_ambos_nd"] += 1
            elif lb is None or lp is None or abs(lb - lp) > 1e-9:
                cont[f"{k}_diverge"] += 1; falhas.append([a, b["dist"], b["c"], f"limite {i} publicado {lp} × bruto {lb}", "", ""])
            else:
                cont[f"{k}_ok"] += 1
        if ag_dist.get(b["dist"]) and ag_dist[b["dist"]] not in x["agentes"]:
            cont["agente_diferente"] += 1
            AGENTES_DIF.add((a, b["dist"], ag_dist[b["dist"]], "|".join(sorted(x["agentes"]))))
        if len(x["agentes"]) > 1:
            cont["varios_agentes"] += 1
    gravar_csv("v1_divergencias.csv", ["ano", "dist", "conjunto", "divergencia", "meses_bruto", "obs"], falhas)
    return dict(agentes_diferentes_do_indice=sorted(AGENTES_DIF), tolerancia=TOL, por_ano={str(a): dict(c) for a, c in sorted(por_ano.items())}, max_dif_abs=round(max(difs), 4) if difs else None,
                divergencias=len(falhas))


# ------------------------------------------------------------------ V2 exclusões
def v2_exclusoes(base, indice, anual):
    nomes = {d["dist"]: d["nome"] for d in indice["distribuidoras"]}
    motivos = defaultdict(Counter)
    por_dist = defaultdict(lambda: Counter())
    for b in base:
        a = b["ano"]
        for m in [x for x in (b["mctx"] + "; " + b["mdes"]).split("; ") if x]:
            motivos[a][m] += 1
        if a == 2025:
            c = por_dist[b["dist"]]
            c["total"] += 1
            c["grupo_1a5"] += bool(b.get("cl"))
            c["atipico"] += b.get("cl") == 0
            c["sem_contexto"] += not b["ctx"]
            c["desfecho_incompleto"] += not b["des"]
            c["elegivel"] += bool(b.get("cl")) and b["des"]
    linhas = []
    for d, c in sorted(por_dist.items(), key=lambda kv: kv[1]["elegivel"] / kv[1]["total"]):
        linhas.append([d, nomes.get(d, ""), c["total"], c["elegivel"], round(c["elegivel"] / c["total"], 4), c["grupo_1a5"], c["atipico"], c["sem_contexto"], c["desfecho_incompleto"]])
    gravar_csv("v2_elegibilidade_por_distribuidora_2025.csv", ["dist", "distribuidora", "conjuntos", "elegiveis", "fracao", "grupo_1a5", "atipicos", "sem_contexto", "desfecho_incompleto"], linhas)
    baixa = [dict(dist=l[0], nome=l[1], conjuntos=l[2], elegiveis=l[3], fracao=l[4], atipicos=l[6], sem_contexto=l[7], desfecho_incompleto=l[8]) for l in linhas if l[4] < 0.7 and l[2] >= 5]
    # Elektro: localizar pelo nome no índice; meses de FEC 2025 no BRUTO
    elk = [d for d in indice["distribuidoras"] if "elektro" in d["nome"].lower()]
    eldet = None
    if elk:
        d = elk[0]["dist"]
        bs = [b for b in base if b["dist"] == d and b["ano"] == 2025]
        meses_fec = Counter(tuple(sorted(m for m, _ in anual[(int(b["c"]), 2025)]["mfec"])) for b in bs if (int(b["c"]), 2025) in anual)
        faltantes = Counter(m for b in bs if (int(b["c"]), 2025) in anual for m in range(1, 13) if m not in {mm for mm, _ in anual[(int(b["c"]), 2025)]["mfec"]})
        eldet = dict(dist=d, nome=elk[0]["nome"], conjuntos_2025=len(bs), desfecho_completo=sum(b["des"] for b in bs),
                     com_grupo=sum(bool(b.get("cl")) for b in bs), meses_fec_faltantes=dict(faltantes), padroes_meses_fec=len(meses_fec),
                     motivos=Counter(b["mdes"] for b in bs), em_ranking_ou_referencia=None)
    return dict(motivos_por_ano={str(a): dict(c.most_common()) for a, c in sorted(motivos.items())}, distribuidoras_abaixo_70pct_2025=baixa, elektro_2025=eldet)


# ------------------------------------------------------------------ V3/V4 k-means
def ajustar(Z, k=None, seed=SEM, n_init=CL.N_INIT):
    return KMeans(n_clusters=k or 5, n_init=n_init, random_state=seed).fit(Z)


def v3_v4(base, publ_cl, B):
    ref = [b for b in base if b["ano"] == CL.ANO_REF and b["ctx"]]
    X = CL.matriz([b["r"] for b in ref])
    med, iqr = CL.escala_robusta(X)
    Z = (X - med) / iqr
    dists = np.array([b["dist"] for b in ref])
    k, tabela_k = CL.escolher_k(Z, dists.tolist())
    km = ajustar(Z, k)
    lab = km.labels_
    # reprodução: mesma ordenação por mediana de UC e mesmo corte de atípicos do pipeline
    dtr = np.min(km.transform(Z), axis=1)
    corte = float(np.percentile(dtr, CL.P_ATIPICO))
    ordem = np.argsort([np.median([b["r"]["uc"] for b, l in zip(ref, lab) if l == g]) for g in range(k)])
    novo = {int(g): i + 1 for i, g in enumerate(ordem)}
    iguais = total = 0
    for b in base:
        if not b["ctx"]:
            continue
        z = (CL.matriz([b["r"]]) - med) / iqr
        dd = km.transform(z)[0]
        g = int(np.argmin(dd))
        cl = novo[g] if dd[g] <= corte else 0
        total += 1
        iguais += cl == publ_cl.get((b["dist"], b["c"], b["ano"]))
    rep = dict(k_escolhido=k, k_publicado=None, atribuicoes_comparadas=total, atribuicoes_identicas=iguais, corte_atipico=round(corte, 4), tabela_k=tabela_k)
    rng = np.random.default_rng(SEM)
    n = len(Z)
    est = {}
    # bootstrap e subamostragem: ARI global e Jaccard por grupo (Hennig 2007), avaliado nos pontos amostrados
    def jaccard_por_grupo(idx, lb):
        out = []
        for g in range(k):
            A = set(np.flatnonzero(lab == g)) & set(idx.tolist())
            melhor = 0.0
            for h in range(k):
                Bh = set(idx[lb == h].tolist())
                if A or Bh:
                    melhor = max(melhor, len(A & Bh) / len(A | Bh))
            out.append(melhor)
        return out
    for nome, repor, frac in (("bootstrap", True, 1.0), ("subamostra_80", False, 0.8)):
        aris, jac = [], []
        for b in range(B):
            idx = rng.choice(n, size=int(n * frac), replace=repor)
            kb = KMeans(n_clusters=k, n_init=5, random_state=SEM + 1000 + b).fit(Z[idx])
            aris.append(adjusted_rand_score(lab, kb.predict(Z)))
            jac.append(jaccard_por_grupo(np.unique(idx), kb.predict(Z[np.unique(idx)])))
        jac = np.array(jac)
        est[nome] = dict(reamostras=B, ari=q(aris, (5, 10, 50, 90)), jaccard_por_grupo={str(novo[g]): q(jac[:, g].tolist(), (10, 50)) for g in range(k)})
    est["sementes"] = q([adjusted_rand_score(lab, ajustar(Z, k, seed=s).labels_) for s in range(1, 21)], (0, 10, 50))
    # variações de especificação, sempre comparadas com a partição publicada dos MESMOS conjuntos de 2024
    variantes = {}
    for j, (f, _) in enumerate(CL.FEATURES):
        Zj = np.delete(Z, j, axis=1)
        variantes[f"sem_{f}"] = round(adjusted_rand_score(lab, ajustar(Zj, k).labels_), 4)
    Zs = (X - X.mean(0)) / X.std(0)
    variantes["escala_padrao_media_dp"] = round(adjusted_rand_score(lab, ajustar(Zs, k).labels_), 4)
    extra = np.array([[math.log1p(max(float(b["r"].get("km_mt_por_alim") or 0), 0))] for b in ref])
    ok_extra = np.isfinite(extra[:, 0])
    Ze = np.column_stack([Z, (extra[:, 0] - np.median(extra[ok_extra])) / max(1e-9, np.subtract(*np.percentile(extra[ok_extra], [75, 25])))])
    variantes["mais_km_mt_por_alim"] = round(adjusted_rand_score(lab, ajustar(Ze, k).labels_), 4)
    for kk in (k - 1, k + 1):
        variantes[f"k_{kk}"] = round(adjusted_rand_score(lab, ajustar(Z, kk).labels_), 4)
    est["especificacao"] = variantes
    # ano de treino: k-means independente em cada ano × atribuição publicada (centros fixos de 2024) no mesmo ano
    por_ano = {}
    for a in CL.ANOS:
        sel = [b for b in base if b["ano"] == a and b["ctx"]]
        Xa = (CL.matriz([b["r"] for b in sel]) - med) / iqr
        la = ajustar(Xa, k).labels_
        fixo = np.argmin(km.transform(Xa), axis=1)
        por_ano[str(a)] = dict(conjuntos=len(sel), ari_treino_proprio_vs_centros_2024=round(adjusted_rand_score(fixo, la), 4))
    est["ano_de_treino"] = por_ano
    # transições do mesmo conjunto entre anos consecutivos (centros fixos; atípico = 0)
    trans = {}
    for a0, a1 in ((2022, 2023), (2023, 2024), (2024, 2025)):
        pares = [(publ_cl.get((b["dist"], b["c"], a0)), publ_cl.get((b["dist"], b["c"], a1))) for b in base if b["ano"] == a0]
        pares = [(x, y) for x, y in pares if x is not None and y is not None]
        mudou = sum(x != y for x, y in pares)
        trans[f"{a0}->{a1}"] = dict(pares=len(pares), mudou=mudou, fracao_mudou=round(mudou / len(pares), 4) if pares else None,
                                    matriz={f"{x}->{y}": v for (x, y), v in sorted(Counter(pares).items()) if x != y})
    est["transicoes"] = trans
    # distribuidora / grupo econômico deixados de fora (os 12 maiores em 2024)
    def fora(chaves, rot):
        res = []
        for ch in chaves:
            m = rot != ch
            kb = ajustar(Z[m], k)
            pred = kb.predict(Z)
            casado = casar(lab, pred, k)
            res.append(dict(fora=ch if not isinstance(ch, np.generic) else ch.item(), conjuntos=int((~m).sum()), ari_todos=round(adjusted_rand_score(lab, pred), 4),
                            concordancia_dos_excluidos=round(float((casado[~m] == lab[~m]).mean()), 4)))
        return res
    top = [d for d, _ in Counter(dists.tolist()).most_common(12)]
    est["distribuidora_fora"] = fora(top, dists)
    gecon = np.array([b.get("grupo_econ") or f"d{b['dist']}" for b in ref])
    est["grupo_economico_fora"] = fora([g for g, _ in Counter(gecon.tolist()).most_common(8)], gecon)
    # V5 distâncias, margem de fronteira e silhueta por grupo
    D = km.transform(Z)
    s2 = np.sort(D, axis=1)
    margem = (s2[:, 1] - s2[:, 0]) / np.maximum(s2[:, 0], 1e-9)
    sil = silhouette_samples(Z, lab)
    dist_g = {}
    for g in range(k):
        m = lab == g
        dist_g[str(novo[g])] = dict(conjuntos=int(m.sum()), distribuidoras=int(len(set(dists[m]))), dist_centro=q(s2[m, 0].tolist(), (50, 90, 100)),
                                    fronteira_margem_menor_10pct=round(float((margem[m] < 0.10).mean()), 4), silhueta_media=round(float(sil[m].mean()), 4),
                                    silhueta_negativa=round(float((sil < 0)[m].mean()), 4))
    v5 = dict(silhueta_global=round(float(silhouette_score(Z, lab)), 4), fronteira_margem_menor_10pct=round(float((margem < 0.10).mean()), 4), por_grupo=dist_g,
              corte_atipico=round(corte, 4))
    return rep, est, v5, (med, iqr, km, novo, corte)


def v5_atipicos(base, indice):
    nomes = {d["dist"]: d["nome"] for d in indice["distribuidoras"]}
    out = {}
    for a in CL.ANOS:
        at = [b for b in base if b["ano"] == a and b.get("cl") == 0]
        tot = [b for b in base if b["ano"] == a and b["ctx"]]
        perf = {f: dict(atipicos=q([b["r"][f] for b in at], (50,)).get("p50"), todos=q([b["r"][f] for b in tot], (50,)).get("p50")) for f, _ in CL.FEATURES}
        out[str(a)] = dict(atipicos=len(at), com_contexto=len(tot), por_distribuidora=[(nomes.get(d, d), n) for d, n in Counter(b["dist"] for b in at).most_common(8)], medianas=perf)
    linhas = [[b["ano"], b["dist"], nomes.get(b["dist"], ""), b["c"], b["n"], b.get("dc")] + [b["r"].get(f) for f, _ in CL.FEATURES] for b in base if b.get("cl") == 0]
    gravar_csv("v5_atipicos.csv", ["ano", "dist", "distribuidora", "conjunto", "nome", "dist_centro"] + [f for f, _ in CL.FEATURES], linhas)
    return out


# ------------------------------------------------------------------ V6 risco cadastral
def v6_cadastral(base, anual, evolucao):
    idx = {(b["dist"], b["c"], b["ano"]): b for b in base}
    rel = lambda a, b: None if not CL.fin(a) or not CL.fin(b) or a == 0 else (b - a) / abs(a)
    vari = []
    for b in base:
        if b["ano"] != 2024:
            continue
        b25 = idx.get((b["dist"], b["c"], 2025))
        if not b25:
            continue
        x24, x25 = anual.get((int(b["c"]), 2024)), anual.get((int(b["c"]), 2025))
        vari.append(dict(dist=b["dist"], c=b["c"], uc=rel(b["r"].get("uc"), b25["r"].get("uc")), km=rel(b["r"].get("km_mt"), b25["r"].get("km_mt")),
                         nome_mudou=bool(x24 and x25 and x24["nomes"] != x25["nomes"]), agente_mudou=bool(x24 and x25 and x24["agentes"] != x25["agentes"]),
                         grupo_mudou=b.get("cl") is not None and b25.get("cl") is not None and b.get("cl") != b25.get("cl")))
    def resumo(vs):
        f = lambda key, t: round(sum(1 for v in vs if v[key] is not None and abs(v[key]) > t) / max(1, len(vs)), 4)
        return dict(pares=len(vs), uc_mais_10pct=f("uc", 0.10), uc_mais_30pct=f("uc", 0.30), km_mt_mais_10pct=f("km", 0.10), km_mt_mais_30pct=f("km", 0.30),
                    nome_mudou=sum(v["nome_mudou"] for v in vs), agente_mudou=sum(v["agente_mudou"] for v in vs), grupo_mudou=sum(v["grupo_mudou"] for v in vs))
    bs = {(int(x["dist"]), str(x["c"])) for v in evolucao.values() for x in v}
    so_b = [v for v in vari if (v["dist"], v["c"]) in bs]
    cods = {a: {c for (c, aa) in anual if aa == a} for a in (2024, 2025)}
    gravar_csv("v6_variacao_cadastral_2024_2025.csv", ["dist", "conjunto", "var_uc", "var_km_mt", "nome_mudou", "agente_mudou", "grupo_mudou"],
               [[v["dist"], v["c"], v["uc"], v["km"], v["nome_mudou"], v["agente_mudou"], v["grupo_mudou"]] for v in vari])
    return dict(todos=resumo(vari), referencias_b_de_evolucao=resumo(so_b), codigos_aneel_so_2024=len(cods[2024] - cods[2025]), codigos_aneel_so_2025=len(cods[2025] - cods[2024]))


# ------------------------------------------------------------------ V7 referências
def v7_referencias(base, prod, evolucao, anual, indice):
    nomes = {d["dist"]: d["nome"] for d in indice["distribuidoras"]}
    idx = {(b["dist"], b["c"], b["ano"]): b for b in base}
    exc = []
    for g, e in sorted(prod["excelencia"].items()):
        if not e.get("validada"):
            exc.append(dict(grupo=g, validada=False, motivo=e.get("motivo"))); continue
        det = {}
        for a in (2024, 2025):
            x = anual.get((int(e["c"]), a), {})
            det[str(a)] = dict(meses_dec=len(x.get("mdec", [])), meses_fec=len(x.get("mfec", [])), meses_dec_zero=sum(1 for _, v in x.get("mdec", []) if v == 0),
                               meses_fec_zero=sum(1 for _, v in x.get("mfec", []) if v == 0), numcon_medio=round(float(np.mean(x["numcon"])), 1) if x.get("numcon") else None,
                               agentes=sorted(x.get("agentes", [])), nomes=sorted(x.get("nomes", [])))
        # sensibilidade: excluindo candidatos com DEC ou FEC oficial = 0 em 2024 ou 2025
        elig = [b for b in base if b["ano"] == 2025 and b.get("cl") == int(g) and b["des"]]
        cand = []
        for b in elig:
            b24 = idx.get((b["dist"], b["c"], 2024))
            if not b24 or not b24["des"] or b24.get("cl") is None or any(x.startswith("variacao_cadastral") or x == "consumidores_divergentes" for x in b["alertas"]):
                continue
            r25 = (b["r"]["dec"] / b["r"]["ld"], b["r"]["fec"] / b["r"]["lf"]); r24 = (b24["r"]["dec"] / b24["r"]["ld"], b24["r"]["fec"] / b24["r"]["lf"])
            if max(r25) <= 1 and max(r24) <= 1:
                cand.append((b, b24))
        sem_zero = [(b, b24) for b, b24 in cand if min(b["r"]["dec"], b["r"]["fec"], b24["r"]["dec"], b24["r"]["fec"]) > 0]
        exc.append(dict(grupo=g, validada=True, dist=e["dist"], distribuidora=nomes.get(e["dist"]), c=e["c"], nome=e["n"], uc=e.get("uc"), dec_2025=e["dec"], fec_2025=e["fec"],
                        dec_2024=e["dec_2024"], fec_2024=e["fec_2024"], alerta=e.get("alerta"), elegiveis=e["elegiveis"], candidatos=e["candidatos"],
                        candidatos_sem_zero_oficial=len(sem_zero), zeros_entre_candidatos=len(cand) - len(sem_zero), bruto=det, sensibilidade=e.get("sensibilidade")))
    # evolução: verificação de cada vínculo A→B (5 por alvo) e do 1º sugerido
    chk = Counter()
    linhas = []
    for chave, bs in evolucao.items():
        da, ca = chave.split(":")
        for pos, x in enumerate(bs):
            b24, b25 = idx.get((x["dist"], str(x["c"]), 2024)), idx.get((x["dist"], str(x["c"]), 2025))
            a24 = idx.get((int(da), ca, 2024))
            r24, r25 = anual.get((int(x["c"]), 2024), {}), anual.get((int(x["c"]), 2025), {})
            ok_periodo = bool(b24 and b25 and b24["des"] and b25["des"])
            ok_ident = bool(r24 and r25 and r24["nomes"] == r25["nomes"] and r24["agentes"] == r25["agentes"])
            mesmo_grupo = bool(a24 and b24 and a24.get("cl") == b24.get("cl"))
            infra = [f for f in CL.INFRA_DELTA if f != "uc" and b24 and b25 and CL.fin(b24["r"].get(f)) and CL.fin(b25["r"].get(f)) and b24["r"][f] != b25["r"][f]]
            for f in infra:
                chk[f"infra_mudou_{f}"] += pos == 0
            sem_infra = not (b24 and b25) or all(not CL.fin(b24["r"].get(f)) or not CL.fin(b25["r"].get(f)) for f in CL.INFRA_DELTA)
            b23 = idx.get((x["dist"], str(x["c"]), 2023))
            # regressão à média: 2024 do B acima da média 2022–2023 do próprio B em mais de 20% (DEC/limite)
            hist = [idx.get((x["dist"], str(x["c"]), a)) for a in (2022, 2023)]
            hist = [h["r"]["dec"] / h["r"]["ld"] for h in hist if h and h["des"]]
            rtm = bool(hist and b24 and b24["des"] and (b24["r"]["dec"] / b24["r"]["ld"]) > 1.2 * float(np.mean(hist)))
            chk["vinculos"] += 1
            chk["periodo_completo"] += ok_periodo
            chk["identidade_consistente"] += ok_ident
            chk["mesmo_grupo_2024"] += mesmo_grupo
            chk["infra_observada_mudou"] += bool(infra)
            chk["infra_sem_dado"] += sem_infra
            chk["risco_regressao_media"] += rtm
            if pos == 0:
                chk["primeiro_sugerido"] += 1
                chk["primeiro_risco_regressao_media"] += rtm
                chk["primeiro_identidade_consistente"] += ok_ident
            if pos == 0:
                linhas.append([chave, x["dist"], x["c"], x["n"], x["melhora"], ok_periodo, ok_ident, mesmo_grupo, len(infra), "|".join(infra), rtm])
    gravar_csv("v7_evolucao_primeiro_sugerido.csv", ["alvo", "dist_b", "conj_b", "nome_b", "melhora", "periodo_completo", "identidade_consistente", "mesmo_grupo_2024",
                                                     "n_metricas_infra_mudaram", "metricas_infra_mudaram", "risco_regressao_media"], linhas)
    unicos = {(x["dist"], str(x["c"])) for bs in evolucao.values() for x in bs}
    return dict(excelencia=exc, evolucao=dict(alvos=len(evolucao), referencias_unicas=len(unicos), **dict(chk)))


def exportar_web(res):
    """Resumo compacto para a Metodologia do site (clusters/validacao.json): só indicadores agregados, nenhum dado individual novo."""
    v1, v4, v5, v6, v7 = res["v1_reconciliacao"], res["v4_estabilidade"], res["v5_distancias"], res["v6_cadastral"], res["v7_referencias"]["evolucao"]
    ev = res["v7_referencias"]["evolucao"]
    doc = dict(
        versao=res["versao"], produto_versao=res["produto_versao"], fontes_aneel=res["fontes_aneel"],
        reconciliacao=dict(tolerancia=v1["tolerancia"], divergencias=v1["divergencias"], max_dif_abs=v1["max_dif_abs"],
                           por_ano={a: dict(conjuntos=c["linhas"], dec_ok=c.get("dec_ok", 0), fec_ok=c.get("fec_ok", 0), limites_ok=c.get("ld_ok", 0),
                                            sem_limite=c.get("ld_ambos_nd", 0)) for a, c in v1["por_ano"].items()}),
        reproducao=dict(atribuicoes=res["v3_reproducao"]["atribuicoes_comparadas"], identicas=res["v3_reproducao"]["atribuicoes_identicas"], tabela_k=res["v3_reproducao"]["tabela_k"]),
        estabilidade=dict(bootstrap=v4["bootstrap"], subamostra_80=v4["subamostra_80"], sementes=v4["sementes"], especificacao=v4["especificacao"],
                          ano_de_treino=v4["ano_de_treino"], transicoes={k: {kk: vv for kk, vv in t.items() if kk != "matriz"} for k, t in v4["transicoes"].items()},
                          distribuidora_fora=dict(ari_min=min(x["ari_todos"] for x in v4["distribuidora_fora"]), concordancia_min=min(x["concordancia_dos_excluidos"] for x in v4["distribuidora_fora"]), testes=len(v4["distribuidora_fora"])),
                          grupo_economico_fora=dict(ari_min=min(x["ari_todos"] for x in v4["grupo_economico_fora"]), concordancia_min=min(x["concordancia_dos_excluidos"] for x in v4["grupo_economico_fora"]), testes=len(v4["grupo_economico_fora"]))),
        separacao=v5, cadastral=v6,
        evolucao=dict(vinculos=ev.get("vinculos"), periodo_completo=ev.get("periodo_completo"), identidade_consistente=ev.get("identidade_consistente"),
                      primeiro_sugerido=ev.get("primeiro_sugerido"), primeiro_risco_regressao_media=ev.get("primeiro_risco_regressao_media")),
        excelencia=[{k: e.get(k) for k in ("grupo", "validada", "dist", "c", "nome", "alerta", "candidatos", "candidatos_sem_zero_oficial")} for e in res["v7_referencias"]["excelencia"]])
    t = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    (DADOS / "clusters" / "validacao.json").write_text(t, encoding="utf-8")
    man = json.loads((DADOS / "clusters" / "manifesto.json").read_text(encoding="utf-8"))
    man["arquivos"] = [a for a in man["arquivos"] if a["caminho"] != "validacao.json"] + [dict(caminho="validacao.json", bytes=len(t.encode()), sha256=hashlib.sha256(t.encode()).hexdigest())]
    (DADOS / "clusters" / "manifesto.json").write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")


def principal(B):
    SAIDA.mkdir(parents=True, exist_ok=True)
    linhas, alertas, nomes = CL.carregar(DADOS)
    indice = json.loads((DADOS / "indice.json").read_text(encoding="utf-8"))
    gecon = {d["dist"]: d.get("grupo") for d in indice["distribuidoras"]}
    base = []
    for (d, c, a), r in sorted(linhas.items()):
        al = alertas.get((d, c, a), [])
        ctx, mctx, des, mdes = CL.elegibilidade(r, al)
        base.append(dict(dist=d, c=c, ano=a, n=r.get("n"), r=r, alertas=al, ctx=ctx, mctx=mctx, des=des, mdes=mdes, grupo_econ=gecon.get(d)))
    t = json.loads((DADOS / "clusters" / "conjuntos.json").read_text(encoding="utf-8"))
    ix = {k: i for i, k in enumerate(t["campos"])}
    publ_cl = {(r[ix["dist"]], str(r[ix["c"]]), r[ix["ano"]]): r[ix["cl"]] for r in t["linhas"]}
    for b in base:
        b["cl"] = publ_cl.get((b["dist"], b["c"], b["ano"]))
    prod = json.loads((DADOS / "clusters" / "clusters.json").read_text(encoding="utf-8"))
    evol = json.loads((DADOS / "clusters" / "evolucao.json").read_text(encoding="utf-8"))["candidatos"]
    nac = {k: v for k, v in linhas.items()}
    anual, lims, fontes = aneel_bruto()
    res = dict(versao="validacao-clusters-1", produto_versao=prod["versao"], fontes_aneel=fontes,
               produtos={p.name: sha256(p) for p in sorted((DADOS / "clusters").glob("*.json")) if p.name not in ("validacao.json", "manifesto.json")})
    res["v1_reconciliacao"] = v1_reconciliacao(base, nac, anual, lims, indice); print("V1", json.dumps(res["v1_reconciliacao"]["por_ano"]), flush=True)
    res["v2_exclusoes"] = v2_exclusoes(base, indice, anual); print("V2 ok", flush=True)
    rep, est, v5, _ = v3_v4(base, publ_cl, B)
    rep["k_publicado"] = prod["metodo"]["k"]
    res["v3_reproducao"], res["v4_estabilidade"], res["v5_distancias"] = rep, est, v5
    res["v5_atipicos"] = v5_atipicos(base, indice); print("V3–V5 ok", rep["atribuicoes_identicas"], "/", rep["atribuicoes_comparadas"], flush=True)
    res["v6_cadastral"] = v6_cadastral(base, anual, evol); print("V6 ok", flush=True)
    res["v7_referencias"] = v7_referencias(base, prod, evol, anual, indice); print("V7 ok", flush=True)
    (SAIDA / "resultados.json").write_text(json.dumps(res, ensure_ascii=False, indent=1, default=lambda o: sorted(o) if isinstance(o, set) else str(o)), encoding="utf-8")
    exportar_web(res)
    print(json.dumps(dict(v3=rep["atribuicoes_identicas"], v4_boot=est["bootstrap"]["ari"], v5=v5["silhueta_global"]), ensure_ascii=False))
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--B", type=int, default=200)
    principal(ap.parse_args().B)

"""NUC-44 — hipóteses H1–H6b estratificadas por grupo de contexto operacional, com inferência do EFEITO AJUSTADO (versão 2).

A análise nacional (fatores.json) não é alterada. Reutiliza do estudo nacional (confiabilidade/estatistica.py): amostra elegível
(carregar), transformações (matriz, alvo), controle de contexto (CONTEXTO), correlações bruta/parcial/dentro da distribuidora-ano
(correlacoes) e o bootstrap por DISTRIBUIDORA inteira (bootstrap_dist).

Revisão de 03/12/2026 (versão 1 publicava o valor-p do Spearman BRUTO e o q-valor sobre ele; não serve para conclusões ajustadas):
  * efeito ajustado = correlação parcial de postos, controlando o contexto (exceto a própria variável);
  * dependência: conjunto-anos repetidos e conjuntos da mesma distribuidora são reamostrados juntos (bootstrap de distribuidoras
    inteiras, B réplicas); IC95 percentil; p_ajustado = inversão do IC (2·min(P*(θ≤0), P*(θ≥0)), com correção +1/(B+1));
  * múltiplas comparações: q de Benjamini–Hochberg sobre os p_ajustado das hipóteses × grupos com inferência formal;
  * veredito: COMPATIVEL exige q_ajustado < 0,05, IC do parcial e do efeito dentro da distribuidora-ano sem zero e com o mesmo sinal,
    e sinal esperado; NAO_SUSTENTADA = q_ajustado < 0,05 no sentido contrário OU associação desprezível demonstrada por equivalência
    (os dois IC95 inteiros dentro de ±MARGEM_EQUIV = ±0,10; estimativa pequena com IC largo NÃO basta); demais = INCONCLUSIVA; amostra pequena = AMOSTRA_INSUFICIENTE (sem veredito);
  * interação: teste de Wald da igualdade dos parciais entre os grupos com inferência formal, com covariância estimada por bootstrap
    CONJUNTO de distribuidoras (os grupos compartilham empresas); q BH sobre as 8 hipóteses;
  * H7 por grupo (grupo de 2024 fixo): variação 2022→2023 da infraestrutura × variação 2023→2025 do indicador, mesma regra nacional.
Associação não é causa. Uso: python -m confiabilidade.hipoteses_cluster [--B 500]
"""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np
from scipy import stats

from . import estatistica as E

RAIZ = Path(__file__).resolve().parents[1]
DADOS = RAIZ / "web" / "public" / "data" / "confiabilidade"
MIN_N, MIN_DIST = 200, 10
SEMENTE = 20261202
ALFA = 0.05
MARGEM_EQUIV = 0.10   # |correlação parcial| abaixo disso é tratada como desprezível, desde que o IC95 inteiro caiba na faixa
H7_VARS = ("relig_por_100km", "tlcd_por_100km", "km_mt_por_alim", "uc_por_alim")
# Vereditos da versão 1 (hipoteses-cluster-1, publicada em 8e8acf9: Spearman bruto). Referência FIXA de proveniência: não pode ser
# lida do hipoteses.json em disco, senão cada reexecução troca a "versão 1" pelo resultado da execução anterior.
_V1 = {1: "IIIINICI", 2: "IICIIICC", 3: "IIIIIICI", 4: "ICIIIICC", 5: "ICCIIICI"}
_V1_HIP = ("H1", "H2", "H3", "H4", "H5", "H5b", "H6a", "H6b")
VEREDITOS_V1 = {(g, h): {"C": "COMPATIVEL", "I": "INCONCLUSIVA", "N": "NAO_SUSTENTADA"}[v]
                for g, cod in _V1.items() for h, v in zip(_V1_HIP, cod)}


def bh(ps):
    """q-valores de Benjamini–Hochberg (mesma ordem da entrada); None fica None."""
    idx = [i for i, p in enumerate(ps) if p is not None]
    m = len(idx)
    q = [None] * len(ps)
    if not m:
        return q
    ordem = sorted(idx, key=lambda i: ps[i])
    ac = 1.0
    for r in range(m - 1, -1, -1):
        i = ordem[r]
        ac = min(ac, ps[i] * m / (r + 1))
        q[i] = round(min(1.0, ac), 6)
    return q


def p_boot(amostras):
    a = amostras[np.isfinite(amostras)]
    if len(a) < 20:
        return None
    menor = min((a <= 0).sum(), (a >= 0).sum())
    return round(float(min(1.0, 2 * (menor + 1) / (len(a) + 1))), 6)


def sem_zero(i):
    return bool(i) and (i[0] > 0 or i[1] < 0)


def veredito2(item, sinal):
    pi, di, q = item.get("parcial_ic95"), item.get("dentro_dist_ic95"), item.get("q_ajustado")
    if not pi or not di or q is None:
        return "INCONCLUSIVA"
    s = 1 if pi[0] > 0 else -1
    if q < ALFA and sem_zero(pi) and sem_zero(di) and (1 if di[0] > 0 else -1) == s and (sinal is None or s == sinal):
        return "COMPATIVEL"
    if sinal is not None and q < ALFA and sem_zero(pi) and s == -sinal:
        return "NAO_SUSTENTADA"
    if all(-MARGEM_EQUIV <= x <= MARGEM_EQUIV for x in (*pi, *di)):   # equivalência: ausência de efeito relevante demonstrada
        return "NAO_SUSTENTADA"
    return "INCONCLUSIVA"


def preparar(sub, var, ind):
    j = E.VARIAVEIS.index(var)
    X = E.matriz(sub, E.VARIAVEIS)
    y_all = E.alvo(sub, ind)
    ctrl = [k for k, c in enumerate(E.VARIAVEIS) if c in E.CONTEXTO and c != var]
    ok = np.isfinite(X[:, j]) & np.all(np.isfinite(X[:, ctrl]), axis=1)
    dists = np.array([l["dist"] for l in sub]); anos = np.array([l["ano"] for l in sub])
    conj = np.array([f"{l['dist']}:{l['c']}" for l in sub])
    return y_all[ok], X[ok, j], X[ok][:, ctrl], dists[ok], dists[ok] * 10000 + anos[ok], conj[ok]


def executar(B=500):
    linhas, excl = E.carregar(DADOS)
    t = json.loads((DADOS / "clusters" / "conjuntos.json").read_text(encoding="utf-8"))
    ix = {k: i for i, k in enumerate(t["campos"])}
    cl = {(r[ix["dist"]], str(r[ix["c"]]), r[ix["ano"]]): r[ix["cl"]] for r in t["linhas"]}
    prod = json.loads((DADOS / "clusters" / "clusters.json").read_text(encoding="utf-8"))
    nac = json.loads((DADOS / "fatores.json").read_text(encoding="utf-8"))
    nac_parcial = {(a["alvo"], x["variavel"]): x.get("parcial") for a in nac["alvos"] for x in a["associacoes"]}
    rng = np.random.default_rng(SEMENTE)
    grupos = [x["id"] for x in prod["grupos"] if x["id"] > 0]
    for l in linhas:
        l["cl"] = cl.get((l["dist"], str(l["c"]), l["ano"]))
    resultados = []
    for g in grupos:
        sub = [l for l in linhas if l["cl"] == g]
        for hid, enun, var, ind, sinal in E.HIPOTESES:
            base = dict(grupo=g, hipotese=hid, variavel=var, alvo=ind, sinal_esperado=sinal, n=0, distribuidoras=len({l["dist"] for l in sub}))
            if not sub:
                resultados.append({**base, "veredito": "SEM_DADOS", "motivo": "grupo sem conjunto-ano elegível"}); continue
            y, x, C, ds, gda, conj = preparar(sub, var, ind)
            n, nd = len(y), int(len(np.unique(ds)))
            base.update(n=n, distribuidoras=nd, conjuntos=int(len(np.unique(conj))), anos=sorted({int(v % 10000) for v in gda}))
            if n < 30:
                resultados.append({**base, "veredito": "SEM_DADOS", "motivo": f"{n} conjunto-anos com a variável"}); continue
            bruta, parcial, dentro = E.correlacoes(y, x, C, gda)
            item = {**base, "spearman": E.r4(bruta), "p_bruto": float(f"{float(stats.spearmanr(y, x).pvalue):.3g}"), "parcial": E.r4(parcial),
                    "dentro_dist": E.r4(dentro), "parcial_nacional": nac_parcial.get((ind, var))}
            if n < MIN_N or nd < MIN_DIST:
                item.update(veredito="AMOSTRA_INSUFICIENTE", motivo=f"{n} conjunto-anos e {nd} distribuidoras (mínimo {MIN_N} e {MIN_DIST} para inferência formal): só estimativa descritiva")
            else:
                boot = E.bootstrap_dist(ds, lambda idx: E.correlacoes(y[idx], x[idx], C[idx], gda[idx]), B, rng)
                item.update(ic95=E.ic(boot[:, 0]), parcial_ic95=E.ic(boot[:, 1]), dentro_dist_ic95=E.ic(boot[:, 2]),
                            p_ajustado=p_boot(boot[:, 1]), p_dentro_dist=p_boot(boot[:, 2]), reamostragens=int(len(boot)))
            pn = item.get("parcial_nacional")
            item["sinal_diferente_do_nacional"] = bool(pn is not None and item["parcial"] is not None and abs(item["parcial"]) >= 0.05 and abs(pn) >= 0.05 and np.sign(pn) != np.sign(item["parcial"]))
            resultados.append(item)
    # múltiplas comparações sobre o efeito ajustado (só itens com inferência formal) e, à parte, sobre o bruto (descritivo)
    for r, qv in zip(resultados, bh([r.get("p_ajustado") for r in resultados])):
        r["q_ajustado"] = qv
    for r, qv in zip(resultados, bh([r.get("p_bruto") for r in resultados])):
        r["q_bruto_bh"] = qv
    sinais = {h[0]: h[4] for h in E.HIPOTESES}
    for r in resultados:
        if r.get("veredito") in ("SEM_DADOS", "AMOSTRA_INSUFICIENTE"):
            continue
        r["veredito"] = veredito2(r, sinais[r["hipotese"]])
        r["veredito_versao_1"] = VEREDITOS_V1.get((r["grupo"], r["hipotese"]))
    # interação grupo × variável: Wald sobre os parciais dos grupos formais com covariância por bootstrap CONJUNTO de distribuidoras
    interacoes = []
    for hid, enun, var, ind, sinal in E.HIPOTESES:
        formais = [r["grupo"] for r in resultados if r["hipotese"] == hid and r.get("p_ajustado") is not None]
        if len(formais) < 2:
            interacoes.append(dict(hipotese=hid, grupos=formais, estatistica=None, gl=None, p=None, motivo="menos de dois grupos com inferência formal")); continue
        dados = {g: preparar([l for l in linhas if l["cl"] == g], var, ind) for g in formais}
        theta = np.array([E.correlacoes(*[dados[g][i] for i in (0, 1, 2)], dados[g][4])[1] for g in formais])
        todas = np.unique(np.concatenate([dados[g][3] for g in formais]))
        reps = []
        for _ in range(B):
            esc = rng.choice(todas, size=len(todas), replace=True)
            cont = Counter(esc.tolist())
            linha = []
            for g in formais:
                y, x, C, ds, gda, _c = dados[g]
                idx = np.concatenate([np.repeat(np.flatnonzero(ds == d), k) for d, k in cont.items() if (ds == d).any()] or [np.array([], int)])
                linha.append(E.correlacoes(y[idx], x[idx], C[idx], gda[idx])[1] if len(idx) > 30 else np.nan)
            reps.append(linha)
        R = np.array(reps, dtype=float)
        R = R[np.all(np.isfinite(R), axis=1)]
        G = len(formais)
        Cm = np.zeros((G - 1, G))
        for i in range(G - 1):
            Cm[i, i], Cm[i, i + 1] = 1, -1
        S = np.cov(R.T)
        d = Cm @ theta
        W = float(d @ np.linalg.pinv(Cm @ S @ Cm.T) @ d)
        interacoes.append(dict(hipotese=hid, variavel=var, alvo=ind, grupos=formais, parciais=[E.r4(v) for v in theta], estatistica=round(W, 3), gl=G - 1,
                               p=round(float(stats.chi2.sf(W, G - 1)), 6), reamostragens=int(len(R))))
    for r, qv in zip(interacoes, bh([r.get("p") for r in interacoes])):
        r["q_bh"] = qv
        r["conclusao"] = None if r.get("p") is None else ("parciais diferem entre grupos" if qv < ALFA else "sem evidência de diferença entre grupos")
    # H7 por grupo (grupo de 2024 fixo), mesma construção da análise nacional
    g24 = {(l["dist"], str(l["c"])): l["cl"] for l in linhas if l["ano"] == 2024 and l["cl"]}
    h7 = []
    for g in grupos:
        sub = [l for l in linhas if g24.get((l["dist"], str(l["c"]))) == g]
        itens = []
        for ind in ("dec", "fec"):
            for x in E.variacoes(sub, ind, B, rng):
                if "2022→2023 ×" in x["variavel"] and x["variavel"].split(" (")[0] in H7_VARS:
                    itens.append(dict(x, variavel=f"{ind.upper()}, {x['variavel']}"))
        v7, ev7 = E.veredito_variacao(itens)
        h7.append(dict(grupo=g, veredito=v7, evidencia=ev7, itens=itens))
    cont = Counter(r["veredito"] for r in resultados)
    produto = dict(
        versao="hipoteses-cluster-2", estado="DERIVADO_EXPLORATORIO", grupos_versao=prod["versao"], bootstrap=B, semente=SEMENTE,
        minimos=dict(conjunto_anos=MIN_N, distribuidoras=MIN_DIST), alfa=ALFA, margem_equivalencia=MARGEM_EQUIV,
        comparacoes=sum(1 for r in resultados if r.get("p_ajustado") is not None),
        amostra=dict(conjunto_anos=len(linhas), excluidos=excl), vereditos=dict(cont),
        notas=["efeito ajustado = correlação parcial de postos com controle de contexto; p_ajustado por inversão do IC bootstrap de distribuidoras inteiras; "
               "q_ajustado = Benjamini–Hochberg sobre as hipóteses × grupos com inferência formal",
               "p_bruto e q_bruto_bh referem-se à associação BRUTA de Spearman (descritivos; não sustentam conclusões ajustadas)",
               "não sustentada por desprezível exige equivalência: IC95 do parcial e do efeito dentro da distribuidora inteiros em ±0,10",
               "dependência: conjunto-anos do mesmo conjunto e conjuntos da mesma distribuidora são reamostrados juntos",
               "interação: teste de Wald da igualdade dos parciais entre grupos, covariância por bootstrap conjunto de distribuidoras",
               "H7 por grupo: variação 2022→2023 da infraestrutura × variação 2023→2025 do indicador; quatro anos não estabelecem precedência causal",
               "associação não é causa"],
        resultados=resultados, interacoes=interacoes, h7_por_grupo=h7)
    txt = json.dumps(produto, ensure_ascii=False, separators=(",", ":"))
    (DADOS / "clusters" / "hipoteses.json").write_text(txt, encoding="utf-8")
    man = json.loads((DADOS / "clusters" / "manifesto.json").read_text(encoding="utf-8"))
    man["arquivos"] = [a for a in man["arquivos"] if a["caminho"] != "hipoteses.json"] + [dict(caminho="hipoteses.json", bytes=len(txt.encode()), sha256=hashlib.sha256(txt.encode()).hexdigest())]
    (DADOS / "clusters" / "manifesto.json").write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(dict(resultados=len(resultados), vereditos=cont, interacoes=[(i["hipotese"], i.get("p"), i.get("q_bh")) for i in interacoes],
                          h7=[(h["grupo"], h["veredito"]) for h in h7]), ensure_ascii=False))
    return produto


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--B", type=int, default=500)
    executar(ap.parse_args().B)

"""NUC-44 — hipóteses H1–H6b estratificadas por grupo de contexto operacional (camada NOVA; a análise nacional em fatores.json
não é alterada).

Reutiliza sem modificar as funções do estudo nacional (confiabilidade/estatistica.py): mesma amostra elegível (carregar), mesmas
transformações (matriz, alvo), mesmo controle de contexto (CONTEXTO), mesmas correlações bruta/parcial/dentro da distribuidora
(correlacoes), mesmo bootstrap por DISTRIBUIDORA inteira (bootstrap_dist) e mesmo critério de veredito (veredito).

Regras próprias desta camada:
  * grupo = grupo de contexto do conjunto NO PRÓPRIO ANO (clusters/conjuntos.json; atípicos e sem grupo ficam fora);
  * inferência formal só com >= 200 conjunto-anos E >= 10 distribuidoras no grupo; abaixo disso: estimativa descritiva, sem IC,
    sem veredito ("AMOSTRA_INSUFICIENTE"), com o motivo;
  * o valor-p publicado é o do Spearman BRUTO (não é o p do efeito ajustado) e é corrigido por Benjamini–Hochberg sobre todas as
    hipóteses × grupos testados (q-valor); o veredito usa os IC95 por bootstrap, como no nacional;
  * heterogeneidade: só descritiva (sinal do parcial do grupo diferente do nacional). "Significativo num grupo e não no outro" NÃO
    é tratado como diferença entre grupos; teste formal de interação não calculado nesta versão (declarado no produto).
Uso: python -m confiabilidade.hipoteses_cluster [--B 200]
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy import stats

from . import estatistica as E

RAIZ = Path(__file__).resolve().parents[1]
DADOS = RAIZ / "web" / "public" / "data" / "confiabilidade"
MIN_N, MIN_DIST = 200, 10
SEMENTE = 20261202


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


def executar(B=200):
    linhas, excl = E.carregar(DADOS)
    t = json.loads((DADOS / "clusters" / "conjuntos.json").read_text(encoding="utf-8"))
    ix = {k: i for i, k in enumerate(t["campos"])}
    cl = {(r[ix["dist"]], str(r[ix["c"]]), r[ix["ano"]]): r[ix["cl"]] for r in t["linhas"]}
    prod = json.loads((DADOS / "clusters" / "clusters.json").read_text(encoding="utf-8"))
    nac = json.loads((DADOS / "fatores.json").read_text(encoding="utf-8"))
    nac_parcial = {(a["alvo"], x["variavel"]): x.get("parcial") for a in nac["alvos"] for x in a["associacoes"]}
    rng = np.random.default_rng(SEMENTE)
    resultados = []
    for g in [x["id"] for x in prod["grupos"] if x["id"] > 0]:
        sub = [l for l in linhas if cl.get((l["dist"], str(l["c"]), l["ano"])) == g]
        dists_g = len({l["dist"] for l in sub})
        for hid, enun, var, ind, sinal in E.HIPOTESES:
            base = dict(grupo=g, hipotese=hid, variavel=var, alvo=ind, sinal_esperado=sinal, n=0, distribuidoras=dists_g)
            if not sub:
                resultados.append({**base, "veredito": "SEM_DADOS", "motivo": "grupo sem conjunto-ano elegível"}); continue
            j = E.VARIAVEIS.index(var)
            X = E.matriz(sub, E.VARIAVEIS)
            y_all = E.alvo(sub, ind)
            ctrl = [k for k, c in enumerate(E.VARIAVEIS) if c in E.CONTEXTO and c != var]
            ok = np.isfinite(X[:, j]) & np.all(np.isfinite(X[:, ctrl]), axis=1)
            dists = np.array([l["dist"] for l in sub]); anos = np.array([l["ano"] for l in sub])
            n, nd = int(ok.sum()), int(len(np.unique(dists[ok])))
            base.update(n=n, distribuidoras=nd)
            if n < 30:
                resultados.append({**base, "veredito": "SEM_DADOS", "motivo": f"{n} conjunto-anos com a variável"}); continue
            y, x, C, ds = y_all[ok], X[ok, j], X[ok][:, ctrl], dists[ok]
            gda = ds * 10000 + anos[ok]
            bruta, parcial, dentro = E.correlacoes(y, x, C, gda)
            p = float(stats.spearmanr(y, x).pvalue)
            item = {**base, "spearman": E.r4(bruta), "parcial": E.r4(parcial), "dentro_dist": E.r4(dentro), "p_bruto": float(f"{p:.3g}"),
                    "parcial_nacional": nac_parcial.get((ind, var))}
            if n < MIN_N or nd < MIN_DIST:
                item.update(veredito="AMOSTRA_INSUFICIENTE", motivo=f"{n} conjunto-anos e {nd} distribuidoras (mínimo {MIN_N} e {MIN_DIST} para inferência formal): só estimativa descritiva")
            else:
                boot = E.bootstrap_dist(ds, lambda idx: E.correlacoes(y[idx], x[idx], C[idx], gda[idx]), B, rng)
                a = dict(n=n, parcial=E.r4(parcial), parcial_ic95=E.ic(boot[:, 1]) if len(boot) else None, dentro_dist=E.r4(dentro),
                         dentro_dist_ic95=E.ic(boot[:, 2]) if len(boot) else None)
                item.update(ic95=E.ic(boot[:, 0]) if len(boot) else None, parcial_ic95=a["parcial_ic95"], dentro_dist_ic95=a["dentro_dist_ic95"],
                            veredito=E.veredito(a, sinal), reamostragens=int(len(boot)))
            pn = item.get("parcial_nacional")
            item["sinal_diferente_do_nacional"] = bool(pn is not None and item["parcial"] is not None and abs(item["parcial"]) >= 0.05 and abs(pn) >= 0.05 and np.sign(pn) != np.sign(item["parcial"]))
            resultados.append(item)
    qs = bh([r.get("p_bruto") for r in resultados])
    for r, q in zip(resultados, qs):
        r["q_bh"] = q
    produto = dict(
        versao="hipoteses-cluster-1", estado="DERIVADO_EXPLORATORIO", grupos_versao=prod["versao"], bootstrap=B, semente=SEMENTE,
        minimos=dict(conjunto_anos=MIN_N, distribuidoras=MIN_DIST), comparacoes=sum(1 for r in resultados if r.get("p_bruto") is not None),
        amostra=dict(conjunto_anos=len(linhas), excluidos=excl),
        notas=["valor-p = Spearman bruto (não é o p do efeito ajustado); q_bh = Benjamini–Hochberg sobre todas as hipóteses × grupos",
               "veredito pelos IC95 por bootstrap de distribuidoras inteiras, com o mesmo critério da análise nacional",
               "diferença entre grupos não é inferida de 'significativo num e não no outro'; teste formal de interação não calculado nesta versão",
               "associação não é causa; H7 (variações 2022→2025) permanece só na análise nacional"],
        resultados=resultados)
    txt = json.dumps(produto, ensure_ascii=False, separators=(",", ":"))
    (DADOS / "clusters" / "hipoteses.json").write_text(txt, encoding="utf-8")
    man = json.loads((DADOS / "clusters" / "manifesto.json").read_text(encoding="utf-8"))
    man["arquivos"] = [a for a in man["arquivos"] if a["caminho"] != "hipoteses.json"] + [dict(caminho="hipoteses.json", bytes=len(txt.encode()), sha256=hashlib.sha256(txt.encode()).hexdigest())]
    (DADOS / "clusters" / "manifesto.json").write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")
    from collections import Counter
    print(json.dumps(dict(resultados=len(resultados), vereditos=Counter(r["veredito"] for r in resultados)), ensure_ascii=False))
    return produto


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--B", type=int, default=200)
    executar(ap.parse_args().B)

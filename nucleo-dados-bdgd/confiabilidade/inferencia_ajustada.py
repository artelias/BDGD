"""PROPOSTA (NUC-31, não publicada): inferência formal para o critério ajustado das hipóteses H1–H6b.

NÃO altera o produto nem os vereditos: lê o mesmo produto do estudo (confiabilidade/estatistica.py) e grava só um relatório.
A classificação oficial continua sendo a de estatistica.veredito(); este script mostra o que uma decisão formal daria.

Ideia: o veredito COMPATIVEL exige parcial E dentro da distribuidora-ano com IC 95% sem zero no sinal esperado. Isso é um
teste de interseção-união (IUT; Berger, 1982): H0 = "ao menos uma das duas associações é ≤ 0 no sinal esperado" contra
H1 = "as duas são > 0 no sinal esperado". O IUT rejeita H0 ao nível α quando CADA teste componente rejeita ao nível α;
seu valor-p é o MÁXIMO dos dois valores-p componentes, sem ajuste de multiplicidade dentro da hipótese.
Componentes: valor-p bootstrap unilateral por reamostragem de DISTRIBUIDORAS inteiras (o mesmo desenho dos IC publicados,
que respeita a dependência entre conjuntos da mesma empresa e entre anos): p = (1 + #{θ*_b ≤ 0}) / (B + 1) para sinal +.
Sem sinal esperado (H4): bilateral, p = min(1, 2·min(p+, p−)). α unilateral = 0,025 (coerente com IC 95% bilateral).
Entre as 8 hipóteses, a família é reportada também com Holm (controle do erro familiar), apenas como leitura adicional.

Uso: python -m confiabilidade.inferencia_ajustada [--produto web/public/data/confiabilidade] [--reamostras 999] [--saida docs/...json]
"""
import argparse
import json
from pathlib import Path

import numpy as np

from confiabilidade import estatistica as E

ALFA = 0.025


def p_unilateral(boot, sinal):
    b = boot[np.isfinite(boot)]
    if not len(b):
        return None
    ruins = (b <= 0).sum() if sinal > 0 else (b >= 0).sum()
    return float((1 + ruins) / (len(b) + 1))


def p_componente(boot, sinal):
    if sinal is None:
        a, b = p_unilateral(boot, +1), p_unilateral(boot, -1)
        return None if a is None else min(1.0, 2 * min(a, b))
    return p_unilateral(boot, sinal)


def holm(ps):
    ordem = sorted(range(len(ps)), key=lambda i: ps[i])
    aj, acc = [None] * len(ps), 0.0
    for k, i in enumerate(ordem):
        acc = max(acc, min(1.0, (len(ps) - k) * ps[i]))
        aj[i] = acc
    return aj


def executar(produto, B, semente=E.SEMENTE):
    rng = np.random.default_rng(semente)
    linhas, _ = E.carregar(produto)
    fatores = json.loads((Path(produto) / 'fatores.json').read_text(encoding='utf-8'))
    oficial = {h['id']: h['veredito'] for h in fatores['hipoteses']}
    dists = np.array([l['dist'] for l in linhas]); anos = np.array([l['ano'] for l in linhas]); da = dists * 10000 + anos
    X = E.matriz(linhas, E.VARIAVEIS)
    out = []
    for hid, enunciado, v, ind, sinal in E.HIPOTESES:
        y_all = E.alvo(linhas, ind)
        j = E.VARIAVEIS.index(v)
        ctrl = [k for k, c in enumerate(E.VARIAVEIS) if c in E.CONTEXTO and c != v]
        ok = np.isfinite(X[:, j]) & np.all(np.isfinite(X[:, ctrl]), axis=1) & np.isfinite(y_all)
        y, x, C, g, ds = y_all[ok], X[ok, j], X[ok][:, ctrl], da[ok], dists[ok]
        _, parcial, dentro = E.correlacoes(y, x, C, g)
        boot = E.bootstrap_dist(ds, lambda idx: E.correlacoes(y[idx], x[idx], C[idx], g[idx]), B, rng)
        pp, pd = p_componente(boot[:, 1], sinal), p_componente(boot[:, 2], sinal)
        # sem sinal esperado, o veredito oficial exige o MESMO sinal nas duas: o IUT usa o sinal observado da parcial
        s_iut = sinal if sinal is not None else (1 if parcial > 0 else -1)
        pp_iut, pd_iut = p_unilateral(boot[:, 1], s_iut), p_unilateral(boot[:, 2], s_iut)
        p_iut = None if pp_iut is None or pd_iut is None else max(pp_iut, pd_iut)
        out.append(dict(id=hid, alvo=ind, variavel=v, sinal_esperado=sinal, n=int(ok.sum()), parcial=E.r4(parcial), dentro=E.r4(dentro),
                        p_parcial=pp, p_dentro=pd, p_iut=p_iut, rejeita_h0_iut=bool(p_iut is not None and p_iut <= ALFA),
                        veredito_oficial=oficial.get(hid)))
    aj = holm([x['p_iut'] if x['p_iut'] is not None else 1.0 for x in out])
    for x, a in zip(out, aj):
        x['p_iut_holm'] = a
        x['rejeita_h0_iut_holm'] = a <= ALFA
        # coerência esperada: COMPATIVEL <=> rejeição pelo IUT (as regras diferem só em empates de percentil e em H4)
        x['coerente_com_veredito'] = (x['veredito_oficial'] == 'COMPATIVEL') == x['rejeita_h0_iut']
    return dict(proposta='IUT por bootstrap de distribuidoras (não publicada)', reamostras=B, semente=semente, alfa_unilateral=ALFA, hipoteses=out)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--produto', default=str(E.RAIZ / 'web/public/data/confiabilidade'))
    ap.add_argument('--reamostras', type=int, default=999)
    ap.add_argument('--saida', default=str(E.RAIZ / 'docs/CONFIABILIDADE/NUC-31-inferencia-ajustada.json'))
    a = ap.parse_args()
    r = executar(a.produto, a.reamostras)
    Path(a.saida).write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding='utf-8')
    for x in r['hipoteses']:
        print(x['id'], x['veredito_oficial'], 'p_iut=%.4f' % x['p_iut'] if x['p_iut'] is not None else 'p_iut=N/D', 'holm=%.4f' % x['p_iut_holm'], 'coerente' if x['coerente_com_veredito'] else 'DIVERGE')
    print('->', a.saida)

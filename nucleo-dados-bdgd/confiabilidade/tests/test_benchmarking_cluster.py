"""NUC-41: desempate, percentis/quantis e destaques do produto de benchmarking.

Oráculo independente por contagem empírica e interpolação linear, sem reexecutar
k-means ou depender dos brutos ANEEL. Os testes verificam o produto publicado.
"""
import bisect
import json
import math
import unittest
from collections import defaultdict
from pathlib import Path

from confiabilidade.clusters import chave_excelencia, pct_rank

CL = Path(__file__).resolve().parents[2] / "web/public/data/confiabilidade/clusters"


def ler(nome):
    return json.loads((CL / nome).read_text(encoding="utf-8"))


def razao(r, ind):
    return r[ind] / r["ld" if ind == "dec" else "lf"]


def percentil(vs, x):
    return bisect.bisect_right(vs, x) / len(vs)


def identidade(r):
    return r["dist"], str(r["c"])


class TestDesempate(unittest.TestCase):
    def test_desempate_excelencia_escore_distancia_e_identidade(self):
        def candidato(d, c, escore, dc, alternativo=0.2):
            return {"escore": escore, "escore_2025": alternativo, "b": {"dist": d, "c": c, "dc": dc}}
        a = candidato(1, "10", 0.2, 0.01, 0.1)
        b = candidato(2, "11", 0.1, 0.8)
        c = candidato(3, "12", 0.1, 0.4)
        d = candidato(1, "20", 0.1, 0.4)
        e = candidato(1, "10", 0.1, 0.4)
        # Inverte a entrada para provar que a ordem de chegada não decide o empate.
        for entrada in ([a, b, c, d, e], [e, d, c, b, a]):
            self.assertEqual(sorted(entrada, key=chave_excelencia), [e, d, c, b, a])
            self.assertIs(min(entrada, key=lambda x: chave_excelencia(x, "escore_2025")), a)
        # A classificação usa precisão integral, não escore arredondado a 4 casas.
        f = candidato(2, "10", 0.10001, 0.01)
        self.assertIs(min([f, e], key=chave_excelencia), e)
        # Empates no percentil recebem a posição superior da distribuição empírica.
        for valor, esperado in [(0, 0.25), (1, 0.75), (3, 1.0), (-1, 0.0)]:
            self.assertAlmostEqual(pct_rank([0, 1, 1, 3], valor), esperado)


class TestBenchmarkingPublicado(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = ler("clusters.json")
        t = ler("conjuntos.json")
        cls.rows = [dict(zip(t["campos"], r)) for r in t["linhas"]]
        cls.idx = {(r["dist"], str(r["c"]), r["ano"]): r for r in cls.rows}
        cls.elig = defaultdict(list)
        for r in cls.rows:
            if r["cl"] is not None and r["des"]:
                cls.elig[r["cl"], r["ano"]].append(r)

    def test_percentis_e_excelencia_reconciliados_com_pares_elegiveis(self):
        """Recria todos os candidatos e compara o vencedor, escores e top3."""
        for g in self.p["grupos"]:
            gid = g["id"]
            if gid == 0:
                continue
            ex = self.p["excelencia"][str(gid)]
            refs = {(a, k): sorted(razao(r, k) for r in self.elig[gid, a])
                    for a in (2024, 2025) for k in ("dec", "fec")}
            candidatos = []
            for b in self.elig[gid, 2025]:
                a = self.idx.get((*identidade(b), 2024))
                if not a or not a["des"] or a["cl"] is None:
                    continue
                if any(x.startswith("variacao_cadastral") or x == "consumidores_divergentes" for x in b["alertas"]):
                    continue
                if any(razao(r, k) > 1 for r in (a, b) for k in ("dec", "fec")):
                    continue
                ps = [percentil(refs[r["ano"], k], razao(r, k))
                      for r in (b, a) for k in ("dec", "fec")]
                candidatos.append((sum(ps) / 4, b["dc"], identidade(b), ps))
            candidatos.sort(key=lambda x: x[:3])
            if len(self.elig[gid, 2025]) < 10 or not candidatos:
                self.assertFalse(ex["validada"], gid)
                continue
            self.assertTrue(ex["validada"], gid)
            self.assertEqual(ex["elegiveis"], len(self.elig[gid, 2025]), gid)
            self.assertEqual(ex["candidatos"], len(candidatos), gid)
            vencedor = candidatos[0]
            self.assertEqual(identidade(ex), vencedor[2], gid)
            self.assertAlmostEqual(ex["escore"], vencedor[0], delta=0.0000500001)
            for campo, esperado in zip(("pct_dec_lim", "pct_fec_lim", "pct_dec_lim_2024", "pct_fec_lim_2024"), vencedor[3]):
                self.assertAlmostEqual(ex[campo], esperado, delta=0.0000500001, msg=f"{gid}: {campo}")
            self.assertEqual([identidade(t) for t in ex["top3"]], [c[2] for c in candidatos[:3]], gid)
            for publicado, esperado in zip(ex["top3"], candidatos[:3]):
                self.assertAlmostEqual(publicado["escore"], esperado[0], delta=0.0000500001)
        # Quantis das razões: não somar índices ou obter razão das medianas.
        for g in self.p["grupos"]:
            for ano in self.p["anos"]:
                for ind in ("dec", "fec"):
                    vs = sorted(razao(r, ind) for r in self.elig[g["id"], ano])
                    pub = g["desfecho"][str(ano)][ind + "_lim"]
                    if not vs:
                        self.assertIsNone(pub)
                        continue
                    self.assertEqual(pub["n"], len(vs))
                    for q, campo in ((0.25, "p25"), (0.5, "mediana"), (0.75, "p75")):
                        x = (len(vs) - 1) * q
                        i, j = math.floor(x), math.ceil(x)
                        esperado = vs[i] + (vs[j] - vs[i]) * (x - i)
                        self.assertAlmostEqual(pub[campo], esperado, delta=0.0000500001,
                                               msg=f"{g['id']}:{ano}:{ind}:{campo}")

    def test_destaques_por_empresa_grupo_cobertura_minimo_e_identidade(self):
        pares = defaultdict(list)
        for (g, ano), rs in self.elig.items():
            if ano != 2025 or g == 0 or not self.p["excelencia"][str(g)]["validada"]:
                continue
            for r in rs:
                pares[g, r["dist"]].append(r)
        esperados = {(g, d, ind + "_lim") for g, d in pares for ind in ("dec", "fec")}
        vistos = set()
        for x in self.p["destaques"]:
            chave = x["cl"], x["dist"], x["medida"]
            self.assertIn(chave, esperados)
            self.assertNotIn(chave, vistos)
            vistos.add(chave)
            rs = pares[chave[:2]]
            ind = x["medida"].split("_")[0]
            escolhido = min(rs, key=lambda r: (razao(r, ind), identidade(r)))
            self.assertEqual(identidade(x), identidade(escolhido), chave)
            self.assertEqual(x["conjuntos_da_empresa_no_grupo"], len(rs), chave)
            self.assertAlmostEqual(x["valor"], razao(escolhido, ind), delta=0.0000500001, msg=str(chave))
        self.assertEqual(vistos, esperados)
        self.assertTrue(vistos, "produto sem destaques")


if __name__ == "__main__":
    unittest.main()

"""NUC-39/40/41/42 — testes do produto de clusters de contexto (sobre o produto publicado em web/public/data/confiabilidade/clusters)."""
import json
import math
import unittest
from collections import Counter
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "web" / "public" / "data" / "confiabilidade"
CL = DADOS / "clusters"


def ler(p):
    return json.loads(p.read_text(encoding="utf-8"))


@unittest.skipUnless((CL / "clusters.json").exists(), "produto de clusters não gerado")
class TestClusters(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = ler(CL / "clusters.json")
        cls.c = ler(CL / "conjuntos.json")
        cls.e = ler(CL / "evolucao.json")
        ix = {k: i for i, k in enumerate(cls.c["campos"])}
        cls.ix = ix
        cls.rows = {(r[ix["dist"]], str(r[ix["c"]]), r[ix["ano"]]): r for r in cls.c["linhas"]}

    def test_manifesto_hashes(self):
        import hashlib
        man = ler(CL / "manifesto.json")
        for a in man["arquivos"]:
            self.assertEqual(hashlib.sha256((CL / a["caminho"]).read_bytes()).hexdigest(), a["sha256"], a["caminho"])

    def test_dec_fec_fora_da_formacao(self):
        f = self.p["metodo"]["features"]
        for proibida in ("dec", "fec", "ld", "lf"):
            self.assertNotIn(proibida, f)
        self.assertNotIn("km_mt_por_mil_uc", f)   # redundante: log km_mt − log uc

    def test_k_escolhido_aprovado_e_tabela_completa(self):
        m = self.p["metodo"]
        tab = {t["k"]: t for t in m["selecao_k"]}
        self.assertEqual(sorted(tab), list(range(4, 11)))
        t = tab[m["k"]]
        self.assertTrue(t["aprovado"])
        self.assertGreaterEqual(t["ari_mediano"], m["ari_min"])
        self.assertGreaterEqual(t["ari_p10"], m["ari_p10_min"])
        self.assertGreaterEqual(t["menor_grupo"], m["min_conjuntos"])
        self.assertGreaterEqual(t["menor_n_dist"], m["min_distribuidoras"])
        self.assertEqual(t["silhueta"], max(x["silhueta"] for x in m["selecao_k"] if x["aprovado"]))

    def test_cada_conjunto_ano_uma_linha_e_identidade_do_produto_original(self):
        n = 0
        for a in self.p["anos"]:
            nac = ler(DADOS / "nacional" / f"{a}.json")
            n += len(nac["linhas"])
            ixn = {k: i for i, k in enumerate(nac["campos"])}
            for r in nac["linhas"]:
                x = self.rows[(r[ixn["dist"]], str(r[ixn["c"]]), a)]
                for k in ("dec", "fec", "ld", "lf", "uc", "km_mt"):     # valores oficiais/derivados copiados sem alteração
                    self.assertEqual(x[self.ix[k]], r[ixn[k]], (a, k))
        self.assertEqual(len(self.c["linhas"]), n)
        self.assertEqual(len(self.rows), n)                               # sem duplicação de (DIST, CONJ, ANO)

    def test_sem_contexto_sem_cluster_e_com_motivo(self):
        ix = self.ix
        for r in self.c["linhas"]:
            if not r[ix["ctx"]]:
                self.assertIsNone(r[ix["cl"]])
                self.assertTrue(r[ix["motivo"]])
            if not r[ix["des"]]:
                self.assertTrue(r[ix["motivo"]])

    def test_cluster_estavel_entre_anos_por_construcao(self):
        """Grupos de 2024 = treino; os demais anos são atribuídos aos mesmos centros: ids válidos em todos os anos."""
        ids = {g["id"] for g in self.p["grupos"]}
        for r in self.c["linhas"]:
            cl = r[self.ix["cl"]]
            if cl is not None:
                self.assertIn(cl, ids)

    def test_excelencia_e_conjunto_real_abaixo_dos_limites(self):
        ix = self.ix
        for g, ex in self.p["excelencia"].items():
            if not ex["validada"]:
                self.assertTrue(ex["motivo"])
                continue
            r25 = self.rows[(ex["dist"], str(ex["c"]), 2025)]
            r24 = self.rows[(ex["dist"], str(ex["c"]), 2024)]
            self.assertEqual(r25[ix["cl"]], int(g))
            for r in (r24, r25):
                self.assertTrue(r[ix["des"]])
                self.assertLessEqual(r[ix["dec"]] / r[ix["ld"]], 1)
                self.assertLessEqual(r[ix["fec"]] / r[ix["lf"]], 1)
            self.assertGreaterEqual(ex["elegiveis"], 10)

    def test_evolucao_b_real_do_mesmo_grupo_2024_que_melhorou(self):
        ix = self.ix
        amostra = list(self.e["candidatos"].items())[:400]
        for chave, cands in amostra:
            d, c = chave.split(":")
            a24 = self.rows[(int(d), c, 2024)]
            self.assertLessEqual(len(cands), 5)
            for b in cands:
                self.assertNotEqual((b["dist"], str(b["c"])), (int(d), c))
                b24, b25 = self.rows[(b["dist"], str(b["c"]), 2024)], self.rows[(b["dist"], str(b["c"]), 2025)]
                self.assertEqual(b24[ix["cl"]], a24[ix["cl"]])               # mesmo grupo em 2024 (perfil fixado)
                self.assertTrue(b24[ix["des"]] and b25[ix["des"]])
                dd = b25[ix["dec"]] / b25[ix["ld"]] - b24[ix["dec"]] / b24[ix["ld"]]
                df = b25[ix["fec"]] / b25[ix["lf"]] - b24[ix["fec"]] / b24[ix["lf"]]
                if "DEC" in b["melhora"]:
                    self.assertLess(dd, 0)
                if "FEC" in b["melhora"]:
                    self.assertLess(df, 0)
                self.assertFalse(any(x.startswith("variacao_cadastral") for x in b25[ix["alertas"]]))

    def test_evolucao_regressao_a_media_vai_para_o_fim(self):
        """Candidatos com sinal de regressão à média (2024 > 1,2 × a média 2022–2023 do próprio B) nunca vêm antes de um sem o sinal."""
        for chave, cands in self.e["candidatos"].items():
            flags = [bool(b.get("alerta_regressao_media")) for b in cands]
            self.assertEqual(flags, sorted(flags), chave)
            for b in cands:
                if b.get("dec_lim_2022_2023") is not None and not b["alerta_regressao_media"]:
                    self.assertLessEqual(b["dec_lim_2024"], 1.2 * b["dec_lim_2022_2023"] + 1e-6)

    def test_excelencia_sensibilidade_sem_zero_oficial(self):
        ix = self.ix
        for g, ex in self.p["excelencia"].items():
            if not ex["validada"]:
                continue
            alt = ex["sensibilidade"]["sem_valor_oficial_zero"]
            self.assertIsNotNone(alt, g)
            for a in (2024, 2025):
                r = self.rows[(alt["dist"], str(alt["c"]), a)]
                self.assertGreater(min(r[ix["dec"]], r[ix["fec"]]), 0)
            zero = ex["dec"] == 0 or ex["fec"] == 0 or ex["dec_2024"] == 0 or ex["fec_2024"] == 0
            self.assertEqual(bool(ex["alerta"]), zero, g)
            self.assertEqual(alt["mesma"], not zero, g)

    @unittest.skipUnless((CL / "hipoteses.json").exists(), "hipóteses por grupo não geradas")
    def test_hipoteses_v2_inferencia_ajustada(self):
        h = ler(CL / "hipoteses.json")
        self.assertEqual(h["versao"], "hipoteses-cluster-2")
        for r in h["resultados"]:
            if r["veredito"] in ("COMPATIVEL", "NAO_SUSTENTADA", "INCONCLUSIVA"):
                self.assertIsNotNone(r.get("p_ajustado"), r)
                self.assertIsNotNone(r.get("q_ajustado"), r)
                self.assertGreaterEqual(r["q_ajustado"], r["p_ajustado"] - 1e-9)
            if r["veredito"] == "COMPATIVEL":
                self.assertLess(r["q_ajustado"], h["alfa"])
                lo, hi = r["parcial_ic95"]
                self.assertTrue(lo > 0 or hi < 0)
                if r["sinal_esperado"] is not None:
                    self.assertEqual(1 if lo > 0 else -1, r["sinal_esperado"])
        self.assertEqual(len(h["interacoes"]), 8)
        self.assertEqual(sum(h["vereditos"].values()), len(h["resultados"]))

    def test_veredito2_nao_sustentada_exige_equivalencia(self):
        """Regressão (03/12/2026): estimativa pequena com IC largo era 'não sustentada'; agora é inconclusiva."""
        from confiabilidade.hipoteses_cluster import veredito2
        largo = dict(parcial=-0.036, parcial_ic95=[-0.30, 0.19], dentro_dist_ic95=[-0.25, 0.20], q_ajustado=0.97)
        self.assertEqual(veredito2(largo, -1), "INCONCLUSIVA")
        estreito = dict(parcial=0.01, parcial_ic95=[-0.06, 0.08], dentro_dist_ic95=[-0.05, 0.09], q_ajustado=0.9)
        self.assertEqual(veredito2(estreito, -1), "NAO_SUSTENTADA")
        contrario = dict(parcial=0.3, parcial_ic95=[0.2, 0.4], dentro_dist_ic95=[0.1, 0.3], q_ajustado=0.01)
        self.assertEqual(veredito2(contrario, -1), "NAO_SUSTENTADA")
        self.assertEqual(veredito2(contrario, +1), "COMPATIVEL")

    def test_veredito_versao_1_e_referencia_fixa(self):
        """Regressão (04/12/2026): a 'versão 1' era lida do hipoteses.json em disco e mudava a cada reexecução."""
        from confiabilidade.hipoteses_cluster import VEREDITOS_V1
        self.assertEqual(Counter(VEREDITOS_V1.values()), Counter(COMPATIVEL=11, INCONCLUSIVA=28, NAO_SUSTENTADA=1))
        self.assertEqual(VEREDITOS_V1[(1, "H5")], "NAO_SUSTENTADA")
        if (CL / "hipoteses.json").exists():
            for r in ler(CL / "hipoteses.json")["resultados"]:
                if "veredito_versao_1" in r:
                    self.assertEqual(r["veredito_versao_1"], VEREDITOS_V1.get((r["grupo"], r["hipotese"])), r["hipotese"])

    @unittest.skipUnless((CL / "validacao.json").exists(), "validação não publicada")
    def test_validacao_publicada_reconcilia_com_aneel(self):
        v = ler(CL / "validacao.json")
        self.assertEqual(v["reconciliacao"]["divergencias"], 0)
        self.assertEqual(v["reproducao"]["identicas"], v["reproducao"]["atribuicoes"])
        self.assertEqual(v["produto_versao"], self.p["versao"])

    def test_cobertura_documentada(self):
        for a, cob in self.p["cobertura"].items():
            self.assertLessEqual(cob["ambos"], min(cob["contexto"], cob["desfecho"]))
            self.assertLessEqual(cob["contexto"], cob["conjuntos"])
        self.assertGreater(Counter(r[self.ix["cl"]] for r in self.c["linhas"] if r[self.ix["ano"]] == 2024)[0], 0)  # atípicos explícitos


if __name__ == "__main__":
    unittest.main()

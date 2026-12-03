"""Regressões do piloto, com os produtos públicos e as fontes registradas."""
import json
import csv
import unittest
from decimal import Decimal
from pathlib import Path
import pyarrow.parquet as pq
from patrimonio.precos.fontes import HERE
DADOS = HERE / "dados"
WEB = HERE.parents[1] / "web/public/data/2025-12-31/inteligencia-patrimonial"


class PrecificacaoPiloto(unittest.TestCase):
    def test_catalogo_identidade_e_campos_monetarios(self):
        rows = pq.read_table(DADOS / "catalogo_precos_referenciais.parquet").to_pylist()
        self.assertEqual(len(rows),len({r["id"] for r in rows}))
        self.assertTrue(all(r["fonte"] and r["origem"] and r["url"].startswith("https://") for r in rows))
        self.assertTrue(all(r["preco_original"] is not None or r["formula"] for r in rows))

    def test_populacao_e_precos(self):
        rows = pq.read_table(DADOS / "ativos_valorados.parquet").to_pylist()
        self.assertEqual(sum(r["quantidade"] for r in rows),1849830)
        self.assertTrue(all((r["valor_nominal"] is None) == (r["classe"]=="D") for r in rows))
        c = [r for r in rows if r["classe"]=="C"]
        self.assertEqual(sum(r["quantidade"] for r in c),15296)
        self.assertTrue(all(r["MAT"]=="CO" and r["POS"]=="PD" and r["SITCONT"]=="AT1" and r["TUC"]=="255" for r in c))
        for r in c:
            self.assertEqual(r["valor_nominal"],r["quantidade"]*r["preco_nominal"])
            self.assertIn((r["DIST"],r["MUN"]), {(26,"1200401"),(6600,"2501153"),(6600,"2507507")})

    def test_agregados_preservam_escopo_e_base(self):
        produtos=["patrimonio_piloto","patrimonio_distribuidora","patrimonio_municipio","patrimonio_conjunto","patrimonio_area"]
        for produto in produtos:
            rows=pq.read_table(DADOS / (produto+".parquet")).to_pylist()
            self.assertEqual(sum(r["quantidade"] for r in rows),1849830)
            totals={}
            for r in rows:
                if r["classe"]=="C":
                    chave=(r["escopo"],r["data_base_monetaria"])
                    totals[chave]=totals.get(chave,0)+r["valor_nominal"]
                else:
                    self.assertIsNone(r["valor_nominal"])
            self.assertEqual(totals,{("poste instalado","2025-03"):Decimal("3644981.87"),
                                     ("fornecimento de equipamento","2025-08"):Decimal("115000"),
                                     ("fornecimento de equipamento","2025-03"):Decimal("18751800")})

    def test_sem_retrospeccao_monetaria(self):
        rows=json.loads((WEB/"historico.json").read_bytes())
        self.assertEqual(len(rows),12)
        self.assertTrue(all(r["valor_nominal"] is None for r in rows if r["ano"]<2025))
        hs=json.loads((WEB/"hipoteses.json").read_bytes())
        self.assertEqual([r["id"] for r in hs],[f"HP{i:02d}" for i in range(1,11)])
        self.assertTrue(all(r["p_ajustado"] is None for r in hs))

    def test_meses_distintos_e_exports(self):
        cards = json.loads((WEB / "panorama.json").read_bytes())
        epb = next(row for row in cards if row["dist"]==6600)
        self.assertIsNone(epb["subtotal"])
        self.assertEqual(epb["valorados"],13936)
        self.assertEqual(len(epb["parcelas"]),2)
        def ler(nome):
            with (WEB / (nome + ".csv")).open(encoding="utf-8-sig",newline="") as f:
                return list(csv.DictReader(f,delimiter=";"))
        precos = ler("precos-distribuicao")
        self.assertEqual(len(precos),22)
        self.assertEqual(len(ler("postes-valorados")),5)
        cotacoes = ler("proximas-cotacoes")
        top = json.loads((WEB / "proximas-cotacoes.json").read_bytes())
        self.assertEqual(len(top),30)
        self.assertEqual({(r["municipio_ibge"],r["altura"],r["esforco"],r["secao"],int(r["postes"])) for r in cotacoes if int(r["prioridade"])<=10},
                         {(r["municipio_ibge"],r["altura"],r["esforco"],r["secao"],r["postes"]) for r in top})
        for dist in ("26","6585","6600"):
            quantidades = [int(r["postes"]) for r in cotacoes if r["dist"]==dist]
            self.assertEqual(quantidades,sorted(quantidades,reverse=True))

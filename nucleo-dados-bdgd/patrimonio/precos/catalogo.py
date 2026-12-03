"""Catálogo de observações por linha, coluna de preço e versão do recurso original."""
import csv
import json
import re
from decimal import Decimal
from itertools import islice

import pyarrow as pa
import pyarrow.parquet as pq

from .cinep import referencias_cinep
from .fontes import HERE
from .postes import referencias_postes

SIS_URL = "https://www2.aneel.gov.br/cedoc/aren20231058_Proret_Submod_8_1_V2_2.pdf"
SIS = HERE / "fontes" / "sisbase-p-2.2.csv"
DECIMAL = pa.decimal128(26, 12)
COL_MOEDA = ["preco_original", "valor_fabrica", "com", "ca", "joa", "valor_modulo", "preco_atualizado"]
COL_TEXTO = ["id", "recurso", "fonte", "segmento", "escopo", "categoria", "subcategoria",
             "tuc", "a1", "a2", "a3", "a4", "a5", "a6", "modulo", "descricao", "especificacoes",
             "unidade", "data_base", "publicacao", "inicio_vigencia", "fim_vigencia", "regiao",
             "url", "origem", "metodo_atualizacao", "formula", "licenca", "confiabilidade_fonte",
             "limitacoes", "tensao", "fases"]
SCHEMA = pa.schema([(c, pa.string()) for c in COL_TEXTO] + [(c, DECIMAL) for c in COL_MOEDA])
REGIOES = {"Norte":"Norte", "Nordeste":"Nordeste", "CentroOeste":"Centro-Oeste",
           "Sudeste":"Sudeste", "Sul":"Sul", "Brasil":"Brasil"}
PRECOS = re.compile(r"VlrPreco(Estaiamento)?(Norte|Nordeste|CentroOeste|Sudeste|Sul|Brasil)$")


def decimal_br(s):
    return Decimal(s.strip().replace(".", "").replace(",", "."))


def periodo(row):
    indice = row.get("IndiceReferencia")
    if indice:
        mes, ano = indice.split("/")
    else:
        mes = row.get("MesBase") or row.get("Mesbase")
        ano = row.get("AnoBase") or row.get("Anobase")
    if not mes or not ano:
        return None
    if not 1 <= int(mes) <= 12 or len(ano.strip()) != 4:
        raise ValueError(f"Data-base inválida: {mes}/{ano}")
    return f"{int(ano):04d}-{int(mes):02d}"


def bpr(meta, path):
    categoria = meta["nome"].removeprefix("banco-preco-referencia-").removesuffix(".csv")
    with path.open(encoding="utf-8-sig", newline="") as f:
        for numero, raw in enumerate(csv.DictReader(f, delimiter=";"), 1):
            row = {k: v.strip() for k, v in raw.items()}
            precos = [k for k in row if k.startswith("VlrPreco")]
            if any(not PRECOS.fullmatch(k) for k in precos):
                raise ValueError(f"Coluna monetária desconhecida: {meta['id']}")
            spec = {k:v for k,v in row.items() if k not in precos and v and k != "DatGeracaoConjuntoDados"}
            for campo in precos:
                if not row[campo]:
                    continue
                m = PRECOS.fullmatch(campo)
                yield {"id":f"{meta['sha256'][:16]}/{numero}/{campo}", "recurso":meta["id"],
                       "fonte":"BPR " + meta["banco"], "segmento":"transmissão", "escopo":"item do orçamento",
                       "categoria":categoria, "subcategoria":m[1] or row.get("SigClasse") or row.get("SigCLASS"),
                       "descricao":row.get("NomItemModulo") or row.get("NomTipoMIM") or row.get("DscTipoItemDiverso") or categoria.replace("-", " "),
                       "modulo":row.get("SigTipoModuloEquipamento") or row.get("SigTipoModuloManobra"),
                       "tensao":row.get("NomTipoTensao") or row.get("DscTipoTensao"),
                       "especificacoes":json.dumps(spec, ensure_ascii=False, sort_keys=True),
                       "unidade":row.get("DscMedida") or row.get("DscUnidade") or None,
                       "preco_original":decimal_br(row[campo]), "data_base":periodo(row),
                       "publicacao":meta["versao"][:10], "regiao":REGIOES[m[2]], "url":meta["url"],
                       "origem":f"registro {numero}, {campo}", "licenca":meta["licenca"],
                       "metodo_atualizacao":row.get("NomFormula") or "Paramétricas REH 758/2009 e 2.514/2019",
                       "confiabilidade_fonte":"Banco regulatório publicado",
                       "limitacoes":"Referência de transmissão. Conferir unidade, composição e data-base antes de qualquer comparação."}


def sisbase():
    from patrimonio.parquet import hashfile
    digest = hashfile(SIS)
    with SIS.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            codigo, x = r["modulo"], r["valor_ou_formula"]
            formula = "*" in x
            yield {"id":f"sisbase-p/{digest[:16]}/{codigo}", "recurso":"sisbase-p", "fonte":"SISBASE-P",
                   "segmento":"permissionária abrangida pelo PRORET 8.1", "escopo":"módulo instalado",
                   "categoria":r["categoria"], "descricao":r["descricao"], "modulo":codigo,
                   "fases":r["fases"] or None, "tensao":r["tensao"], "unidade":r["unidade"],
                   "data_base":"2011-09", "valor_modulo":None if formula else Decimal(x),
                   "preco_original":None if formula else Decimal(x), "formula":x if formula else None,
                   "especificacoes":json.dumps({"fases":r["fases"],"tensao":r["tensao"]}, ensure_ascii=False),
                   "origem":f"Anexo II, p. {r['pagina']}, {codigo}", "url":f"{SIS_URL}#page={r['pagina']}",
                   "metodo_atualizacao":"PRORET 8.1, §§ 94–95, fórmula paramétrica por família",
                   "licenca":"Ato normativo público", "confiabilidade_fonte":"Anexo regulatório 2.2",
                   "limitacoes":"Aplicabilidade conforme §§ 1–2. Os componentes incorporados dependem do módulo."}


CAMPO_URL = "https://cdn-amm.diariomunicipal.org/publicacoes/2024/11/8/13657_25fb7290-edd5-4bc9-b1e4-a93523ea59f3_2024-11-08.pdf"
CAMPO_SHA = "c0b73a21cbb4fd21cf554809df59117523dd15bb194fc055daa323e6e659c6ad"


def compras():
    with (HERE / "fontes" / "campo-verde-2024.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            limite = "Ata de fornecimento em Campo Verde/MT. Representatividade fora da aquisição sem validação."
            if not r["primario_kv"]:
                limite += " Tensão primária ambígua no item 09 (13,8,5 kV)."
            yield {"id":f"campo-verde/{CAMPO_SHA[:16]}/{r['item']}", "recurso":"campo-verde",
                   "fonte":"Pregão 094/2024, Campo Verde", "segmento":"compras públicas municipais",
                   "escopo":"fornecimento de equipamento", "categoria":"trafo_dist",
                   "descricao":f"Transformador de {r['kva']} kVA · secundário {r['secundario_v']} V",
                   "especificacoes":json.dumps({k:r[k] for k in ["kva","primario_kv","secundario_v","fases"]}),
                   "tensao":r["primario_kv"] or None, "fases":r["fases"], "unidade":"un",
                   "preco_original":Decimal(r["preco"]), "data_base":"2024-11", "publicacao":"2024-11-08",
                   "inicio_vigencia":"2024-11-07", "fim_vigencia":"2025-11-07", "regiao":"Campo Verde/MT",
                   "origem":f"Ata {r['ata']}/2024, item {r['item']}, p. {r['pagina']}",
                   "url":f"{CAMPO_URL}#page={r['pagina']}", "metodo_atualizacao":"Valor nominal registrado na ata",
                   "licenca":"Extrato de ato público", "confiabilidade_fonte":"Preço registrado em ata", "limitacoes":limite}


def escrever_catalogo(destino, metas, cache):
    def registros():
        yield from sisbase()
        yield from compras()
        yield from referencias_postes()
        yield from referencias_cinep()
        for r in metas:
            if r["formato"] == "CSV":
                yield from bpr(r, cache / r["sha256"])
    it = registros()
    with pq.ParquetWriter(destino, SCHEMA, compression="zstd") as writer:
        while lote := list(islice(it, 2048)):
            writer.write_table(pa.Table.from_pylist(lote, schema=SCHEMA))


if __name__ == "__main__":
    import argparse
    from pathlib import Path
    from tempfile import TemporaryDirectory
    from .fontes import adquirir
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cache", type=Path, required=True)
    p.add_argument("--saida", type=Path, default=HERE / "dados/catalogo_precos_referenciais.parquet")
    args = p.parse_args()
    args.saida.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.saida.parent) as tmp:
        arquivo = Path(tmp) / "catalogo.parquet"
        escrever_catalogo(arquivo, adquirir(args.cache), args.cache)
        arquivo.replace(args.saida)

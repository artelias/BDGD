"""Preços de proposta da Construpav para a Vila dos Pescadores, João Pessoa/PB."""
from decimal import Decimal
import json

URL = "https://www.cinep.pb.gov.br/portal/wp-content/uploads/2025/09/03.-PROPOSTA-DE-PRECO-CONSTRUPAV-PARTE-II.pdf"
SHA256 = "78abb4b958b9badddd20581b6c0a161e7e616261eef541c20e5317d3c657949e"
FONTE = "CINEP/PB · Vila dos Pescadores · proposta Construpav"


def referencias_cinep():
    trafo = {"kva": 75, "fases": 3, "classe_kv": 15, "secundario_v": "220/127",
             "frequencia_hz": 60, "isolamento": "óleo mineral", "municipio": "2507507"}
    cabo = {"fases": 3, "secao_fase_mm2": 35, "secao_neutro_mm2": 35,
            "material_fase": "CA", "material_neutro": "CAL", "municipio": "2507507"}
    itens = [
        ("9.1/00007611", 96, "trafo_dist", "Transformador trifásico de 75 kVA · 220/127 V",
         "fornecimento de equipamento", "un", "15525.00", trafo),
        ("9.1", 96, "trafo_dist", "Transformador trifásico de 75 kVA em poste · 220/127 V",
         "fornecimento e instalação sem suporte", "un", "16013.36", trafo),
        ("9.2", 96, "condutores", "Cabo multiplexado de alumínio CA/CAL · 3 × 35 + 35 mm²",
         "fornecimento de cabo", "m", "30.00", cabo),
    ]
    for item, altura, esforco, preco in [("9.5",12,600,"2000.00"),("9.6",11,300,"1300.00")]:
        spec = {"municipio":"2507507","material":"CO","secao":"DT","altura_m":altura,
                "esforco_dan":esforco,"tipo_construtivo":"B","material_unitario":preco}
        itens.append((item,97,"postes",f"Poste de concreto duplo T · {altura} m · {esforco} daN · tipo B",
                      "fornecimento de equipamento","un",preco,spec))
    for item, pag, categoria, descricao, escopo, un, preco, spec in itens:
        yield {"id":f"cinep/{SHA256[:16]}/{item}","fonte":FONTE,"recurso":"cinep-vila-pescadores",
               "segmento":"proposta comercial em licitação pública","categoria":categoria,"escopo":escopo,
               "descricao":descricao,"especificacoes":json.dumps(spec,ensure_ascii=False),"unidade":un,
               "preco_original":Decimal(preco),"data_base":"2025-03","regiao":"João Pessoa/PB",
               "tuc":"255" if categoria=="postes" else None,
               "tensao":"15 kV" if categoria=="trafo_dist" else None,
               "fases":"3" if categoria in ("trafo_dist","condutores") else None,
               "origem":f"PDF p. {pag}, item {item}, composição antes de BDI; documento assinado em 27/08/2025",
               "url":f"{URL}#page={pag}","metodo_atualizacao":"Nominal na base declarada da planilha (março/2025)",
               "licenca":"Documento público de licitação","confiabilidade_fonte":"Preço de proposta de obra",
               "limitacoes":"Preço direto da proposta para a obra, antes do BDI. Escala e condições da distribuidora desconhecidas. "
                   + {"postes":"O código 00004120 se repete. O item e a descrição identificam o modelo. Tipo B sem validação individual na BDGD.",
                      "trafo_dist":"O fornecimento está incluído na composição instalada. Suporte excluído. Ficha disponível para consulta.",
                      "condutores":"Comparação requer liga no neutro e formação compatível. Preço por metro do cabo completo."}[categoria]}

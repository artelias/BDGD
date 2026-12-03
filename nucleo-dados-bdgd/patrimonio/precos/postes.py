"""Referências complementares locais. O escopo de fornecimento não cobre instalação."""
from decimal import Decimal
import json
from pathlib import Path

from .fontes import HERE

PB_URL = "https://www-storage.voxtecnologia.com.br/?f=334&i=publicado_107153_2025-08-29_557c929fdb8fc7807234325245d439e4.pdf&m=sigpub.publicacao"
AC_URL = "https://licitacao.ac.gov.br/cpl/sie/fotos/PARACER%20TECNICO%20-%20LPI%20N%C2%BA%2003%202025%20CEC%2001%20-%20CONCORR%C3%8ANCIA%20ELETR%C3%94NICA%20N%C2%BA%2090086%202025%20SEHURB%20FONPLATA.pdf"
PB_SHA = "8286391f3ba9d25e1986d255324a617281fbd09c4a13caf9f5dbe77c1f10154d"
AC_SHA = "e851589659de32c0888212a5f9f55c5d21528f2d09e73c38816d46c41811a8ae"
# Seção, altura e esforço são os três discriminantes da especificação local.
# Valores com BDI do orçamento SEHURB; coluna da proposta preservada para confronto.
FICHAS = [
    ("2501153","DT",9,300,"92","2300",None,None,None),
    ("2501153","CI",12,300,"93","3350",None,None,None),
    ("2501153","DT",10,600,"94","2500",None,None,None),
    ("1200401","CI",9,300,"9.1.1+9.1.2","1284.04","945.34","1181.91","899.81"),
    ("1200401","CI",11,300,"9.1.5+9.1.6","1721.67","1044.98","1584.73","991.70"),
]


def referencias_postes():
    for mun,sec,altura,esforco,item,bem,serv,proposta_bem,proposta_serv in FICHAS:
        ac = serv is not None
        total = Decimal(bem) + Decimal(serv) if ac else None
        spec = {"municipio":mun, "material":"CO", "secao":sec, "altura_m":altura, "esforco_dan":esforco,
                "material_unitario":bem, "assentamento_unitario":serv, "proposta_material":proposta_bem,
                "proposta_assentamento":proposta_serv}
        digest = AC_SHA if ac else PB_SHA
        yield {"id":f"poste/{digest[:16]}/{item}", "recurso":"rio-branco" if ac else "areia-baraunas",
               "fonte":"SEHURB/AC · Concorrência 90086/2025" if ac else "Areia de Baraúnas · Ata RP 00002/2025",
               "segmento":"orçamento público local" if ac else "compras públicas municipais",
               "escopo":"poste instalado" if ac else "fornecimento de equipamento",
               "categoria":"postes","descricao":f"Poste de concreto {'circular' if sec=='CI' else 'duplo T'} · {altura} m · {esforco} daN",
               "especificacoes":json.dumps(spec,ensure_ascii=False),"unidade":"un",
               "preco_original":total if ac else Decimal(bem), "valor_modulo":total,
               "data_base":"2025-03" if ac else "2025-08","publicacao":None if ac else "2025-09-01",
               "regiao":"Rio Branco/AC" if ac else "Areia de Baraúnas/PB",
               "origem":f"planilha p. 7, itens {item}, unitários com BDI" if ac else f"p. 54, item {item}",
               "url":(AC_URL+"#page=7") if ac else (PB_URL+"#page=54"),
               "metodo_atualizacao":"Preço nominal no mês-base da fonte","licenca":"Documento público de licitação",
               "confiabilidade_fonte":"Orçamento de referência da obra" if ac else "Preço registrado em ata",
               "limitacoes":("Assentamento com base concretada da obra. Fundação real e escala da concessionária desconhecidas. "
                             "Sem condutores, cruzetas, retirada ou recomposição de pavimento." if ac else
                             "Somente fornecimento. Ata municipal, volume e condições comerciais da distribuidora desconhecidos.")}

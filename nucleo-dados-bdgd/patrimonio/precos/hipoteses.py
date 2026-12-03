"""Registro pré-especificado das hipóteses e do parecer de elegibilidade deste piloto."""
FAMILIAS = [
    ("Capital por consumidor", "menor DEC", "menor FEC", "Cobertura insuficiente do patrimônio total."),
    ("Valor de infraestrutura por km", "DEC", "FEC", "As referências locais cobrem componentes diferentes."),
    ("Expansão física valorada", "redução do DEC", "redução do FEC", "Falta uma série de estoques técnicos valorados a preços constantes."),
    ("Composição patrimonial", "DEC", "FEC", "Somente postes apresentam correspondência."),
    ("Valor de proteção por alimentador", "menor DEC", "FEC", "Os equipamentos de proteção permanecem sem preço aplicável."),
]


def hipoteses_piloto():
    return [{"id": f"HP{2*i+j:02}", "variavel": var, "indicador": ind, "motivo": motivo,
             "status": "NAO_TESTAVEL_PILOTO_2025", "coeficiente": None, "p_ajustado": None}
            for i, (var, dec, fec, motivo) in enumerate(FAMILIAS)
            for j, ind in enumerate((dec, fec), 1)]

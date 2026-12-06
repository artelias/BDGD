"""Indicadores por objeto de infraestrutura (Explorar > Infraestrutura > cartão Todos).

Lê SOMENTE produtos já publicados e reconciliados (nenhum reprocessamento da BDGD):
  - inventario/nacional/{sub,ctmt,ctat,conj}.json  (vínculos oficiais deduplicados, 77_conceitos + 91_infra_nacional_web)
  - inventario/atributos/{sub,conj}.json           (NUC-48: área do polígono original, com motivo de N/D e alerta)
  - inventario/atributos/*_municipio*.json          (NUC-49: município espacial, malha IBGE 2025)
  - ../confiabilidade/clusters/conjuntos.json       (DEC/FEC 2025 da apuração ANEEL, produto validado da frente de Confiabilidade:
                                                     NUC-39..45; junção exata por (DIST, código do conjunto))
e grava infraestrutura/indicadores/<tipo>.json, em colunas, com uma linha por objeto REAL (os baldes SEM_VINCULO, SEM_CODIGO e
NA não são objetos e ficam fora do ranking, com a contagem registrada). Razões são calculadas aqui, uma vez, sobre os valores
publicados; o navegador só filtra pelo escopo e ordena. Nada é estimado: sem denominador, o valor é N/D com motivo.

Regra de nulos das contagens e extensões do inventário: nulo = nenhum registro vinculado ao objeto. Se NENHUM objeto da DIST
tem registro daquele ativo, não há como distinguir zero de ausência da tabela: o valor fica N/D na DIST inteira (motivo
SEM_ATIVO_NA_DIST). Caso contrário, nulo vira zero comprovado (a DIST tem o ativo, só não ligado a este objeto).

Uso: python 98_indicadores_infra.py web/public/data/2025-12-31
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

ESPECIAIS = {"SEM_VINCULO", "SEM_CODIGO", "NA"}
VERSAO = "indicadores-infra-2025-12-31/1"

MOTIVOS = {
    "SEM_ATIVO_NA_DIST": "nenhum registro deste ativo vinculado a objetos na distribuidora (zero e ausência não se distinguem)",
    "DENOMINADOR_ZERO": "denominador zero: a razão não é definida",
    "DENOMINADOR_ND": "denominador sem valor (N/D)",
    "NUMERADOR_ND": "numerador sem valor (N/D)",
    "SEM_POLIGONO": "objeto sem polígono na camada da BDGD 2025",
    "SEM_REDE_MT": "nenhum trecho de rede MT com geometria nos alimentadores vinculados",
    "SEM_ALIMENTADOR": "subestação sem alimentador vinculado (nenhum CTMT com CTMT.SUB = subestação)",
    "SEM_TRECHO": "circuito sem trecho de rede com geometria",
    "SEM_APURACAO_2025": "conjunto sem apuração ANEEL de continuidade em 2025 com o mesmo código na distribuidora",
    "APURACAO_PARCIAL": "apuração ANEEL de 2025 com menos de 12 meses: não comparável com o ano completo, fica fora do ranking",
    "LIMITE_ND": "limite regulatório ausente ou zero: a razão valor ÷ limite não é definida",
}

ANO_CONTINUIDADE = 2025


def continuidade(web):
    """DEC/FEC por conjunto (ano 2025) do produto publicado da Confiabilidade. Só o desfecho elegível (`des`: apuração de 12 meses)
    entra no ranking; apuração parcial fica N/D com motivo. Nada é recalculado: DEC, FEC e limites são os valores ANEEL publicados."""
    p = web.parent / "confiabilidade" / "clusters" / "conjuntos.json"
    x = carregar(p)
    ix = {c: i for i, c in enumerate(x["campos"])}
    linhas = {}
    for r in x["linhas"]:
        if r[ix["ano"]] == ANO_CONTINUIDADE:
            chave = (r[ix["dist"]], str(r[ix["c"]]))
            assert chave not in linhas, ("conjunto-ano duplicado na apuração", chave)
            linhas[chave] = {k: r[ix[k]] for k in ("dec", "fec", "ld", "lf", "des")}
    return x["versao"], linhas


def indicador_continuidade(cont, campo, limite=None):
    """valor do conjunto (ou valor ÷ limite) com as regras de elegibilidade da Confiabilidade"""
    def f(reais, ci, cols):
        vals, mot = [], {}
        for k, r in enumerate(reais):
            x = cont.get((r[ci["dist"]], str(r[ci["chave"]])))
            if x is None:
                vals.append(None); mot[k] = "SEM_APURACAO_2025"; continue
            if not x["des"]:
                vals.append(None); mot[k] = "APURACAO_PARCIAL"; continue
            v = x[campo]
            if v is None:
                vals.append(None); mot[k] = "NUMERADOR_ND"; continue
            if limite is None:
                vals.append(float(v)); continue
            lim = x[limite]
            if not lim:
                vals.append(None); mot[k] = "LIMITE_ND"; continue
            vals.append(sig(v / lim))
        return vals, mot
    return f


def sig(x):
    """razão com 12 algarismos significativos (abaixo da precisão das parcelas publicadas; não altera nenhuma ordenação)"""
    return None if x is None else float(f"{x:.12g}")


def carregar(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def base(web, tipo):
    nac = carregar(web / "inventario" / "nacional" / f"{tipo}.json")
    cols = nac["cols"]
    ci = {c: i for i, c in enumerate(cols)}
    reais = [r for r in nac["rows"] if str(r[ci["chave"]]) not in ESPECIAIS]
    excl = len(nac["rows"]) - len(reais)
    return nac, ci, reais, excl


def coluna_contagem(reais, ci, campo):
    """valores do inventário com a regra de nulos por DIST; devolve (valores, motivos)"""
    if campo not in ci:
        return None, None
    i, idist = ci[campo], ci["dist"]
    tem = defaultdict(bool)
    for r in reais:
        if r[i] is not None:
            tem[r[idist]] = True
    vals, mot = [], {}
    for k, r in enumerate(reais):
        v = r[i]
        if v is None:
            if tem[r[idist]]:
                v = 0
            else:
                mot[k] = "SEM_ATIVO_NA_DIST"
        vals.append(None if v is None else (float(v) if isinstance(v, str) else v))
    return vals, mot


def razao(num, den, mnum, mden):
    vals, mot = [], {}
    for k, (a, b) in enumerate(zip(num, den)):
        if a is None:
            vals.append(None); mot[k] = "NUMERADOR_ND"
        elif b is None:
            vals.append(None); mot[k] = "DENOMINADOR_ND"
        elif b == 0:
            vals.append(None); mot[k] = "DENOMINADOR_ZERO"
        else:
            vals.append(sig(a / b))
    return vals, mot


def soma(*cols):
    out, mot = [], {}
    for k, xs in enumerate(zip(*[c[0] for c in cols])):
        if any(x is None for x in xs):
            out.append(None); mot[k] = "SEM_ATIVO_NA_DIST"
        else:
            out.append(sum(xs))
    return out, mot


def por_chave(prod, campo_idx):
    return {(r[0], str(r[1])): r for r in prod["rows"]}, campo_idx


def montar(web, tipo, defs, indisponiveis):
    nac, ci, reais, excl = base(web, tipo)
    cols = {}
    for d in defs:
        v, m = d["calc"](reais, ci, cols)
        cols[d["id"]] = (v, m)
    inds, valores, nd = [], {}, {}
    for d in defs:
        if d.get("interno"):
            continue
        v, m = cols[d["id"]]
        com = sum(1 for x in v if x is not None)
        inds.append({k: d[k] for k in ("id", "rotulo", "unidade", "formula", "fonte", "aditivo", "nota", "componentes") if k in d} |
                    {"cobertura": {"objetos": len(v), "com_valor": com, "nd": len(v) - com}})
        valores[d["id"]] = v
        if m:
            nd[d["id"]] = {str(k): c for k, c in m.items()}
    obj = {"dist": [r[ci["dist"]] for r in reais], "chave": [str(r[ci["chave"]]) for r in reais], "nome": [r[ci["nome"]] or "" for r in reais]}
    # campos do cadastro para os mesmos recortes do cartão Todos: categoria dos cartões (POS da SUB, TEN_NOM do circuito) e a SUB do
    # alimentador (recorte universal por subestação, CTMT.SUB)
    cat = {"sub": "pos", "ctmt": "ten_nom", "ctat": "ten_nom"}.get(tipo)
    if cat in ci:
        obj["cat"] = [None if r[ci[cat]] is None else str(r[ci[cat]]) for r in reais]
    if tipo == "ctmt":
        obj["sub"] = [None if r[ci["sub"]] is None else str(r[ci["sub"]]) for r in reais]
    return {"versao": VERSAO, "tipo": tipo, "data_base": "2025-12-31",
            "fonte": f"inventario/nacional/{tipo}.json ({nac['versao']}) e produtos NUC-48/49 por chave (DIST, código)",
            "regra_nulos": __doc__.split("Regra de nulos")[1].split("Uso:")[0].strip().replace("\n", " "),
            "excluidos": {"baldes_sem_vinculo": excl, "nota": "SEM_VINCULO, SEM_CODIGO e NA não são objetos e não entram no ranking"},
            "dists": sorted(set(obj["dist"])), "indicadores": inds, "indisponiveis": indisponiveis, "motivos": MOTIVOS,
            "objetos": obj, "valores": valores, "nd": nd}


def inv(campo):
    return lambda reais, ci, cols: coluna_contagem(reais, ci, campo)


def de(a, b):
    return lambda reais, ci, cols: razao(cols[a][0], cols[b][0], cols[a][1], cols[b][1])


def ratio(a, b):
    """razão com os componentes declarados (a tela mostra numerador e denominador ao lado do quociente)"""
    return dict(calc=de(a, b), componentes=[a, b])


def parcela_municipios(prod, tipo, web, qual):
    """NUC-66 (auditoria 03/12): separa a extensão em OUTROS municípios identificados da extensão SEM município atribuído.
    Fonte exata: territorial/municipio_espacial/<tipo>/<dist>.json (km por município de cada circuito) e km/km_sem_municipio do
    produto por objeto. outros = Σ km dos municípios que não são o predominante ÷ km total; sem = km sem município ÷ km total."""
    det = {}
    for f in (web / "territorial" / "municipio_espacial" / tipo).glob("*.json"):
        x = carregar(f)
        for c, lst in x["objetos"].items():
            det[(x["dist"], str(c))] = lst
    ik, isem = prod["campos"].index("km"), prod["campos"].index("km_sem_municipio")
    por = {(r[0], str(r[1])): r for r in prod["rows"]}

    def f(reais, ci, cols):
        vals, mot = [], {}
        for k, r in enumerate(reais):
            chave = (r[ci["dist"]], str(r[ci["chave"]]))
            x = por.get(chave)
            if not x or not x[ik]:
                vals.append(None); mot[k] = "SEM_TRECHO"; continue
            if qual == "sem":
                vals.append(sig(x[isem] / x[ik])); continue
            kms = sorted((m[1] for m in det.get(chave, [])), reverse=True)
            vals.append(sig(sum(kms[1:]) / x[ik]) if kms else 0.0)
        return vals, mot
    return f


def atributo(prod, campo, chave_motivo=None, motivo_padrao="SEM_POLIGONO", alerta=None, transf=None):
    """valor por chave (DIST, código) de um produto por objeto; ausente/nulo -> N/D com o motivo publicado"""
    m = {(r[0], str(r[1])): r for r in prod["rows"]}
    i = prod["campos"].index(campo)
    im = prod["campos"].index(chave_motivo) if chave_motivo and chave_motivo in prod["campos"] else None

    def f(reais, ci, cols):
        vals, mot = [], {}
        for k, r in enumerate(reais):
            x = m.get((r[ci["dist"]], str(r[ci["chave"]])))
            v = None if x is None else x[i]
            if v is not None and transf:
                v = transf(v)
            vals.append(v)
            if v is None:
                mot[k] = (x[im] if (x is not None and im is not None and x[im]) else motivo_padrao)
        return vals, mot
    return f


def sem_alimentador(calc):
    """SUB sem nenhum alimentador: o motivo do N/D é a ausência de alimentador, não a falta de geometria"""
    def f(reais, ci, cols):
        vals, mot = calc(reais, ci, cols)
        for k in list(mot):
            if cols["alimentadores"][0][k] == 0:
                mot[k] = "SEM_ALIMENTADOR"
        return vals, mot
    return f


LIMIAR_ALERTA_KM = 0.1   # 100 m de rede MT: abaixo disso a razão consumidores/km é sinalizada (não excluída)


def universo(web, tipo, doc, area_conj):
    """População de cada produto, explícita (auditoria 03/12): objetos da BDGD 2025 com cadastro, distribuidoras com o cadastro
    sobre as 99 e, nos conjuntos, os códigos que só existem no histórico de continuidade ANEEL (sem 2025)."""
    u = {"objetos": len(doc["objetos"]["chave"]), "distribuidoras_com_cadastro": len(doc["dists"]), "distribuidoras_total": 99}
    nomes = {"sub": "subestações", "ctmt": "alimentadores", "ctat": "circuitos AT", "conj": "conjuntos"}
    n = f"{u['objetos']:,}".replace(",", ".")
    u["nota"] = f"Universo: {n} {nomes[tipo]} com cadastro na BDGD 2025, em {u['distribuidoras_com_cadastro']} das 99 distribuidoras"
    if u["distribuidoras_com_cadastro"] < 99:
        u["nota"] += "; as demais publicaram a tabela vazia (entidade inexistente no GDB), o que não significa infraestrutura zero"
    if tipo == "conj":
        dentro = set(zip(doc["objetos"]["dist"], doc["objetos"]["chave"]))
        fora = [(r[0], str(r[1])) for r in area_conj["rows"] if (r[0], str(r[1])) not in dentro]
        ult = {}
        for f in (web.parent / "confiabilidade" / "distribuidoras").glob("*.json"):
            x = carregar(f)
            for c in x["conjuntos"]:
                if (x["dist"], str(c["c"])) in fora and c.get("a"):
                    a = max(c["a"]); ult[a] = ult.get(a, 0) + 1
        u["historico_sem_2025"] = {"codigos": len(fora), "ultimo_ano": dict(sorted(ult.items())),
                                   "fonte": "confiabilidade/distribuidoras/<dist>.json (apuração ANEEL 2022–2025)"}
        u["nota"] += (f". Outros {len(fora)} códigos de conjunto aparecem só na apuração ANEEL de 2022 a 2024 (último ano: "
                      + ", ".join(f"{a}: {n}" for a, n in sorted(ult.items())) + "); não existem na BDGD 2025 nem na apuração de 2025 "
                      "(provavelmente extintos ou renumerados) e por isso não têm inventário, área nem indicador")
    return u


def principal(web):
    out = web / "infraestrutura" / "indicadores"
    out.mkdir(parents=True, exist_ok=True)
    A = lambda n: carregar(web / "inventario" / "atributos" / n)
    area_sub, area_conj = A("sub.json"), A("conj.json")
    atend, mct, mat = A("sub_municipio_atendido.json"), A("ctmt_municipio.json"), A("ctat_municipio.json")
    # motivos textuais publicados pela NUC-48 entram no dicionário de motivos com a própria chave
    for prod in (area_sub, area_conj):
        im = prod["campos"].index("motivo")
        for r in prod["rows"]:
            if r[im]:
                MOTIVOS.setdefault(r[im], r[im])
    alertas_sub = {(r[0], str(r[1])): r[4] for r in area_sub["rows"] if r[4]}
    versao_cont, cont = continuidade(web)
    FC = f"Confiabilidade: apuração ANEEL de continuidade {ANO_CONTINUIDADE} por conjunto ({versao_cont}), junção por (DIST, código)"
    nao_cont = dict(aditivo=False, nota="indicador de continuidade: não se soma entre conjuntos (média ponderada por consumidores exigiria a base de apuração)")

    FI = "inventário por objeto (vínculo oficial deduplicado, BDGD 2025)"
    FM = "NUC-49: rede rateada por município na malha IBGE 2025 (geometria original)"
    adit = dict(aditivo=True, nota="soma entre objetos = total dos objetos (cada registro tem um único objeto)")
    nao = dict(aditivo=False, nota="razão ou contagem distinta: não se soma entre objetos")
    defs = {
        "sub": [
            dict(id="consumidores", rotulo="Consumidores atendidos", unidade="UC", formula="UCs ativas com UCBT/UCMT/UCAT.SUB = subestação", fonte=FI, calc=inv("consumidores"), **adit),
            dict(id="alimentadores", rotulo="Alimentadores", unidade="itens", formula="CTMT com CTMT.SUB = subestação", fonte=FI, calc=inv("alimentadores"), **adit),
            dict(id="rede_mt_km", rotulo="Rede MT associada", unidade="km", formula="Σ COMP dos trechos SSDMT com SSDMT.SUB = subestação", fonte=FI, calc=inv("rede_mt_km"), **adit),
            dict(id="trafo_forca", rotulo="Transformadores de força", unidade="itens", formula="EQTRAT + EQTRMT com TUC 570, via a instalação vinculada à subestação", fonte=FI, calc=inv("trafo_forca"), **adit),
            dict(id="_disj", interno=True, calc=inv("disjuntores")), dict(id="_rel", interno=True, calc=inv("religadores")), dict(id="_ch", interno=True, calc=inv("chaves")),
            dict(id="protecao", rotulo="Equipamentos de proteção e manobra (chaves + religadores + disjuntores)", unidade="itens",
                 formula="EQSE TUC 160 (chave) + TUC 345 (religador) + TUC 210 (disjuntor) vinculados à subestação; N/D se algum dos três não tem registro na distribuidora",
                 fonte=FI, calc=lambda reais, ci, cols: soma(cols["_ch"], cols["_rel"], cols["_disj"]), **adit),
            dict(id="area_m2", rotulo="Área física da instalação", unidade="m²", formula="área geodésica (GRS80) do polígono original da SUB", fonte="NUC-48: polígono SUB da BDGD 2025",
                 calc=atributo(area_sub, "area_m2", "motivo"), aditivo=True, nota="soma = área acumulada das instalações listadas (área ocupada, não área atendida)"),
            dict(id="municipios_atendidos", rotulo="Municípios atendidos", unidade="municípios", formula="municípios com km de rede MT dos alimentadores da subestação (CTMT.SUB)", fonte=FM,
                 calc=sem_alimentador(atributo(atend, "n_municipios", motivo_padrao="SEM_REDE_MT")), **nao),
            dict(id="consumidores_por_alimentador", rotulo="Consumidores por alimentador", unidade="UC/alimentador", formula="consumidores ÷ alimentadores", fonte=FI, **ratio("consumidores", "alimentadores"), **nao),
            dict(id="km_mt_por_consumidor", rotulo="Rede MT por consumidor", unidade="km/UC", formula="rede MT (km) ÷ consumidores", fonte=FI, **ratio("rede_mt_km", "consumidores"), **nao),
            dict(id="disjuntores", rotulo="Disjuntores", unidade="itens", formula="EQSE TUC 210 vinculados", fonte=FI, calc=inv("disjuntores"), **adit),
            dict(id="religadores", rotulo="Religadores", unidade="itens", formula="EQSE TUC 345 vinculados", fonte=FI, calc=inv("religadores"), **adit),
            dict(id="chaves", rotulo="Chaves", unidade="itens", formula="EQSE TUC 160 vinculados", fonte=FI, calc=inv("chaves"), **adit),
        ],
        "ctmt": [
            dict(id="rede_mt_km", rotulo="Extensão da rede MT", unidade="km", formula="Σ COMP dos trechos SSDMT com SSDMT.CTMT = alimentador", fonte=FI, calc=inv("rede_mt_km"), **adit),
            dict(id="rede_bt_km", rotulo="Extensão da rede BT associada", unidade="km", formula="Σ COMP dos trechos SSDBT com SSDBT.CTMT = alimentador", fonte=FI, calc=inv("rede_bt_km"), **adit),
            dict(id="consumidores", rotulo="Consumidores atendidos", unidade="UC", formula="UCs ativas com CTMT = alimentador", fonte=FI, calc=inv("consumidores"), **adit),
            dict(id="consumidores_por_km_mt", rotulo="Consumidores por km de rede MT", unidade="UC/km", formula="consumidores ÷ rede MT (km)", fonte=FI, **ratio("consumidores", "rede_mt_km"), **nao),
            dict(id="trafo_dist", rotulo="Transformadores associados", unidade="itens", formula="EQTRMT TUC 565 via a instalação UNTRMT do alimentador", fonte=FI, calc=inv("trafo_dist"), **adit),
            dict(id="trafo_dist_kva", rotulo="Potência associada", unidade="kVA", formula="Σ POT_NOM dos transformadores de distribuição associados", fonte=FI, calc=inv("trafo_dist_kva"), **adit),
            dict(id="religadores", rotulo="Religadores", unidade="itens", formula="EQSE TUC 345 vinculados", fonte=FI, calc=inv("religadores"), **adit),
            dict(id="chaves", rotulo="Chaves", unidade="itens", formula="EQSE TUC 160 vinculados", fonte=FI, calc=inv("chaves"), **adit),
            dict(id="reguladores", rotulo="Reguladores", unidade="itens", formula="EQRE vinculados", fonte=FI, calc=inv("reguladores"), **adit),
            dict(id="municipios", rotulo="Municípios atravessados", unidade="municípios", formula="municípios com extensão > 0 da rede MT do alimentador", fonte=FM,
                 calc=atributo(mct, "n_municipios", motivo_padrao="SEM_TRECHO"), **nao),
            dict(id="pct_outros_municipios", rotulo="Extensão em outros municípios (identificados)", unidade="%",
                 formula="km da rede MT em municípios diferentes do predominante ÷ km total do alimentador; trechos sem município atribuído NÃO entram (ver o indicador seguinte)", fonte=FM,
                 calc=parcela_municipios(mct, "ctmt", web, "outros"), **nao),
            dict(id="pct_sem_municipio", rotulo="Extensão sem município atribuído", unidade="%",
                 formula="km da rede MT sem geometria, fora da malha IBGE ou na divisa ÷ km total do alimentador (não é travessia intermunicipal)", fonte=FM,
                 calc=parcela_municipios(mct, "ctmt", web, "sem"), **nao),
        ],
        "ctat": [
            dict(id="rede_at_km", rotulo="Extensão da rede AT", unidade="km", formula="Σ COMP dos trechos SSDAT com SSDAT.CTAT = circuito", fonte=FI, calc=inv("rede_at_km"), **adit),
            dict(id="consumidores", rotulo="Consumidores AT atendidos", unidade="UC", formula="UCAT ativas com CTAT = circuito", fonte=FI, calc=inv("consumidores"), **adit),
            dict(id="geradores", rotulo="Geradores AT", unidade="itens", formula="UGAT ativas com CTAT = circuito", fonte=FI, calc=inv("geradores"), **adit),
            dict(id="municipios", rotulo="Municípios atravessados", unidade="municípios", formula="municípios com extensão > 0 da rede AT do circuito", fonte=FM,
                 calc=atributo(mat, "n_municipios", motivo_padrao="SEM_TRECHO"), **nao),
            dict(id="pct_outros_municipios", rotulo="Extensão em outros municípios (identificados)", unidade="%",
                 formula="km da rede AT em municípios diferentes do predominante ÷ km total do circuito; trechos sem município atribuído NÃO entram", fonte=FM,
                 calc=parcela_municipios(mat, "ctat", web, "outros"), **nao),
            dict(id="pct_sem_municipio", rotulo="Extensão sem município atribuído", unidade="%",
                 formula="km da rede AT sem geometria, fora da malha IBGE ou na divisa ÷ km total do circuito (não é travessia intermunicipal)", fonte=FM,
                 calc=parcela_municipios(mat, "ctat", web, "sem"), **nao),
        ],
        "conj": [
            dict(id="rede_mt_km", rotulo="Extensão da rede MT", unidade="km", formula="Σ COMP dos trechos SSDMT com SSDMT.CONJ = conjunto", fonte=FI, calc=inv("rede_mt_km"), **adit),
            dict(id="rede_bt_km", rotulo="Extensão da rede BT", unidade="km", formula="Σ COMP dos trechos SSDBT com SSDBT.CONJ = conjunto", fonte=FI, calc=inv("rede_bt_km"), **adit),
            dict(id="consumidores", rotulo="Consumidores", unidade="UC", formula="UCs ativas com CONJ = conjunto", fonte=FI, calc=inv("consumidores"), **adit),
            dict(id="trafo_dist", rotulo="Transformadores", unidade="itens", formula="EQTRMT TUC 565 via a instalação vinculada ao conjunto", fonte=FI, calc=inv("trafo_dist"), **adit),
            dict(id="trafo_dist_kva", rotulo="Potência de transformação", unidade="kVA", formula="Σ POT_NOM dos transformadores de distribuição do conjunto", fonte=FI, calc=inv("trafo_dist_kva"), **adit),
            dict(id="area_km2", rotulo="Área do conjunto", unidade="km²", formula="área geodésica do polígono original da camada CONJ", fonte="NUC-48: polígono CONJ da BDGD 2025",
                 calc=atributo(area_conj, "area_km2", "motivo"), aditivo=True,
                 nota="soma = área acumulada dos conjuntos listados, não área geográfica única: a ausência de sobreposição entre polígonos (inclusive entre distribuidoras) não foi verificada"),
            dict(id="consumidores_por_km2", rotulo="Consumidores por km²", unidade="UC/km²", formula="consumidores ÷ área do conjunto (km²)", fonte=FI, **ratio("consumidores", "area_km2"), **nao),
            dict(id="km_mt_por_consumidor", rotulo="Rede MT por consumidor", unidade="km/UC", formula="rede MT (km) ÷ consumidores", fonte=FI, **ratio("rede_mt_km", "consumidores"), **nao),
            dict(id="consumidores_por_trafo", rotulo="Consumidores por transformador", unidade="UC/transformador", formula="consumidores ÷ transformadores", fonte=FI, **ratio("consumidores", "trafo_dist"), **nao),
            dict(id="km_mt_por_km2", rotulo="Rede MT por km²", unidade="km/km²", formula="rede MT (km) ÷ área do conjunto (km²)", fonte=FI, **ratio("rede_mt_km", "area_km2"), **nao),
            dict(id="alimentadores", rotulo="Alimentadores distintos associados", unidade="itens", formula="COUNT DISTINCT CTMT das UCs ativas do conjunto", fonte=FI, calc=inv("alimentadores"),
                 aditivo=False, nota="o mesmo alimentador atende vários conjuntos: não se soma"),
            dict(id="subestacoes", rotulo="Subestações distintas associadas", unidade="itens", formula="COUNT DISTINCT SUB das UCs ativas do conjunto", fonte=FI, calc=inv("subestacoes"),
                 aditivo=False, nota="a mesma subestação atende vários conjuntos: não se soma"),
            dict(id="dec", rotulo=f"DEC {ANO_CONTINUIDADE}", unidade="h", formula="DEC apurado pela distribuidora e publicado pela ANEEL (horas de interrupção por consumidor no ano)",
                 fonte=FC, calc=indicador_continuidade(cont, "dec"), **nao_cont),
            dict(id="fec", rotulo=f"FEC {ANO_CONTINUIDADE}", unidade="interrupções", formula="FEC apurado pela distribuidora e publicado pela ANEEL (interrupções por consumidor no ano)",
                 fonte=FC, calc=indicador_continuidade(cont, "fec"), **nao_cont),
            dict(id="dec_limite", rotulo=f"DEC ÷ limite {ANO_CONTINUIDADE}", unidade="razão", formula="DEC apurado ÷ limite regulatório de DEC do conjunto (acima de 1 = violação do limite)",
                 fonte=FC, calc=indicador_continuidade(cont, "dec", "ld"), **nao_cont),
            dict(id="fec_limite", rotulo=f"FEC ÷ limite {ANO_CONTINUIDADE}", unidade="razão", formula="FEC apurado ÷ limite regulatório de FEC do conjunto (acima de 1 = violação do limite)",
                 fonte=FC, calc=indicador_continuidade(cont, "fec", "lf"), **nao_cont),
        ],
    }
    indisp = {
        "sub": [{"id": "potencia_forca_kva", "rotulo": "Potência de transformação (transformadores de força)",
                 "motivo": "o inventário por subestação publica a quantidade de transformadores de força, mas não a potência; a soma de POT_NOM dos EQTRAT/EQTRMT TUC 570 por SUB ainda não foi materializada nem validada (a potência publicada é a dos transformadores de distribuição, TUC 565)"}],
        "ctmt": [], "ctat": [],
        "conj": [],
    }
    resumo = {}
    for tipo, ds in defs.items():
        doc = montar(web, tipo, ds, indisp[tipo])
        if tipo == "sub":
            idx = {(d, c): k for k, (d, c) in enumerate(zip(doc["objetos"]["dist"], doc["objetos"]["chave"]))}
            doc["alertas"] = {"area_m2": {str(idx[k]): t for k, t in alertas_sub.items() if k in idx}}
        doc["motivos"] = {k: v for k, v in MOTIVOS.items() if any(k in m.values() for m in doc["nd"].values())}
        doc["universo"] = universo(web, tipo, doc, area_conj)
        if tipo == "conj":
            chaves = set(zip(doc["objetos"]["dist"], doc["objetos"]["chave"]))
            so_apuracao = sorted(k for k in cont if k not in chaves)
            doc["continuidade"] = {
                "ano": ANO_CONTINUIDADE, "fonte": FC,
                "conjuntos_bdgd": len(chaves), "com_apuracao": sum(1 for k in chaves if k in cont),
                "elegiveis": sum(1 for k in chaves if k in cont and cont[k]["des"]),
                "apuracao_sem_conjunto_bdgd": len(so_apuracao),
                "nota": "junção exata por (DIST, código do conjunto) entre a camada CONJ da BDGD 2025 e a apuração ANEEL de 2025; "
                        "valores oficiais sem recálculo; apuração com menos de 12 meses fica N/D (mesma elegibilidade dos Grupos comparáveis)"}
        if tipo == "ctmt":
            # auditoria 03/12: quociente aritmeticamente correto, mas com extensão cadastrada ínfima não representa densidade operacional;
            # o valor de origem é mantido e sinalizado (nenhuma exclusão automática, nenhum limiar de corte do ranking)
            km, uc = doc["valores"]["rede_mt_km"], doc["valores"]["consumidores"]
            doc.setdefault("alertas", {})["consumidores_por_km_mt"] = {
                str(i): f"rede MT cadastrada de apenas {km[i] * 1000:.1f} m para {uc[i]:,} consumidores:".replace(",", "X").replace(".", ",").replace("X", ".") + " a razão pode refletir cadastro incompleto do alimentador, não densidade operacional"
                for i, v in enumerate(doc["valores"]["consumidores_por_km_mt"]) if v and km[i] is not None and km[i] < LIMIAR_ALERTA_KM}
        # reconciliação: indicadores aditivos somam o mesmo que o inventário nacional (objetos reais, regra de nulos aplicada)
        nac, ci, reais, _ = base(web, tipo)
        for i in doc["indicadores"]:
            if i["aditivo"] and i["id"] in ci:
                ref = sum(float(r[ci[i["id"]]]) for r in reais if r[ci[i["id"]]] is not None)
                got = sum(x for x in doc["valores"][i["id"]] if x is not None)
                assert abs(ref - got) <= 1e-6 * max(1, abs(ref)), (tipo, i["id"], ref, got)
        p = out / f"{tipo}.json"
        p.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        resumo[tipo] = {"objetos": len(doc["objetos"]["chave"]), "bytes": p.stat().st_size,
                        "cobertura": {i["id"]: f"{i['cobertura']['com_valor']}/{i['cobertura']['objetos']}" for i in doc["indicadores"]}}
    print(json.dumps(resumo, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    principal(Path(sys.argv[1]))

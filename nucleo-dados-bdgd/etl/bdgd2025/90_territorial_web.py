"""NUC-25/26 - publica no portal os cubos territoriais gerados por docs/NUC-25-26-27/scripts-locais/gera_cubo_territorial.py.

Nao abre o staging: le somente a saida do gerador (ja reconciliada contra as fontes do ETL) e o pacote web ja publicado,
para que codigos, rotulos e regras sejam os mesmos dos cubos nacionais.

Entrada : <territorial>/<conceito>/<dist>.json (formato ConceitoData com um cubo "territorial")
Saida   : <web>/territorial/<conceito>/<dist>.json  (+ rotulos, cobertura_incompleta e a1PorTuc do conceito nacional)
          <web>/territorial/indice.json             (dimensoes por conceito, DISTs disponiveis, municipio -> DISTs)

Rotulos:
  - sub/ctmt/conj ("<dist>:<chave>"): nome do elemento no inventario publicado (inventario/<dist>.json, campo NOME/DESCR do
    cadastro SUB/CTMT/CONJ); baldes tecnicos com texto proprio; chave sem nome fica com o proprio codigo;
  - municipio: rotulo IBGE ja publicado nos cubos nacionais; codigo fora da tabela recebe o mesmo texto do 85_assets_web;
  - demais dimensoes: rotulos do conceito nacional (mesmos codigos).

Uso: python etl/bdgd2025/90_territorial_web.py <territorial> <web_public_data_2025-12-31>
"""
import json, pathlib, sys

TERR, WEB = map(pathlib.Path, sys.argv[1:3])
OUT = WEB / "territorial"
INFRA = ("sub", "ctmt", "conj")
ESPECIAIS = {"SEM_CODIGO": "Não informado", "NA": "Não se aplica", "AMBIGUO": "Vínculo ambíguo", "SEM_VINCULO": "Código sem cadastro correspondente"}
ESPECIAIS_MUN = {"SEM_CODIGO": "Município não informado", "NA": "Município não se aplica", "AMBIGUO": "Município ambíguo", "SEM_VINCULO": "Sem instalação vinculada"}


def dump(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return path.stat().st_size


nacional = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (WEB / "conceitos").glob("*.json")}
rot_mun = {}
for cd in nacional.values():
    rot_mun.update(cd.get("rotulos", {}).get("municipio", {}))
inventarios = {}


def nome_infra(dist, nivel, chave):
    if chave in ESPECIAIS:
        return ESPECIAIS[chave]
    if dist not in inventarios:
        p = WEB / "inventario" / f"{dist}.json"
        inventarios[dist] = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    tab = inventarios[dist].get(nivel)
    if not tab:
        return chave
    ic, inome = tab["cols"].index("chave"), tab["cols"].index("nome")
    for r in tab["rows"]:
        if str(r[ic]) == chave:
            return (r[inome] or chave).strip() or chave
    return chave


# /2 (NUC-38): medidores com SUB/CTMT/CONJ/MUN/ARE_LOC da UC/UG medida (campo oficial EQME.UC_UG); demais conceitos inalterados
# /3 (NUC-38, Preview B): medidores cujo UC_UG nao casa recebem o territorio pelo ponto de acoplamento EQME.PAC somente quando
#    inequivoco (PAC_UNICO; PAC_CONCORDANTE = varias UCs com os mesmos atributos territoriais); PAC_AMBIGUO mantem AMBIGUO e
#    SEM_VINCULO segue sem vinculo (vias por DIST em vias_medidores.csv); contagem de medidores inalterada; demais conceitos inalterados
indice = {"versao": "territorial-2025-12-31/3", "data_base": "2025-12-31",
          "fonte": "staging_parquet BDGD 2025 (ANEEL) -> gera_cubo_territorial.py (regra de 77_conceitos.fontes()) -> 90_territorial_web.py",
          "conceitos": {}, "municipios": {}, "bytes": 0}
mun_dists, relacoes = {}, {}
total = 0
for pasta in sorted(p for p in TERR.iterdir() if p.is_dir()):
    cid = pasta.name
    nac = nacional.get(cid)
    if nac is None:
        sys.exit(f"conceito {cid} sem cubo nacional publicado")
    dims_ref, dists = None, []
    for arq in sorted(pasta.glob("*.json"), key=lambda p: int(p.stem)):
        obj = json.loads(arq.read_text(encoding="utf-8"))
        dist = int(arq.stem)
        cubo = obj["cubos"]["territorial"]
        if dims_ref is None:
            dims_ref = cubo["dims"]
        elif cubo["dims"] != dims_ref:
            sys.exit(f"{cid}/{dist}: dimensoes divergentes {cubo['dims']} != {dims_ref}")
        if any(r[0] != dist for r in cubo["rows"]):
            sys.exit(f"{cid}/{dist}: linha de outra DIST")
        if obj["medidas"] != nac["medidas"]:
            sys.exit(f"{cid}/{dist}: medidas {obj['medidas']} != nacional {nac['medidas']}")
        rot = {}
        for dm, codes in obj["valores"].items():
            r = {}
            for c in codes:
                if dm in INFRA:
                    k = c.split(":", 1)[1]
                    r[c] = nome_infra(dist, dm, k)
                elif dm == "municipio":
                    r[c] = ESPECIAIS_MUN.get(c) or rot_mun.get(c) or f"Código {c} (fora da tabela IBGE)"
                else:
                    r[c] = nac.get("rotulos", {}).get(dm, {}).get(c) or ESPECIAIS.get(c) or c
            rot[dm] = r
        ix = [cubo["dims"].index(k) for k in ("sub", "ctmt", "conj", "municipio")]
        rel = relacoes.setdefault(dist, set())
        for row in cubo["rows"]:
            rel.add(tuple(obj["valores"][k][row[1 + i]] for k, i in zip(("sub", "ctmt", "conj", "municipio"), ix)))
        # presenca municipal: qualquer registro do conceito na DIST (quantidade ou medida principal > 0)
        if "municipio" in cubo["dims"]:
            pm = 1 + cubo["dims"].index("municipio")
            for row in cubo["rows"]:
                c = obj["valores"]["municipio"][row[pm]]
                if c not in ESPECIAIS:
                    mun_dists.setdefault(c, set()).add(dist)
        # Potencia: o cubo nacional soma kVA com SUM do SQL, que ignora linhas sem potencia DENTRO de cada grupo; so fica N/D na DIST
        # quando um grupo inteiro nao tem potencia. Os grupos territoriais sao mais finos: para reproduzir a mesma regra, nulo vira 0
        # nas DISTs em que o cubo nacional principal tem potencia valida; onde o nacional e N/D, o territorial continua N/D.
        linhas = [list(r[1:]) for r in cubo["rows"]]
        if "potencia_kva" in obj["medidas"]:
            pn = 1 + len(nac["cubos"]["principal"]["dims"]) + nac["medidas"].index("potencia_kva")
            nd_nacional = any(r[0] == dist and r[pn] is None for r in nac["cubos"]["principal"]["rows"])
            if not nd_nacional:
                pt = len(cubo["dims"]) + obj["medidas"].index("potencia_kva")
                for r in linhas:
                    if r[pt] is None: r[pt] = 0
        # a DIST e constante no arquivo: as linhas saem sem a 1a coluna e o portal a recoloca ao mesclar (mesclarTerritorial)
        out = {"id": cid, "dist": dist, "medidas": obj["medidas"], "valores": obj["valores"], "rotulos": rot,
               "cubos": {"territorial": {"dims": cubo["dims"], "entidades": cubo["entidades"], "rows": linhas}}}
        lac = [x for x in nac.get("cobertura_incompleta", []) if x["dist"] == dist]
        if lac:
            out["cobertura_incompleta"] = lac
        if nac.get("a1PorTuc"):
            out["a1PorTuc"] = nac["a1PorTuc"]
        total += dump(OUT / cid / f"{dist}.json", out)
        dists.append(dist)
    indice["conceitos"][cid] = {"dims": dims_ref, "dists": dists}
# relacoes observadas por DIST: combinacoes distintas (sub, ctmt, conj, municipio) presentes em algum registro de algum conceito.
# Servem so para oferecer opcoes coerentes entre filtros (ex.: alimentadores que atendem o municipio escolhido); nunca para calcular valores.
for dist, tuplas in sorted(relacoes.items()):
    cods = {k: sorted({t[i] for t in tuplas}) for i, k in enumerate(("sub", "ctmt", "conj", "municipio"))}
    pos = {k: {c: j for j, c in enumerate(v)} for k, v in cods.items()}
    total += dump(OUT / "relacoes" / f"{dist}.json", {"dist": dist, "valores": cods,
                  "tuplas": sorted([pos["sub"][a], pos["ctmt"][b], pos["conj"][c], pos["municipio"][m]] for a, b, c, m in tuplas)})
indice["municipios"] = {c: sorted(v) for c, v in sorted(mun_dists.items())}
indice["rotulos_municipio"] = {c: rot_mun.get(c) or f"Código {c} (fora da tabela IBGE)" for c in indice["municipios"]}
indice["bytes"] = total
dump(OUT / "indice.json", indice)
print(json.dumps({"conceitos": len(indice["conceitos"]), "municipios": len(indice["municipios"]), "mb": round(total / 1e6, 1)}, ensure_ascii=False))

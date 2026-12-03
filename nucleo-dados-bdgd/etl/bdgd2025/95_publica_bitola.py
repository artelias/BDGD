"""NUC-50 — publica o cubo "bitola" do conceito Redes (saída de 93_bitola_rede.py) no pacote web, sem alterar os cubos existentes.

Entrada : <saida_nuc50>/bitola/<dist>.json  [nivel, bitola, material, area, trechos, km_m]
Saída   : <web>/conceitos/redes.json         + cubo "bitola": dims [nivel, bitola, material_condutor, area], medida extensao_km
          <web>/index.json                   + conceitos.redes.cubos.bitola e conceitos.dimensoes.bitola (domínio DDA TCABOBIT)
Rótulos da bitola: domínio oficial TCABOBIT do DDA M10 (BDGD_DDA_CATALOG_M10.json); códigos técnicos com o texto do ETL.
Guarda: por DIST e nível, a extensão do cubo novo tem de igualar a do cubo principal publicado (tolerância 1e-6 km); senão aborta.
Uso: python etl/bdgd2025/95_publica_bitola.py <saida_nuc50> <web_public_data_2025-12-31> <BDGD_DDA_CATALOG_M10.json>
"""
import json, pathlib, sys
from collections import defaultdict

SAIDA, WEB, DDA = map(pathlib.Path, sys.argv[1:4])
ESPECIAIS = {"SEM_CODIGO": "Não informado", "NA": "Não se aplica", "AMBIGUO": "Vínculo ambíguo", "SEM_VINCULO": "Tipo de condutor sem cadastro (SEGCON)"}


def dominio(nome):
    d = json.loads(DDA.read_text(encoding="utf-8"))
    t = next(x for x in d["tables"] if x["table"] == nome)
    return {str(v["COD_ID"]).strip(): v["DESCR"] for v in t["values"]}


def main():
    tcabobit = dominio("TCABOBIT")
    redes_p = WEB / "conceitos" / "redes.json"
    redes = json.loads(redes_p.read_text(encoding="utf-8"))
    valores = redes["valores"]
    pos = {k: {c: i for i, c in enumerate(v)} for k, v in valores.items()}
    valores.setdefault("bitola", []); pos.setdefault("bitola", {})
    redes["rotulos"].setdefault("bitola", {})

    def idx(dim, code):
        if code not in pos[dim]:
            pos[dim][code] = len(valores[dim]); valores[dim].append(code)
            if dim == "bitola":
                redes["rotulos"]["bitola"][code] = ESPECIAIS.get(code) or tcabobit.get(code) or f"Código {code} (sem descrição no DDA)"
        return pos[dim][code]

    # referência: extensão por DIST e nível no cubo principal já publicado
    pr = redes["cubos"]["principal"]
    inv = pr["dims"].index("nivel") + 1
    im = 1 + len(pr["dims"]) + redes["medidas"].index("extensao_km")
    ref = defaultdict(float)
    for r in pr["rows"]:
        if r[im] is not None:
            ref[(r[0], valores["nivel"][r[inv]])] += r[im]
    rows, soma, ents = [], defaultdict(float), set()
    for f in sorted((SAIDA / "bitola").glob("*.json"), key=lambda p: int(p.stem)):
        doc = json.loads(f.read_text(encoding="utf-8"))
        d = doc["dist"]
        grupos = defaultdict(float)
        for nivel, bit, mat, area, _n, km_m in doc["rows"]:
            grupos[(nivel, bit, mat, area)] += km_m / 1000.0
        for (nivel, bit, mat, area), km in grupos.items():
            rows.append([d, idx("nivel", nivel), idx("bitola", bit), idx("material_condutor", mat), idx("area", area), round(km, 6)])
            soma[(d, nivel)] += km
        ents |= {x["entidade"] for x in doc["qa"]}
    falhas = [(k, v, ref.get(k, 0.0)) for k, v in soma.items() if abs(v - ref.get(k, 0.0)) > 1e-6 * max(1.0, abs(ref.get(k, 0.0)))]
    falhas += [(k, 0.0, v) for k, v in ref.items() if k not in soma and abs(v) > 1e-9]
    if falhas:
        for x in falhas[:20]:
            print("DIVERGENCIA", x)
        sys.exit(f"{len(falhas)} divergencias entre o cubo bitola e o cubo principal de Redes: nada publicado")
    redes["cubos"]["bitola"] = {"dims": ["nivel", "bitola", "material_condutor", "area"], "entidades": sorted(ents), "rows": rows}
    redes_p.write_text(json.dumps(redes, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    ix_p = WEB / "index.json"
    ix = json.loads(ix_p.read_text(encoding="utf-8"))
    ix["conceitos"]["conceitos"]["redes"]["cubos"]["bitola"] = ["nivel", "bitola", "material_condutor", "area"]
    ix["conceitos"]["dimensoes"]["bitola"] = {"rotulo": "Bitola do condutor de fase", "dda": "TCABOBIT"}
    ix_p.write_text(json.dumps(ix, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps(dict(linhas=len(rows), dists=len({r[0] for r in rows}), bitolas=len(valores["bitola"]), conferidos=len(soma)), ensure_ascii=False))


if __name__ == "__main__":
    main()

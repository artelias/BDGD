"""NUC-25/26 - reconciliacao dos filtros universais contra a base local.  EXECUTAR SOMENTE NA MAQUINA LOCAL.

Pre-requisito: gera_cubo_territorial.py ja executado (usa <saida>/territorial/<conceito>/<dist>.json).

Duas vias independentes do mesmo ETL sao comparadas, por DIST e por elemento:
  (a) cubo territorial (77_conceitos.fontes(): registro -> instalacao -> SUB/CTMT/CONJ)
      x inventario publicado no portal (77_conceitos.inventarios(): contagens por vinculo, web/public/data/.../inventario/<dist>.json)
      para todas as equivalencias usadas pelo portal (INVENTARIO_POR_NIVEL em web/src/lib/filtros-universais.ts);
  (b) cubo territorial somado por municipio e por localizacao x cubos municipal e principal publicados (mesmo ativo).
Qualquer diferenca vai para <saida>/reconciliacao_filtros_universais.csv e o script sai com codigo 1.

Uso:  python reconcilia_filtros_universais.py --saida D:/NUCLEO_BDGD_2025/saida_nuc25 [--dists 26,6600]
"""
import argparse, csv, json, pathlib, sys
from collections import defaultdict

REPO = pathlib.Path(__file__).resolve().parents[3]
WEB = REPO / "web" / "public" / "data" / "2025-12-31"
TECNICAS = {"SEM_CODIGO", "NA", "SEM_VINCULO", "AMBIGUO"}

# espelho de INVENTARIO_POR_NIVEL (web/src/lib/filtros-universais.ts); o teste abaixo confere que o espelho nao divergiu
INV = {
    "sub": {"consumidores": {"quantidade": "consumidores"}, "geradores": {"quantidade": "geradores"}, "iluminacao": {"quantidade": "iluminacao"},
            "rede_mt": {"extensao_km": "rede_mt_km"}, "rede_bt": {"extensao_km": "rede_bt_km"}, "trafo_dist": {"quantidade": "trafo_dist", "potencia_kva": "trafo_dist_kva"},
            "trafo_forca": {"quantidade": "trafo_forca"}, "chaves": {"quantidade": "chaves"}, "religadores": {"quantidade": "religadores"},
            "disjuntores": {"quantidade": "disjuntores"}, "reguladores": {"quantidade": "reguladores"}, "bancos_capacitores": {"quantidade": "bancos_capacitores"}},
    "ctmt": {"consumidores": {"quantidade": "consumidores"}, "geradores": {"quantidade": "geradores"}, "iluminacao": {"quantidade": "iluminacao"},
             "rede_mt": {"extensao_km": "rede_mt_km"}, "rede_bt": {"extensao_km": "rede_bt_km"}, "ramais": {"extensao_km": "ramais_km"},
             "trafo_dist": {"quantidade": "trafo_dist", "potencia_kva": "trafo_dist_kva"}, "chaves": {"quantidade": "chaves"}, "religadores": {"quantidade": "religadores"},
             "disjuntores": {"quantidade": "disjuntores"}, "reguladores": {"quantidade": "reguladores"}, "bancos_capacitores": {"quantidade": "bancos_capacitores"}},
    "conj": {"consumidores": {"quantidade": "consumidores"}, "geradores": {"quantidade": "geradores"}, "iluminacao": {"quantidade": "iluminacao"},
             "rede_mt": {"extensao_km": "rede_mt_km"}, "rede_bt": {"extensao_km": "rede_bt_km"}, "ramais": {"extensao_km": "ramais_km"}, "rede_at": {"extensao_km": "rede_at_km"},
             "trafo_dist": {"quantidade": "trafo_dist", "potencia_kva": "trafo_dist_kva"}, "trafo_forca": {"quantidade": "trafo_forca"},
             "chaves": {"quantidade": "chaves"}, "religadores": {"quantidade": "religadores"}, "disjuntores": {"quantidade": "disjuntores"},
             "reguladores": {"quantidade": "reguladores"}, "bancos_capacitores": {"quantidade": "bancos_capacitores"}},
}


def confere_espelho():
    ts = (REPO / "web" / "src" / "lib" / "filtros-universais.ts").read_text(encoding="utf-8")
    for nivel, ativos in INV.items():
        for ativo, meds in ativos.items():
            for m, col in meds.items():
                if f'{m}: "{col}"' not in ts:
                    sys.exit(f"espelho divergente de INVENTARIO_POR_NIVEL: {nivel}.{ativo}.{m}={col}")


def soma_territorial(t, filtro, por, medida):
    """soma do cubo territorial por valor da dimensao `por`, com o recorte do ativo (filtro = {dim: [codigos]})"""
    c = t["cubos"]["territorial"]; dims = c["dims"]; pm = 1 + len(dims) + t["medidas"].index(medida)
    ip = dims.index(por)
    out = defaultdict(float)
    for r in c["rows"]:
        if all(t["valores"][d][r[1 + dims.index(d)]] in codes for d, codes in filtro.items()):
            v = r[pm]
            if v is not None:
                out[t["valores"][por][r[1 + ip]]] += v
    return out


def soma_publicada(cd, cubo, filtro, por, medida, dist):
    c = cd["cubos"][cubo]; dims = c["dims"]; pm = 1 + len(dims) + cd["medidas"].index(medida)
    out = defaultdict(float)
    for r in c["rows"]:
        if r[0] != dist or r[pm] in (None, -1):
            continue
        if all(cd["valores"][d][r[1 + dims.index(d)]] in codes for d, codes in filtro.items()):
            out[cd["valores"][por][r[1 + dims.index(por)]]] += r[pm]
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--saida", required=True); ap.add_argument("--dists", default=""); a = ap.parse_args()
    confere_espelho()
    terr = pathlib.Path(a.saida) / "territorial"
    idx = json.loads((WEB / "index.json").read_text(encoding="utf-8"))
    ativos = {x["id"]: x for x in idx["conceitos"]["ativos"]}
    dists = [int(d) for d in a.dists.split(",")] if a.dists else sorted(int(p.stem) for p in (terr / "transformadores").glob("*.json"))
    linhas, falhas = [], 0
    tol = lambda x, y: abs(x - y) <= 1e-6 * max(1.0, abs(y))
    for d in dists:
        inv = json.loads((WEB / "inventario" / f"{d}.json").read_text(encoding="utf-8"))
        for nivel, mapa in INV.items():
            tab = inv[nivel]; ck = tab["cols"].index("chave")
            for aid, meds in mapa.items():
                at = ativos[aid]; arq = terr / at["conceito"] / f"{d}.json"
                if not arq.exists():
                    continue
                t = json.loads(arq.read_text(encoding="utf-8"))
                for m, col in meds.items():
                    if col not in tab["cols"]:
                        continue
                    ci = tab["cols"].index(col)
                    publ = {str(r[ck]): float(r[ci] or 0) for r in tab["rows"]}
                    calc = {k.split(":", 1)[1]: v for k, v in soma_territorial(t, at["filtro"], nivel, m).items()}
                    for k in sorted(set(publ) | set(calc)):
                        ok = tol(calc.get(k, 0.0), publ.get(k, 0.0))
                        if not ok:
                            falhas += 1
                            linhas.append({"teste": "inventario", "dist": d, "nivel": nivel, "ativo": aid, "medida": m, "chave": k,
                                           "publicado": publ.get(k, 0.0), "cubo_territorial": calc.get(k, 0.0), "tecnica": k in TECNICAS})
        # (b) municipio e localizacao do mesmo ativo
        for aid, at in ativos.items():
            arq = terr / at["conceito"] / f"{d}.json"
            pub = WEB / "conceitos" / f"{at['conceito']}.json"
            if not arq.exists() or not pub.exists():
                continue
            t, cd = json.loads(arq.read_text(encoding="utf-8")), json.loads(pub.read_text(encoding="utf-8"))
            for dim, cubo in (("municipio", "municipio"), ("area", "principal")):
                if cubo not in cd["cubos"] or dim not in cd["cubos"][cubo]["dims"] or any(x not in cd["cubos"][cubo]["dims"] for x in at["filtro"]):
                    continue
                a1 = soma_territorial(t, at["filtro"], dim, at["medida"]); a2 = soma_publicada(cd, cubo, at["filtro"], dim, at["medida"], d)
                for k in sorted(set(a1) | set(a2)):
                    if not tol(a1.get(k, 0.0), a2.get(k, 0.0)):
                        falhas += 1
                        linhas.append({"teste": dim, "dist": d, "nivel": dim, "ativo": aid, "medida": at["medida"], "chave": k,
                                       "publicado": a2.get(k, 0.0), "cubo_territorial": a1.get(k, 0.0), "tecnica": False})
        print(f"DIST {d}: divergencias acumuladas {falhas}", flush=True)
    # Baldes tecnicos com regra de agrupamento diferente entre as duas vias (documentado, nao e divergencia de valor):
    #  - o inventario dobra AMBIGUO em SEM_VINCULO: conta como reconciliado se AMBIGUO + SEM_VINCULO somarem igual;
    #  - entidade sem o campo (ex.: UGAT sem CTMT, EQTRM sem MUN) e omitida no inventario/cubo municipal e aparece como NA
    #    no cubo territorial (base da guarda de vinculo do portal): esperado, reportado como "na_estrutural".
    grupos = {}
    for x in linhas:
        grupos.setdefault((x["teste"], x["dist"], x["nivel"], x["ativo"], x["medida"]), []).append(x)
    reais = 0
    for g in grupos.values():
        amb = [x for x in g if x["chave"] in ("AMBIGUO", "SEM_VINCULO")]
        if amb and tol(sum(x["cubo_territorial"] for x in amb), sum(x["publicado"] for x in amb)):
            for x in amb: x["classe"] = "ambiguo_dobrado_em_sem_vinculo"
        for x in g:
            if "classe" in x: continue
            if x["chave"] == "NA" and x["publicado"] == 0: x["classe"] = "na_estrutural"
            else: x["classe"] = "divergencia"; reais += 1
    falhas = reais
    dest = pathlib.Path(a.saida) / "reconciliacao_filtros_universais.csv"
    with open(dest, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["teste", "dist", "nivel", "ativo", "medida", "chave", "publicado", "cubo_territorial", "tecnica", "classe"])
        w.writeheader(); w.writerows(linhas)
    print(f"{len(linhas)} linhas com diferenca; {reais} divergencias reais (demais: baldes tecnicos documentados) -> {dest}")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()

"""NUC-49 — município espacial de SUB, CTMT, CTAT e CONJ (BDGD 2025 × malha municipal IBGE 2025). EXECUTAR LOCALMENTE (offline).

Fontes (somente leitura):
  * BDGD 2025, staging Parquet: SUB (polígono da instalação), SSDMT (trechos MT com CTMT e COMP), SSDAT (trechos AT com CTAT e COMP),
    CONJ (polígono do conjunto). Geometria ORIGINAL (WKB), SIRGAS 2000 geográfico.
  * Malha municipal IBGE 2025 completa (BR_Municipios_2025.zip, geoftp.ibge.gov.br), SIRGAS 2000 (EPSG:4674) — mesmo datum: sem
    reprojeção. Nunca polígonos simplificados.
Regras:
  * SUB: município da INSTALAÇÃO = município que contém a maior área do polígono da SUB (área geodésica GRS80); a fração fica
    registrada. Não é "município atendido".
  * CTMT/CTAT: cada trecho é recortado pelos municípios; o COMP oficial do trecho é rateado pela fração do comprimento geodésico em
    cada município. km por (circuito, município) soma exatamente SUM(COMP)/1000 do circuito (reconciliado). Predominante = maior km
    (empate -> menor código IBGE, sinalizado). CTMT e CTAT nunca são misturados. Trecho sem geometria ou fora de todos os municípios
    -> "sem município" (fica no total e na cobertura; nunca é atribuído).
  * CONJ: área geodésica de interseção com cada município; predominante = maior área.
  * Interseção espacial define jurisdição/predominância; NÃO prova vínculo elétrico e NÃO substitui o MUN cadastral.
Saída: <saida>/municipio/<dist>.json (checkpoint por DIST) e, com --publicar <web>, inventario/atributos/{sub,ctmt,ctat,conj}_municipio.json
       e territorial/municipio_espacial/{ctmt,ctat,conj}/<dist>.json (detalhe objeto × município).
Uso: python etl/bdgd2025/96_municipio_espacial.py <staging_parquet> <BR_Municipios_2025.zip> <saida> [--dists 26,7019] [--publicar <web>]
"""
import argparse, json, pathlib, sys, time, zipfile, tempfile
from collections import defaultdict
import numpy as np
import pyarrow.parquet as pq
import pyogrio
import shapely
from pyproj import Geod

geod = Geod(ellps="GRS80")
VERSAO = "municipio-espacial-2025-12-31/1"
BALDES = ("SEM_GEOMETRIA", "FORA_DA_MALHA", "DIVISA")   # extensão sem município atribuível (no total, nunca num município)
LOTE = 150_000


def malha(caminho):
    caminho = pathlib.Path(caminho)
    if caminho.suffix.lower() == ".shp":
        shp = caminho
    else:
        tmp = pathlib.Path(tempfile.mkdtemp(prefix="malha_"))
        with zipfile.ZipFile(caminho) as z:
            z.extractall(tmp)
        shp = next(tmp.rglob("*.shp"))
    prj = shp.with_suffix(".prj").read_text(encoding="latin-1") if shp.with_suffix(".prj").exists() else ""
    meta = pyogrio.read_info(shp)
    res = pyogrio.raw.read(shp, columns=["CD_MUN", "NM_MUN", "SIGLA_UF"])
    geom_wkb, fields = res[-2], res[-1]          # (meta, [fids,] geometria WKB, campos)
    cods = [str(x) for x in fields[0]]
    nomes = [str(x) for x in fields[1]]
    ufs = [str(x) for x in fields[2]]
    geoms = shapely.from_wkb(geom_wkb)
    inval = int((~shapely.is_valid(geoms)).sum())
    geoms = np.array([g if g.is_valid else shapely.make_valid(g) for g in geoms])
    return dict(cods=cods, nomes=nomes, ufs=ufs, geoms=geoms, tree=shapely.STRtree(geoms), prj=prj[:200], crs=meta.get("crs"), n=len(cods), invalidas=inval, shp=shp.name)


def lado_geod(g):
    return geod.geometry_length(g) if g is not None and not g.is_empty else 0.0


def area_geod(g):
    return abs(geod.geometry_area_perimeter(g)[0]) if g is not None and not g.is_empty else 0.0


def poligonos(path, M, nome_chave="COD_ID"):
    """objeto poligonal -> {chave: [(municipio, area_m2)], total}; predominante por área."""
    if not path.exists():
        return {}
    t = pq.read_table(path, columns=[nome_chave, "Shape"]).to_pydict()
    out = {}
    for chave, wkb in zip(t[nome_chave], t["Shape"]):
        chave = str(chave).strip()
        if not wkb:
            out[chave] = dict(mun=[], total=0.0, motivo="sem geometria"); continue
        g = shapely.from_wkb(wkb)
        if not g.is_valid:
            g = shapely.make_valid(g)
        tot = area_geod(g)
        parts = []
        for i in M["tree"].query(g, predicate="intersects"):
            a = area_geod(shapely.intersection(g, M["geoms"][i]))
            if a > 0:
                parts.append((M["cods"][i], a))
        parts.sort(key=lambda x: (-x[1], x[0]))
        out[chave] = dict(mun=parts, total=tot, motivo=None if parts else "fora da malha municipal")
    return out


def linhas(path, campo_circ, M):
    """trechos -> km por (circuito, município) com rateio do COMP pela fração geodésica; reconciliação com SUM(COMP)."""
    if not path.exists():
        return {}, dict(trechos=0)
    pf = pq.ParquetFile(path)
    if campo_circ not in pf.schema_arrow.names:
        return {}, dict(trechos=0, motivo=f"sem campo {campo_circ}")
    acc = defaultdict(lambda: defaultdict(float))
    qa = dict(trechos=0, sem_geometria=0, um_municipio=0, cruzam=0, fora=0, comp_m=0.0, rateado_m=0.0)
    for b in pf.iter_batches(batch_size=LOTE, columns=[campo_circ, "COMP", "Shape"]):
        d = b.to_pydict()
        circ = [str(x).strip() if x is not None and str(x).strip() else "SEM_CODIGO" for x in d[campo_circ]]
        comp = np.array([float(x) if x is not None else 0.0 for x in d["COMP"]])
        wkbs = d["Shape"]
        ok = np.array([w is not None for w in wkbs])
        geoms = np.empty(len(wkbs), dtype=object)
        geoms[ok] = shapely.from_wkb([w for w in wkbs if w is not None])
        qa["trechos"] += len(circ); qa["comp_m"] += float(comp.sum())
        for i in np.where(~ok)[0]:
            acc[circ[i]]["SEM_GEOMETRIA"] += comp[i]; qa["sem_geometria"] += 1
        idx = np.where(ok)[0]
        if not len(idx):
            continue
        # 1) trecho inteiro dentro de um município (caso comum): vetorizado
        pares = M["tree"].query(geoms[idx], predicate="within")
        dentro = {}
        for a, m in zip(pares[0], pares[1]):
            dentro.setdefault(int(idx[a]), int(m))
        for i, m in dentro.items():
            acc[circ[i]][M["cods"][m]] += comp[i]; qa["um_municipio"] += 1
        # 2) trechos que cruzam limites (ou estão fora): recorte e rateio do COMP pela fração geodésica
        resto = [int(i) for i in idx if int(i) not in dentro]
        for i in resto:
            g = geoms[i]
            cand = M["tree"].query(g, predicate="intersects")
            if not len(cand):
                acc[circ[i]]["FORA_DA_MALHA"] += comp[i]; qa["fora"] += 1; continue
            tot = lado_geod(g)
            pedacos = [(M["cods"][m], lado_geod(shapely.intersection(g, M["geoms"][m]))) for m in cand]
            soma = sum(x for _, x in pedacos)
            if tot <= 0 or soma <= 0:
                # geometria degenerada ou trecho só sobre a divisa (sem comprimento dentro de nenhum município): não se atribui
                # município (nunca o primeiro candidato); fica em balde próprio, no total e na cobertura
                acc[circ[i]]["SEM_GEOMETRIA" if tot <= 0 else "DIVISA"] += comp[i]; qa["divisa_ou_degenerado"] = qa.get("divisa_ou_degenerado", 0) + 1; continue
            # rateio que soma exatamente o COMP do trecho: com parte fora da malha (> 1e-6 do comprimento), frações sobre o total
            # geodésico e o resto em FORA_DA_MALHA; sem parte fora (ou sobreposição de polígonos), frações sobre a soma dos pedaços
            fora = max(0.0, tot - soma)
            den = tot if fora > 1e-6 * tot else soma
            for cm, x in pedacos:
                acc[circ[i]][cm] += comp[i] * x / den
            if fora > 1e-6 * tot:
                acc[circ[i]]["FORA_DA_MALHA"] += comp[i] * fora / den
            qa["cruzam"] += 1
    # conferência: o que de fato foi distribuído (todas as fatias, inclusive sem geometria e fora da malha) x SUM(COMP)
    qa["rateado_m"] = float(sum(v for por in acc.values() for v in por.values()))
    return acc, qa


def resumo_linhas(acc):
    out = {}
    for circ, por in acc.items():
        tot = sum(por.values())
        reais = sorted(((m, v) for m, v in por.items() if m not in BALDES), key=lambda x: (-x[1], x[0]))
        empate = bool(len(reais) > 1 and abs(reais[0][1] - reais[1][1]) <= 1e-9 * max(1.0, reais[0][1]))
        out[circ] = dict(km=round(tot / 1000, 6), mun=[[m, round(v / 1000, 6), round(v / tot, 6) if tot else None] for m, v in reais],
                         sem_geometria_km=round(por.get("SEM_GEOMETRIA", 0) / 1000, 6), fora_km=round((por.get("FORA_DA_MALHA", 0) + por.get("DIVISA", 0)) / 1000, 6),
                         predominante=reais[0][0] if reais else None, pct_predominante=round(reais[0][1] / tot, 6) if reais and tot else None, empate=empate)
    return out


def processa(dist, st, M):
    base = st / f"DIST={dist}" / "DATA_BASE=2025-12-31"
    ent = lambda e: base / f"entidade={e}" / "part-0.parquet"
    r = dict(dist=dist, versao=VERSAO)
    sub = poligonos(ent("SUB"), M)
    r["sub"] = {k: dict(mun=v["mun"][0][0] if v["mun"] else None, pct_area=round(v["mun"][0][1] / v["total"], 6) if v["mun"] and v["total"] else None,
                        n_mun=len(v["mun"]), motivo=v["motivo"]) for k, v in sub.items()}
    conj = poligonos(ent("CONJ"), M)
    r["conj"] = {k: dict(mun=[[m, round(a / 1e6, 6), round(a / v["total"], 6) if v["total"] else None] for m, a in v["mun"]],
                         predominante=v["mun"][0][0] if v["mun"] else None, pct_predominante=round(v["mun"][0][1] / v["total"], 6) if v["mun"] and v["total"] else None,
                         area_km2=round(v["total"] / 1e6, 6), motivo=v["motivo"]) for k, v in conj.items()}
    for tipo, e, campo in (("ctmt", "SSDMT", "CTMT"), ("ctat", "SSDAT", "CTAT")):
        acc, qa = linhas(ent(e), campo, M)
        r[tipo] = resumo_linhas(acc)
        r[f"qa_{tipo}"] = {**{k: (float(v) if isinstance(v, float) else v) for k, v in qa.items()},
                           "ok": bool(abs(qa.get("comp_m", 0) - qa.get("rateado_m", 0)) <= 1e-6 * max(1.0, qa.get("comp_m", 0)))}
    return r


def publicar(saida, web, M):
    nome = {c: f"{n} ({u})" for c, n, u in zip(M["cods"], M["nomes"], M["ufs"])}
    sub_rows, ct, cj, atend = [], {"ctmt": [], "ctat": []}, [], []
    for f in sorted((saida / "municipio").glob("*.json"), key=lambda p: int(p.stem)):
        r = json.loads(f.read_text(encoding="utf-8")); d = r["dist"]
        for k, v in r["sub"].items():
            sub_rows.append([d, k, v["mun"], v["pct_area"], v["n_mun"], v["motivo"]])
        for t in ("ctmt", "ctat"):
            for k, v in r[t].items():
                ct[t].append([d, k, v["predominante"], v["pct_predominante"], len(v["mun"]), v["km"], v["sem_geometria_km"] + v["fora_km"], v["empate"]])
            det = {k: v["mun"] for k, v in r[t].items()}
            (web / "territorial" / "municipio_espacial" / t).mkdir(parents=True, exist_ok=True)
            (web / "territorial" / "municipio_espacial" / t / f"{d}.json").write_text(json.dumps(dict(dist=d, campos=["municipio", "km", "fracao"], objetos=det), separators=(",", ":")), encoding="utf-8")
        for k, v in r["conj"].items():
            cj.append([d, k, v["predominante"], v["pct_predominante"], len(v["mun"]), v["motivo"]])
        # SUB — municípios ATENDIDOS (outra métrica, nunca misturada com o município da instalação): km de rede MT dos alimentadores
        # cujo CTMT.SUB (inventário publicado) é a subestação, somados por município; inclui o km sem município no total da fração
        invp = web / "inventario" / f"{d}.json"
        inv = json.loads(invp.read_text(encoding="utf-8")) if invp.exists() else {}
        t = inv.get("ctmt")
        if t and "sub" in t["cols"]:
            ic, isub = t["cols"].index("chave"), t["cols"].index("sub")
            sub_de = {str(x[ic]): str(x[isub]) for x in t["rows"] if x[isub] not in (None, "")}
            por_sub, tot_sub, sem_sub = defaultdict(lambda: defaultdict(float)), defaultdict(float), defaultdict(float)
            for k, v in r["ctmt"].items():
                sb = sub_de.get(k)
                if not sb:
                    continue
                tot_sub[sb] += v["km"]
                sem_sub[sb] += v["sem_geometria_km"] + v["fora_km"]
                for m, km, _f in v["mun"]:
                    por_sub[sb][m] += km
            for sb, tot in tot_sub.items():
                reais = sorted(por_sub[sb].items(), key=lambda x: (-x[1], x[0]))
                # km sem município = soma direta dos baldes dos alimentadores (não a diferença tot − Σ parcelas, que herda o arredondamento
                # de 6 casas de cada parcela municipal e podia sair −0,000001)
                atend.append([d, sb, reais[0][0] if reais else None, round(reais[0][1] / tot, 6) if reais and tot else None, len(reais), round(tot, 6),
                              round(sem_sub[sb], 6)])
        (web / "territorial" / "municipio_espacial" / "conj").mkdir(parents=True, exist_ok=True)
        (web / "territorial" / "municipio_espacial" / "conj" / f"{d}.json").write_text(json.dumps(dict(dist=d, campos=["municipio", "area_km2", "fracao"], objetos={k: v["mun"] for k, v in r["conj"].items()}), separators=(",", ":")), encoding="utf-8")
    fonte = dict(malha=M["shp"], crs=M["crs"], municipios=M["n"], versao=VERSAO)
    A = web / "inventario" / "atributos"
    A.mkdir(parents=True, exist_ok=True)
    dump = lambda n, o: (A / n).write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    dump("sub_municipio.json", dict(fonte=fonte, criterio="município que contém a maior área do polígono da instalação", campos=["dist", "chave", "municipio", "fracao_area", "n_municipios", "motivo"], rows=sub_rows, nomes=nome))
    for t in ("ctmt", "ctat"):
        dump(f"{t}_municipio.json", dict(fonte=fonte, criterio="município com maior extensão de rede do circuito (COMP rateado pela fração geodésica)", campos=["dist", "chave", "municipio", "fracao_km", "n_municipios", "km", "km_sem_municipio", "empate"], rows=ct[t], nomes=nome))
    dump("conj_municipio.json", dict(fonte=fonte, criterio="município com maior área de interseção com o polígono do conjunto", campos=["dist", "chave", "municipio", "fracao_area", "n_municipios", "motivo"], rows=cj, nomes=nome))
    dump("sub_municipio_atendido.json", dict(fonte=fonte, criterio="município com maior extensão de rede MT dos alimentadores da subestação (CTMT.SUB do inventário; COMP rateado pela fração geodésica); municípios ATENDIDOS, não o da instalação",
         campos=["dist", "chave", "municipio", "fracao_km", "n_municipios", "km_mt", "km_sem_municipio"], rows=atend, nomes=nome))
    print(json.dumps(dict(sub=len(sub_rows), ctmt=len(ct["ctmt"]), ctat=len(ct["ctat"]), conj=len(cj), sub_atendido=len(atend))))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("staging"); ap.add_argument("malha"); ap.add_argument("saida")
    ap.add_argument("--dists", default=""); ap.add_argument("--publicar", default=None)
    a = ap.parse_args()
    st, saida = pathlib.Path(a.staging), pathlib.Path(a.saida)
    (saida / "municipio").mkdir(parents=True, exist_ok=True)
    M = malha(a.malha)
    print(f"malha: {M['n']} municípios, {M['invalidas']} geometrias corrigidas com make_valid, CRS {M['crs']}", flush=True)
    ds = sorted((int(p.name.split("=")[1]) for p in st.glob("DIST=*")))
    if a.dists:
        ds = [d for d in ds if str(d) in a.dists.split(",")]
    for d in ds:
        f = saida / "municipio" / f"{d}.json"
        if f.exists():
            continue                                    # checkpoint por DIST
        t0 = time.time()
        r = processa(d, st, M)
        f.write_text(json.dumps(r, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"DIST {d}: sub {len(r['sub'])} ctmt {len(r['ctmt'])} ctat {len(r['ctat'])} conj {len(r['conj'])} "
              f"qa_ctmt_ok {r['qa_ctmt']['ok']} cruzam {r['qa_ctmt'].get('cruzam', 0)} {time.time() - t0:.0f}s", flush=True)
    if a.publicar:
        publicar(saida, pathlib.Path(a.publicar), M)


if __name__ == "__main__":
    main()

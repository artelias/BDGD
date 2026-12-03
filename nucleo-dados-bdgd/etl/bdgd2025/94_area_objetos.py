"""NUC-48 — área física da subestação (SUB) e área do conjunto (CONJ), calculadas OFFLINE na geometria original. EXECUTAR LOCALMENTE.

SUB: polígono da instalação publicado na própria entidade SUB da BDGD 2025 (campo Shape, MultiPolygon em SIRGAS 2000 geográfico).
     Área geodésica em m² no elipsoide GRS80 (pyproj.Geod, já dependência do ETL). Shape_Area nativo está em graus² e NÃO é usado.
     Sem geometria ou geometria inválida/vazia -> null com motivo (nunca buffer, ponto ou estimativa). É a área OCUPADA pela
     instalação, não a área elétrica atendida.
CONJ: área geodésica em km² já calculada pelo módulo de confiabilidade (confiabilidade/geo.py) sobre os polígonos ORIGINAIS da
      camada CONJ 2025 (não a versão simplificada do mapa); aqui só é associada à chave (DIST, CONJ) do inventário.

Saída: <web>/inventario/atributos/sub.json e conj.json  {versao, campos, rows: [[dist, chave, area, motivo]], cobertura}
Uso: python etl/bdgd2025/94_area_objetos.py <staging_parquet> <web_public_data_2025-12-31> <web_public_data_confiabilidade>
"""
import json, pathlib, sys
import pyarrow.parquet as pq
import shapely
from pyproj import Geod

ST, WEB, CONF = map(pathlib.Path, sys.argv[1:4])
VERSAO = "area-objetos-2025-12-31/2"
# validação (NUC-48, 02/12/2026): mediana 3.787 m², P25–P75 1.642–9.747 m², UTM × geodésica <= 0,14%.
MIN_M2 = 20          # abaixo disso o polígono é simbólico (SE móvel, reserva técnica, marcador): não é área física -> N/D
ALERTA_M2 = 1e6      # acima de 1 km² o polígono declarado tende a abranger o empreendimento associado (ex.: usina): valor com alerta
geod = Geod(ellps="GRS80")


def dump(p, o):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    sub, cob = [], dict(dists=0, objetos=0, com_area=0, sem_geometria=0, invalida=0, simbolica=0, com_alerta=0)
    for pasta in sorted(ST.glob("DIST=*"), key=lambda p: int(p.name.split("=")[1])):
        d = int(pasta.name.split("=")[1])
        f = pasta / "DATA_BASE=2025-12-31" / "entidade=SUB" / "part-0.parquet"
        if not f.exists():
            continue
        t = pq.read_table(f, columns=[c for c in ("COD_ID", "Shape") if c in pq.ParquetFile(f).schema_arrow.names]).to_pylist()
        if t:
            cob["dists"] += 1
        for r in t:
            cob["objetos"] += 1
            chave = str(r["COD_ID"]).strip()
            wkb = r.get("Shape")
            if not wkb:
                sub.append([d, chave, None, "subestação sem geometria publicada", None]); cob["sem_geometria"] += 1; continue
            g = shapely.from_wkb(wkb)
            if g is None or g.is_empty or g.geom_type not in ("Polygon", "MultiPolygon"):
                sub.append([d, chave, None, f"geometria {g.geom_type if g is not None else 'ilegível'} sem área", None]); cob["invalida"] += 1; continue
            if not g.is_valid:
                g = shapely.make_valid(g)
            a = abs(geod.geometry_area_perimeter(g)[0])
            if a < MIN_M2:
                sub.append([d, chave, None, f"polígono simbólico ({a:.1f} m²): não representa a área física da instalação", None]); cob["simbolica"] += 1; continue
            alerta = "polígono acima de 1 km²: pode abranger o empreendimento associado (ex.: usina), não só a subestação" if a > ALERTA_M2 else None
            sub.append([d, chave, round(a, 1), None, alerta]); cob["com_area"] += 1; cob["com_alerta"] += alerta is not None
    dump(WEB / "inventario" / "atributos" / "sub.json", dict(versao=VERSAO, medida="area_m2", unidade="m²",
         fonte="BDGD 2025, entidade SUB (polígono da instalação), área geodésica GRS80 na geometria original", campos=["dist", "chave", "area_m2", "motivo", "alerta"], rows=sub, cobertura=cob,
         criterios=dict(area_minima_m2=MIN_M2, alerta_acima_m2=ALERTA_M2)))
    # CONJ: área do módulo de confiabilidade (geometria original), por (dist, conjunto)
    conj, cobc = [], dict(conjuntos=0, com_area=0)
    for f in sorted((CONF / "distribuidoras").glob("*.json"), key=lambda p: int(p.stem)):
        doc = json.loads(f.read_text(encoding="utf-8"))
        for c in doc["conjuntos"]:
            cobc["conjuntos"] += 1
            a = c.get("area_km2")
            conj.append([doc["dist"], str(c["c"]), a, None if a is not None else "conjunto sem polígono na camada CONJ 2025"])
            cobc["com_area"] += a is not None
    dump(WEB / "inventario" / "atributos" / "conj.json", dict(versao=VERSAO, medida="area_km2", unidade="km²",
         fonte="BDGD 2025, camada CONJ (polígonos originais), área geodésica calculada em confiabilidade/geo.py", campos=["dist", "chave", "area_km2", "motivo"], rows=conj, cobertura=cobc))
    print(json.dumps(dict(sub=cob, conj=cobc), ensure_ascii=False))


if __name__ == "__main__":
    main()

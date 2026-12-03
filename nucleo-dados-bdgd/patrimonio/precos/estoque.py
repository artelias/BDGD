"""Recorte agregado e reconciliado de PONNOT, uma publicação por DIST/ano."""
import argparse
import csv
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import zipfile

import duckdb
import pyarrow.parquet as pq

from patrimonio.parquet import hashfile
from .fontes import HERE, gravar, serializar

RAIZ = HERE.parents[1]
PILOTO = ("26","6585","6600")
COLUNAS = "COD_ID DIST TIP_PN POS ESTR MAT ESF ALT ARE_LOC CONJ MUN TUC SITCONT".split()


def extrair_gdb(arquivo, destino):
    import pyogrio
    with zipfile.ZipFile(arquivo) as z:
        dirs = {p.split("/")[0] for p in z.namelist() if p.split("/")[0].endswith(".gdb")}
    if len(dirs) != 1:
        raise ValueError("Publicação sem GDB única")
    gdb = "/vsizip/" + arquivo.resolve().as_posix() + "/" + dirs.pop()
    with pyogrio.open_arrow(gdb, layer="PONNOT", columns=COLUNAS, read_geometry=False,
                            use_pyarrow=True, batch_size=16384) as (_, reader):
        with pq.ParquetWriter(destino,reader.schema,compression="zstd") as writer:
            for lote in reader:
                writer.write_batch(lote)


def executar(entrada, saida, memoria=768):
    if memoria <= 0:
        raise ValueError("Memória deve ser positiva")
    publicadas = RAIZ / "output-publicavel/2025-12-31"
    with (publicadas / "distribuidoras.csv").open(encoding="utf-8") as f:
        fontes = {r["dist"]:r for r in csv.DictReader(f)}
    with (publicadas / "ativos_totais.csv").open(encoding="utf-8") as f:
        totais = {r["dist"]:int(r["valor"]) for r in csv.DictReader(f) if r["ativo"]=="postes" and r["medida"]=="quantidade" and r["status"]=="aprovado"}
    saida.mkdir(parents=True, exist_ok=True)
    for dist in PILOTO:
        origem = fontes[dist]
        arq = entrada / f"{dist}.zip"
        parq = entrada / f"{dist}.parquet"
        prov = entrada / f"{dist}.json"
        usar_parquet = parq.is_file()
        if usar_parquet:
            registro = json.loads(prov.read_bytes())
            if registro.get("sha256_gdb")!=origem["sha256"] or registro.get("entidade")!="PONNOT" or registro.get("ano")!=2025:
                raise ValueError("Proveniência do Parquet incompatível")
            entrada_sha = hashfile(parq)
            if entrada_sha!=registro.get("sha256_parquet"):
                raise ValueError("Hash do Parquet divergente")
        else:
            entrada_sha = hashfile(arq)
            if entrada_sha!=origem["sha256"]:
                raise ValueError("Hash da publicação divergente")
        assinatura = [entrada_sha,hashfile(Path(__file__)),totais[dist]]
        dest = saida/f"postes-{dist}.parquet"
        checkpoint = dest.with_suffix(".json")
        if dest.exists() and checkpoint.exists():
            anterior = json.loads(checkpoint.read_bytes())
            if anterior["assinatura"]==assinatura and anterior["produto_sha256"]==hashfile(dest):
                continue
        with TemporaryDirectory(dir=saida) as temp:
            tmp = Path(temp)
            if not usar_parquet:
                parq = tmp/"PONNOT.parquet"
                extrair_gdb(arq,parq)
            with duckdb.connect(config={"memory_limit":f"{memoria}MB","threads":1,"temp_directory":str(tmp)}) as db:
                db.read_parquet(str(parq)).create_view("pontos")
                n,unicos,nulos,outra_dist = db.execute("""
                    SELECT count(*), count(DISTINCT COD_ID), count(*) FILTER (WHERE nullif(trim(COD_ID),'') IS NULL),
                           count(*) FILTER (WHERE DIST IS DISTINCT FROM ?)
                    FROM pontos WHERE TIP_PN='POS'""",[int(dist)]).fetchall()[0]
                if n!=totais[dist] or n!=unicos or nulos or outra_dist:
                    raise ValueError(f"Falha de reconciliação ou identidade em DIST {dist}: {n}/{unicos}/{totais[dist]}")
                db.sql("""SELECT DIST,2025 AS ano,MUN,CONJ,ARE_LOC,TUC,POS,SITCONT,ESTR,MAT,ALT,ESF,count(*) AS quantidade
                          FROM pontos WHERE TIP_PN='POS' GROUP BY ALL ORDER BY ALL""").write_parquet(str(tmp/"grupo.parquet"),compression="zstd")
            os.replace(tmp/"grupo.parquet",dest)
        gravar(checkpoint,serializar({"assinatura":assinatura,"produto_sha256":hashfile(dest),"gdb_sha256":origem["sha256"],
               "item_id":origem["item_id"],"dist":dist,"ano":2025,"registros":n,"unicos":unicos,"entidade":"PONNOT"}))


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--entrada",type=Path,required=True)
    p.add_argument("--saida",type=Path,required=True)
    p.add_argument("--memory-mb",type=int,default=768)
    args=p.parse_args()
    executar(args.entrada,args.saida,args.memory_mb)

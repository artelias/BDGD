"""Snapshot CKAN. O arquivo de controle só muda depois da validação de todos os recursos."""
import argparse
import hashlib
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from patrimonio.parquet import hashfile

HERE = Path(__file__).resolve().parent
LOCK = HERE / "fontes" / "bpr.lock.json"
CKAN = "https://dadosabertos.aneel.gov.br"
BANCOS = {"SE": "bpr-banco-de-precos-de-referencia-subestacao",
          "LT": "bpr-banco-de-precos-de-referencia-linha-de-transmissao"}


def gravar(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(data)
            f.close()
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def serializar(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()


def adquirir(cache, atualizar=False, lock=LOCK):
    lock = Path(lock)
    anterior = json.loads(lock.read_bytes()) if lock.exists() else []
    por_id = {r["id"]: r for r in anterior}
    if not atualizar:
        if not anterior:
            raise ValueError("Snapshot ausente. Use --atualizar.")
        for r in anterior:
            dest = cache / r["sha256"]
            if not dest.exists():
                with urlopen(r["url"], timeout=90) as f:
                    data = f.read()
                if hashlib.sha256(data).hexdigest() != r["sha256"]:
                    raise ValueError(f"Fonte mudou: {r['nome']}. Gere um novo snapshot.")
                gravar(dest, data)
            if hashfile(dest) != r["sha256"]:
                raise ValueError(f"Cache divergente: {dest.name}")
        return anterior
    recursos = []
    for banco, slug in BANCOS.items():
        with urlopen(f"{CKAN}/api/3/action/package_show?id={slug}", timeout=60) as f:
            pacote = json.load(f)["result"]
        for item in pacote["resources"]:
            formato = item["format"].upper()
            if formato not in {"CSV", "PDF"}:
                raise ValueError(f"Novo formato no CKAN: {formato}")
            registro = {"banco": banco, "id": item["id"], "nome": item["url"].rsplit("/", 1)[-1],
                        "formato": formato, "url": item["url"], "versao": item["last_modified"],
                        "hash_ckan": item["hash"], "licenca": pacote["license_id"],
                        "licenca_url": pacote["license_url"]}
            anterior_r = por_id.get(item["id"])
            if (anterior_r and all(anterior_r.get(k) == v for k,v in registro.items())
                    and (cache / anterior_r["sha256"]).is_file()
                    and hashfile(cache / anterior_r["sha256"]) == anterior_r["sha256"]):
                recursos.append(anterior_r)
                continue
            with urlopen(item["url"], timeout=120) as f:
                b = f.read()
            if len(b) != item["size"] or (item["hash"] and hashlib.md5(b).hexdigest() != item["hash"]):
                raise ValueError(f"Tamanho ou hash CKAN divergente: {item['id']}")
            if (formato == "PDF" and not b.startswith(b"%PDF")) or (formato == "CSV" and b";" not in b.splitlines()[0]):
                raise ValueError(f"Formato divergente: {item['id']}")
            registro.update(sha256=hashlib.sha256(b).hexdigest(), bytes=len(b))
            gravar(cache / registro["sha256"], b)
            recursos.append(registro)
    gravar(lock, serializar(recursos))
    return recursos


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--cache", type=Path, required=True)
    p.add_argument("--atualizar", action="store_true")
    args = p.parse_args()
    print(len(adquirir(args.cache, args.atualizar)), "recursos verificados")

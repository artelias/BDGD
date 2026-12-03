"""NUC-46 - projecoes nacionais materializadas dos cubos territoriais (consultas nacionais sem baixar 99 cubos completos).

Problema (medicao de 02/12, 4G simulada): "Analisar por Subestacao" no Brasil baixava os 99 cubos territoriais do conceito
(110 JSON, 35 MB) e os reduzia no navegador; "Medidores por municipio" idem (102 JSON, 31 MB).

Produto: para cada conceito, um arquivo por PROJECAO planejada (conjunto de dimensoes), com um bloco por DIST igual, linha a
linha, ao que o navegador obtinha com reduzirTerritorial(<arquivo da DIST>, dims) - mesma regra de soma (nulo em qualquer linha
do grupo -> nulo; -1 "nao se aplica" nao soma), mesma ordem de grupos e de codigos. O navegador junta os blocos das DISTs do
escopo com o mesmo mesclarTerritorial() de antes: os numeros, rankings, participacoes e CSV sao os mesmos, sem aproximacao,
amostragem ou truncamento.

Projecoes planejadas (nao todas as combinacoes de filtros): para cada item do menu com cubo territorial,
  {agrupamento} U {dimensoes do recorte-base do item} U {dimensao dos cartoes}   com agrupamento em SUB, CTMT, CONJ e municipio,
  e a mesma projecao com a localizacao (ARE_LOC), usada pelo recorte universal Urbana/Rural junto do agrupamento.
Combinacoes fora do plano (ex.: uma caracteristica tecnica a mais no Brasil) continuam pelo caminho anterior, por DIST.

Saida: <web>/territorial/projecoes/<conceito>/<dims>.json, <web>/territorial/projecoes/indice.json (enxuto, lido pelo navegador:
dimensoes, arquivo, bytes e linhas de cada projecao), <web>/territorial/projecoes/manifesto.json (sha256 de cada projecao e do
arquivo de origem de cada DIST - o teste tests/projecoes-territoriais.test.ts recusa projecao defasada) e <saida_qa>/projecoes_reconciliacao.csv (por conceito, projecao e DIST: soma de cada medida na
projecao x no arquivo completo; a publicacao e abortada em qualquer divergencia).

Uso: python etl/bdgd2025/97_projecoes_territoriais.py <web_public_data_2025-12-31> <saida_qa> [conceito ...]
"""
import csv, hashlib, json, pathlib, sys, time

WEB, QA = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
SO = set(sys.argv[3:])
T = WEB / "territorial"
OUT = T / "projecoes"
AGRUPAMENTOS = ("sub", "ctmt", "conj", "municipio")
FALTA = object()


def somar(acc, v):
    """mesma regra de reduzirTerritorial (web/src/lib/filtros-universais.ts) e do motor de cubos"""
    if v == -1:
        return -1 if acc is FALTA else acc
    if acc is FALTA or acc == -1:
        return v
    if acc is None or v is None:
        return None
    return acc + v


def reduzir(x, manter):
    """porta exata de reduzirTerritorial: grupos na ordem da primeira ocorrencia, codigos usados em ordem crescente do indice."""
    c = x["cubos"]["territorial"]
    dims = [d for d in c["dims"] if d in manter]
    if len(dims) == len(c["dims"]):
        return x
    pos = [c["dims"].index(d) for d in dims]
    nd = len(c["dims"])
    nm = len(c["rows"][0]) - nd if c["rows"] else len(x["medidas"])
    grupos = {}
    for r in c["rows"]:
        k = tuple(r[p] for p in pos)
        g = grupos.get(k)
        if g is None:
            g = [FALTA] * nm
            grupos[k] = g
        for j in range(nm):
            g[j] = somar(g[j], r[nd + j])
    usados = [sorted({k[i] for k in grupos}) for i in range(len(dims))]
    valores, rotulos, novo = {}, {}, []
    for i, d in enumerate(dims):
        valores[d] = [x["valores"][d][v] for v in usados[i]]
        rx = x.get("rotulos", {}).get(d) or {}
        rotulos[d] = {code: rx[code] for code in valores[d] if code in rx}
        novo.append({v: j for j, v in enumerate(usados[i])})
    rows = [[novo[i][v] for i, v in enumerate(k)] + [None if m is FALTA else m for m in g] for k, g in grupos.items()]
    return {**x, "valores": valores, "rotulos": rotulos, "cubos": {"territorial": {"dims": dims, "entidades": c["entidades"], "rows": rows}}}


def total(rows, nd):
    """soma por medida com a mesma regra (reconciliacao projecao x arquivo completo)"""
    nm = len(rows[0]) - nd if rows else 0
    acc = [FALTA] * nm
    for r in rows:
        for j in range(nm):
            acc[j] = somar(acc[j], r[nd + j])
    return [None if a is FALTA else a for a in acc]


def iguais(a, b):
    if a is None or b is None:
        return a is b
    return abs(a - b) <= 1e-9 * max(1.0, abs(a), abs(b))


def plano(index, indice_t):
    """projecoes por conceito a partir dos itens do menu (mesma regra de cartoes() e recorteDe() do ConceitoPainel)."""
    cat = index["conceitos"]
    out = {}
    for g in cat["menu"]:
        for it in g["itens"]:
            cid = it.get("conceito")
            if not cid or cid not in indice_t["conceitos"]:
                continue
            dims_t = indice_t["conceitos"][cid]["dims"]
            cfg = cat["conceitos"][cid]
            base = {k for k, v in (it.get("filtro") or {}).items() if v} | {k for k, v in (it.get("excluir") or {}).items() if v}
            fixa = bool(cfg.get("categoria")) and bool((it.get("filtro") or {}).get(cfg["categoria"]))
            card = ("a1" if "a1" in cfg["cubos"]["principal"] else None) if fixa else cfg.get("categoria")
            b = out.setdefault(cid, {"base": set(), "itens": set(), "dims_t": dims_t, "por_item": {}})
            exato = {d for d in (*base, *([card] if card else [])) if d in dims_t}
            b["base"] |= exato
            b["itens"].add(it["id"])
            b["por_item"][it["id"]] = exato
    # uma projecao por agrupamento com a UNIAO das dimensoes-base e de cartoes dos itens do conceito (o navegador reduz o excedente
    # com a mesma regra exata); a variante com localizacao (recorte universal Urbana/Rural) so para SUB, CONJ e municipio - em CTMT
    # ela custaria de 2 a 5 MB por conceito e o caso continua atendido pelo caminho por DIST
    pl = {}
    for cid, b in out.items():
        for por in AGRUPAMENTOS:
            if por not in b["dims_t"]:
                continue
            for extra in ((), ("area",)) if por != "ctmt" else ((),):
                alvo = {por, *b["base"], *extra}
                pl.setdefault(cid, {})[tuple(d for d in b["dims_t"] if d in alvo)] = b["itens"]
            # Explorar Infraestrutura (03/12): a projecao EXATA de cada item no agrupamento por alimentador, quando menor que a uniao.
            # Ex.: Transformadores pede {ctmt, tipo}; a uniao {ctmt, tipo, a1} (por causa de Transformadores de medida) custava 2,1 MB
            # e a reducao de a1 na CPU do celular. Mesma regra de reducao; o navegador escolhe a menor projecao que cobre o pedido.
            if por == "ctmt":
                for iid, exato in b["por_item"].items():
                    d = tuple(x for x in b["dims_t"] if x in {por, *exato})
                    if d not in pl[cid]:
                        pl[cid][d] = {i for i, e in b["por_item"].items() if e <= set(d)}
    return pl


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main():
    index = json.loads((WEB / "index.json").read_text(encoding="utf-8"))
    indice_t = json.loads((T / "indice.json").read_text(encoding="utf-8"))
    pl = plano(index, indice_t)
    QA.mkdir(parents=True, exist_ok=True)
    idx_path, man_path = OUT / "indice.json", OUT / "manifesto.json"
    anterior = json.loads(man_path.read_text(encoding="utf-8")) if man_path.exists() else {}
    manifesto = {"versao": indice_t["versao"], "data_base": indice_t["data_base"], "gerador": "etl/bdgd2025/97_projecoes_territoriais.py",
                 "regra": "bloco por DIST = reduzirTerritorial(territorial/<conceito>/<dist>.json, dims); juntar com mesclarTerritorial",
                 "conceitos": {c: v for c, v in (anterior.get("conceitos") or {}).items() if anterior.get("versao") == indice_t["versao"] and c in pl and c not in (SO or pl)}}
    rec_path = QA / "projecoes_reconciliacao.csv"
    rec = [r for r in csv.DictReader(open(rec_path, encoding="utf-8"))] if rec_path.exists() else []
    rec = [r for r in rec if r["conceito"] not in (SO or pl)]
    falhas = 0
    for cid in sorted(pl):
        if SO and cid not in SO:
            continue
        t0 = time.time()
        projs = sorted(pl[cid], key=lambda d: (AGRUPAMENTOS.index(next(x for x in d if x in AGRUPAMENTOS)) if any(x in AGRUPAMENTOS for x in d) else 9, len(d), d))
        partes = {d: [] for d in projs}
        fontes = {}
        a1_comum = None
        arquivos = sorted((T / cid).glob("*.json"), key=lambda p: int(p.stem))
        dists_idx = indice_t["conceitos"][cid]["dists"]
        if [int(p.stem) for p in arquivos] != sorted(dists_idx):
            sys.exit(f"{cid}: arquivos por DIST diferentes do indice territorial")
        for p in arquivos:
            x = json.loads(p.read_text(encoding="utf-8"))
            fontes[str(x["dist"])] = sha(p)
            c = x["cubos"]["territorial"]
            ref = total(c["rows"], len(c["dims"]))
            if a1_comum is None:
                a1_comum = x.get("a1PorTuc")
            for d in projs:
                r = reduzir(x, set(d))
                cr = r["cubos"]["territorial"]
                if list(d) != cr["dims"]:
                    sys.exit(f"{cid}/{d}: dimensoes da projecao divergentes na DIST {x['dist']}")
                tot = total(cr["rows"], len(cr["dims"]))
                ok = len(tot) == len(ref) and all(iguais(a, b) for a, b in zip(tot, ref))
                falhas += 0 if ok else 1
                rec.append({"conceito": cid, "projecao": "+".join(d), "dist": x["dist"], "linhas_completo": len(c["rows"]), "linhas_projecao": len(cr["rows"]),
                            "total_completo": json.dumps(ref), "total_projecao": json.dumps(tot), "ok": ok})
                bloco = {"dist": x["dist"], "valores": r["valores"], "rotulos": r["rotulos"], "entidades": cr["entidades"], "rows": cr["rows"]}
                if x.get("a1PorTuc") != a1_comum:
                    bloco["a1PorTuc"] = x.get("a1PorTuc")
                if x.get("cobertura_incompleta"):
                    bloco["cobertura_incompleta"] = x["cobertura_incompleta"]
                partes[d].append(bloco)
            medidas, ident = x["medidas"], x["id"]
            del x
        lst = []
        for d in projs:
            obj = {"id": ident, "versao": indice_t["versao"], "dims": list(d), "medidas": medidas, **({"a1PorTuc": a1_comum} if a1_comum is not None else {}), "partes": partes[d]}
            nome = "-".join(d) + ".json"
            arq = OUT / cid / nome
            arq.parent.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            lst.append({"dims": list(d), "arquivo": f"{cid}/{nome}", "bytes": arq.stat().st_size, "linhas": sum(len(b["rows"]) for b in partes[d]),
                        "dists": len(partes[d]), "itens": sorted(pl[cid][d]), "sha256": sha(arq)})
        # remove projecoes antigas do conceito que sairam do plano
        validos = {x["arquivo"].split("/", 1)[1] for x in lst}
        for velho in (OUT / cid).glob("*.json"):
            if velho.name not in validos:
                velho.unlink()
        manifesto["conceitos"][cid] = {"projecoes": lst, "fontes_sha256": fontes}
        print(f"{cid}: {len(lst)} projecoes, {sum(x['bytes'] for x in lst) / 1e6:.1f} MB, {time.time() - t0:.0f}s", flush=True)
    campos = ["conceito", "projecao", "dist", "linhas_completo", "linhas_projecao", "total_completo", "total_projecao", "ok"]
    with open(rec_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=campos)
        w.writeheader()
        w.writerows(rec)
    if falhas:
        sys.exit(f"{falhas} projecoes divergentes do arquivo completo: indice NAO publicado (ver {rec_path})")
    idx_path.parent.mkdir(parents=True, exist_ok=True)
    man_path.write_text(json.dumps(manifesto, ensure_ascii=False, indent=1), encoding="utf-8")
    indice = {"versao": manifesto["versao"], "data_base": manifesto["data_base"],
              "conceitos": {c: {"projecoes": [{k: x[k] for k in ("dims", "arquivo", "bytes", "linhas")} for x in v["projecoes"]]} for c, v in sorted(manifesto["conceitos"].items())}}
    idx_path.write_text(json.dumps(indice, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"conceitos": len(indice["conceitos"]), "projecoes": sum(len(v["projecoes"]) for v in indice["conceitos"].values()),
                      "mb": round(sum(x["bytes"] for v in indice["conceitos"].values() for x in v["projecoes"]) / 1e6, 1)}))


if __name__ == "__main__":
    main()

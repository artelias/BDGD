"""NUC-38 - indices nacionais de infraestrutura para o portal, derivados SOMENTE do pacote web ja publicado.

Nao abre o staging nem altera nenhum arquivo existente: le inventario/<dist>.json (subestacoes, alimentadores, circuitos AT e
conjuntos por distribuidora, gerados por 77_conceitos.py) e escreve arquivos novos, por tipo, para que o portal pesquise e liste
objetos de TODAS as distribuidoras sem baixar os 99 inventarios completos:

  territorial/busca/<nivel>.json     nivel = sub | ctmt | conj; uma linha por objeto real: [dist, chave, nome, sub]
                                     (sub = codigo SUB do cadastro do alimentador, so para agrupar a navegacao; vazio nos demais)
  inventario/nacional/<tipo>.json    tipo = sub | ctmt | ctat | conj; a tabela do inventario de todas as DISTs, com a coluna
                                     "dist" na frente (uniao das colunas; coluna ausente numa DIST = null, nunca zero)

Identidade de cada objeto: (dist, chave) - os codigos sao proprios de cada distribuidora. Linhas tecnicas (SEM_CODIGO,
SEM_VINCULO, NA, AMBIGUO) entram no inventario nacional (reconciliam o total) e ficam fora do indice de busca (nao sao opcao).
Checagem: a soma de cada coluna numerica no arquivo nacional = soma das mesmas colunas nos arquivos por DIST (sai com codigo 1).

Uso: python etl/bdgd2025/91_infra_nacional_web.py <web_public_data_2025-12-31>
"""
import json, pathlib, sys

WEB = pathlib.Path(sys.argv[1])
INV = WEB / "inventario"
TECNICAS = {"SEM_CODIGO", "SEM_VINCULO", "NA", "AMBIGUO"}
TIPOS = ("sub", "ctmt", "ctat", "conj")
NIVEIS_BUSCA = ("sub", "ctmt", "conj")
VERSAO = "infra-nacional-2025-12-31/1"


def dump(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    arquivos = sorted((p for p in INV.glob("*.json")), key=lambda p: int(p.stem))
    por_dist = {int(p.stem): json.loads(p.read_text(encoding="utf-8")) for p in arquivos}
    falhas = 0
    for tipo in TIPOS:
        cols = []
        for inv in por_dist.values():
            for c in (inv.get(tipo) or {}).get("cols", []):
                if c not in cols:
                    cols.append(c)
        rows, ref = [], {}
        for d, inv in por_dist.items():
            t = inv.get(tipo)
            if not t:
                continue
            ix = {c: i for i, c in enumerate(t["cols"])}
            for r in t["rows"]:
                rows.append([d, *[r[ix[c]] if c in ix else None for c in cols]])
                for c, i in ix.items():
                    if isinstance(r[i], (int, float)) and not isinstance(r[i], bool):
                        ref[c] = ref.get(c, 0) + r[i]
        # NUC-48: atributos geométricos calculados offline (94_area_objetos.py) entram como coluna, pela chave (DIST, código)
        attr = WEB / "inventario" / "atributos" / f"{tipo}.json"
        if attr.exists():
            at = json.loads(attr.read_text(encoding="utf-8"))
            nome_col = at["campos"][2]
            val = {(r[0], str(r[1])): r[2] for r in at["rows"]}
            ic = cols.index("chave") + 1
            cols.append(nome_col)
            for r in rows:
                r.append(val.get((r[0], str(r[ic]))))
        # NUC-49: município espacial (96_municipio_espacial.py): nome "Município (UF)" e fração (área ou km), pela chave (DIST, código)
        for sufixo, colunas in (("municipio", ["mun_espacial", "mun_espacial_fracao"]), ("municipio_atendido", ["mun_atendido", "mun_atendido_fracao"])):
            mun = WEB / "inventario" / "atributos" / f"{tipo}_{sufixo}.json"
            if mun.exists():
                mu = json.loads(mun.read_text(encoding="utf-8"))
                nomes = mu.get("nomes", {})
                val = {(r[0], str(r[1])): (nomes.get(r[2], r[2]) if r[2] else None, r[3]) for r in mu["rows"]}
                ic = cols.index("chave") + 1
                cols += colunas
                for r in rows:
                    v = val.get((r[0], str(r[ic])), (None, None))
                    r += [v[0], v[1]]
        dists = sorted({r[0] for r in rows})
        dump(WEB / "inventario" / "nacional" / f"{tipo}.json", {"versao": VERSAO, "tipo": tipo, "cols": ["dist", *cols], "dists": dists, "rows": rows})
        # reconciliacao coluna a coluna com os arquivos por DIST
        for c, v in ref.items():
            j = cols.index(c) + 1
            s = sum(r[j] for r in rows if isinstance(r[j], (int, float)) and not isinstance(r[j], bool))
            if abs(s - v) > 1e-6 * max(1, abs(v)):
                falhas += 1
                print(f"DIVERGENCIA {tipo}.{c}: nacional {s} x por DIST {v}")
        print(f"inventario/nacional/{tipo}.json: {len(rows)} linhas, {len(dists)} DISTs, {len(cols)} colunas")
        if tipo in NIVEIS_BUSCA:
            ic, inome = cols.index("chave") + 1, cols.index("nome") + 1
            isub = cols.index("sub") + 1 if "sub" in cols else None
            busca = [[r[0], str(r[ic]), str(r[inome] or ""), str(r[isub] or "") if isub and tipo == "ctmt" else ""] for r in rows if str(r[ic]) not in TECNICAS]
            dump(WEB / "territorial" / "busca" / f"{tipo}.json", {"versao": VERSAO, "nivel": tipo, "cols": ["dist", "chave", "nome", "sub"], "rows": busca})
            print(f"territorial/busca/{tipo}.json: {len(busca)} objetos")
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()

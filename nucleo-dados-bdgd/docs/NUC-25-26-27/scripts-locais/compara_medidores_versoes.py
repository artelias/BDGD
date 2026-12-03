"""NUC-38 (Preview B) - medidores: cobertura territorial antes x depois da reserva PAC classificada, por DIST e dimensao.

Le o cubo territorial de medidores publicado numa revisao git (antes) e o da arvore de trabalho (depois); para cada DIST e cada
dimensao (sub, ctmt, conj, municipio, area) soma os medidores com codigo VINCULADO e em cada balde tecnico (SEM_VINCULO, AMBIGUO,
SEM_CODIGO, NA). Confere que o total por DIST nao muda (o vinculo so redistribui, nunca cria ou remove medidor).
Uso: python compara_medidores_versoes.py <repo> <rev_antes> <saida.csv>
"""
import csv, json, pathlib, subprocess, sys

REPO, REV, OUT = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
REL = "web/public/data/2025-12-31/territorial/medidores"
TEC = ("SEM_VINCULO", "AMBIGUO", "SEM_CODIGO", "NA")
DIMS = ("sub", "ctmt", "conj", "municipio", "area")


def resumo(o):
    c = o["cubos"]["territorial"]
    iq = len(c["dims"]) + o["medidas"].index("quantidade")
    r = {"total": sum(x[iq] or 0 for x in c["rows"])}
    for dim in DIMS:
        i = c["dims"].index(dim)
        cont = dict.fromkeys(("VINCULADO",) + TEC, 0)
        for x in c["rows"]:
            v = o["valores"][dim][x[i]]
            k = v.split(":", 1)[1] if ":" in v else v
            cont[k if k in TEC else "VINCULADO"] += x[iq] or 0
        for k, n in cont.items():
            r[f"{dim}_{k.lower()}"] = n
    return r


linhas, falhas, tot = [], 0, {}
base = REPO / "nucleo-dados-bdgd" if (REPO / "nucleo-dados-bdgd").exists() else REPO
for p in sorted((base / REL).glob("*.json"), key=lambda p: int(p.stem)):
    d = int(p.stem)
    antes = json.loads(subprocess.run(["git", "-C", str(base), "show", f"{REV}:nucleo-dados-bdgd/{REL}/{d}.json"], capture_output=True, check=True).stdout)
    depois = json.loads(p.read_text(encoding="utf-8"))
    a, b = resumo(antes), resumo(depois)
    r = {"dist": d, "medidores": b["total"], "total_igual": a["total"] == b["total"]}
    for k in a:
        if k == "total":
            continue
        r[f"{k}_antes"], r[f"{k}_depois"] = a[k], b[k]
        tot[f"{k}_antes"] = tot.get(f"{k}_antes", 0) + a[k]
        tot[f"{k}_depois"] = tot.get(f"{k}_depois", 0) + b[k]
    falhas += not r["total_igual"]
    linhas.append(r)
with open(OUT, "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=list(linhas[0].keys()))
    w.writeheader()
    w.writerows(linhas)
print(json.dumps({"dists": len(linhas), "medidores": sum(r["medidores"] for r in linhas), "dists_com_total_diferente": falhas,
                  **{k: v for k, v in tot.items() if k.startswith("municipio_") or k.startswith("sub_")}}, ensure_ascii=False, indent=1))
sys.exit(1 if falhas else 0)

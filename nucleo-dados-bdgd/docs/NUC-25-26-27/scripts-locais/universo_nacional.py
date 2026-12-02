"""NUC-27 - universo nacional por ano (2022-2025): quem tem BDGD em cada competência e por que os códigos do universo histórico
ficam dentro ou fora do denominador do período. Lê somente o pacote versionado (serie.json, index.json, eventos_sucessao.csv).

Saida: docs/NUC-25-26-27/universo-nacional-2022-2025.csv (uma linha por código DIST) e resumo por ano no stdout.
Uso:   python universo_nacional.py
"""
import csv, json, pathlib
from collections import defaultdict

REPO = pathlib.Path(__file__).resolve().parents[3]
WEB = REPO / "web" / "public" / "data"
serie = json.loads((WEB / "historico" / "serie.json").read_text(encoding="utf-8"))
idx = json.loads((WEB / "2025-12-31" / "index.json").read_text(encoding="utf-8"))
eventos = {r["dist_origem"]: r for r in csv.DictReader(open(REPO / "output-historico" / "2022-2025" / "eventos_sucessao.csv", encoding="utf-8"))}
cob = {c["ano"]: c for c in serie["cobertura"]}

anos = defaultdict(set)
for bloco in ("original", "perimetro"):
    for rows in serie[bloco].values():
        for r in rows:
            if r[2] is not None:
                anos[str(r[0])].add(r[1])
pacote = {str(d["dist"]) for d in idx["distribuidoras"]}
sem = idx["release"]["cobertura"]["sem_publicacao_2025"]
# situação pública verificada em 02/12/2026 (fontes no AUDITORIA-BRASIL.md); nenhuma afirma encerramento
LACUNAS = {"2904": "Cooperaliança (Içara/SC): permissionária em operação; finalista do Prêmio ANEEL de Satisfação do Consumidor 2025",
           "5274": "Ceres (Resende/RJ): permissionária com processo tarifário na ANEEL; sem prova de encerramento",
           "5279": "Cerci (Itaboraí/RJ): permissionária com processo tarifário na ANEEL; sem prova de encerramento"}

linhas = []
for d in sorted(pacote | set(sem), key=int):
    a = sorted(anos.get(d, set()))
    if d in pacote:
        cls, motivo = "em_operacao_com_bdgd_2025", "BDGD 2025 processada no pacote"
    elif d in eventos:
        e = eventos[d]
        cls, motivo = "sucedida", f"incorporada por {e['dist_destino_2025']} ({e['tipo_evento']}, efetivação {e['data_efetivacao']}); fonte: {e['fonte_oficial']}"
    elif not a:
        cls, motivo = "fora_do_periodo", "nenhuma BDGD em 2022, 2023, 2024 nem 2025 no acervo; status regulatório atual não afirmado"
    else:
        cls, motivo = "lacuna_2025", LACUNAS.get(d, "BDGD anterior a 2025 sem BDGD 2025 no pacote; sem prova de encerramento")
    linhas.append({"dist": d, "nome": serie["nomes"].get(d, ""), "anos_com_bdgd": " ".join(map(str, a)), "classe": cls,
                   "no_denominador_2025": cls in ("em_operacao_com_bdgd_2025", "lacuna_2025"), "motivo_evidencia": motivo})

dest = REPO / "docs" / "NUC-25-26-27" / "universo-nacional-2022-2025.csv"
with open(dest, "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=list(linhas[0].keys()), lineterminator="\n"); w.writeheader(); w.writerows(linhas)
por_classe = defaultdict(list)
for l in linhas: por_classe[l["classe"]].append(l["dist"])
print({k: len(v) for k, v in por_classe.items()})
for ano in (2022, 2023, 2024, 2025):
    com = sorted((d for d, a in anos.items() if ano in a), key=int)
    print(ano, "com BDGD validada na série:", len(com), "| catálogo:", cob[ano]["publicadas"], "publicadas,", cob[ano]["validadas"], "validadas,",
          cob[ano]["competencia_divergente"], "com competência divergente | status", cob[ano]["status_ano"])
print("->", dest)

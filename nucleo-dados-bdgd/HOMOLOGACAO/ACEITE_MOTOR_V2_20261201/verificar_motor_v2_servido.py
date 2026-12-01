"""Verifica o estado do Motor V2 num domínio servido, sem alterar nada (só leitura HTTP).

Uso:
  python -X utf8 verificar_motor_v2_servido.py <URL_BASE> <esperado> [--share TOKEN] [--saida ARQUIVO.json]

  <esperado> = fechado     -> /data/motor-v2/indice.json responde 404 e o laboratório mostra só o portão
               publicacao  -> perfil publicacao-experimental-termo-08/1, os 115 arquivos com o SHA-256 do manifesto
                              SHA256_PERFIL_PUBLICO_c0746f1.txt, rótulo "Laboratório experimental" (nunca "Homologação")
               homologacao -> mesmo perfil e hashes, rótulo de homologação (preview)
  --share TOKEN  valor de _vercel_share de um link de compartilhamento (só para previews protegidos)

Saída: código 0 se tudo confere, 1 caso contrário.
"""
import hashlib, http.cookiejar, json, os, re, sys, urllib.error, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
MANIFESTO = os.path.join(AQUI, "SHA256_PERFIL_PUBLICO_c0746f1.txt")
PERFIL = "publicacao-experimental-termo-08/1"
EXCLUIDAS = {"consumidores|quantidade", "reguladores|potencia_kva", "trafo_dist|potencia_kva", "trafo_forca|potencia_kva", "trafo_medida|potencia_kva"}


def main():
    a = sys.argv[1:]
    if len(a) < 2 or a[1] not in ("fechado", "publicacao", "homologacao"):
        sys.exit(__doc__)
    base, esperado = a[0].rstrip("/"), a[1]
    share = a[a.index("--share") + 1] if "--share" in a else None
    saida = a[a.index("--saida") + 1] if "--saida" in a else None
    abrir = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def get(caminho):
        req = urllib.request.Request(base + caminho, headers={"User-Agent": "verificacao-motor-v2"})
        try:
            with abrir.open(req, timeout=60) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, b""

    if share:
        get(f"/?_vercel_share={share}")  # grava o cookie de acesso do preview

    falhas, rel = [], {"base": base, "esperado": esperado}
    st_ix, ix_bytes = get("/data/motor-v2/indice.json")
    st_lab, lab = get("/laboratorio-motor-v2/")
    html = lab.decode("utf-8", "replace")
    rel["status_indice"], rel["status_laboratorio"] = st_ix, st_lab
    if st_lab != 200 and not (esperado == "fechado" and st_lab == 404):  # RC 1.0 não tem a rota do laboratório
        falhas.append(f"laboratório respondeu {st_lab}")

    if esperado == "fechado":
        if st_ix != 404:
            falhas.append(f"/data/motor-v2/indice.json respondeu {st_ix} (esperado 404)")
        if st_lab == 200 and "portão de publicação" not in html:
            falhas.append("laboratório sem o texto do portão de publicação")
        for proibido in ("Laboratório experimental · não homologado", "Homologação · experimental"):
            if proibido in html:
                falhas.append(f"laboratório mostra '{proibido}' com o portão fechado")
    else:
        if st_ix != 200:
            falhas.append(f"/data/motor-v2/indice.json respondeu {st_ix}")
        else:
            ix = json.loads(ix_bytes)
            if ix.get("perfil") != PERFIL:
                falhas.append(f"perfil {ix.get('perfil')!r}")
            chaves = {f"{o['objetivo']}|{o['metrica']}" for o in ix.get("objetivos", [])}
            if len(chaves) != 25 or chaves & EXCLUIDAS:
                falhas.append(f"objetivos: {len(chaves)}; excluídos presentes: {sorted(chaves & EXCLUIDAS)}")
            if re.search(rb'"total_2030"\s*:|agregado_extremos', ix_bytes):
                falhas.append("índice com total de extremos")
        manifesto = {}
        for linha in open(MANIFESTO, encoding="utf-8"):
            h, nome = linha.split(maxsplit=1)
            manifesto[nome.strip().lstrip("*").removeprefix("./")] = h
        divergentes = []
        for nome, h in sorted(manifesto.items()):
            st, corpo = get("/data/motor-v2/" + nome)
            if st != 200 or hashlib.sha256(corpo).hexdigest() != h:
                divergentes.append({"arquivo": nome, "status": st})
            elif nome.startswith("distribuidoras/") and re.search(rb"potencia_kva|consumidores_reconciliado|-?\d+(?:[.,]\d+)?\s*a\.a\.", corpo):
                divergentes.append({"arquivo": nome, "conteudo": "fora do escopo"})
        rel["arquivos_conferidos"], rel["divergentes"] = len(manifesto), divergentes
        if divergentes:
            falhas.append(f"{len(divergentes)} de {len(manifesto)} arquivos divergentes do manifesto")
        rotulo = "Laboratório experimental · não homologado" if esperado == "publicacao" else "Homologação · experimental · não homologado"
        if rotulo not in html:
            falhas.append(f"laboratório sem o rótulo '{rotulo}'")
        if esperado == "publicacao" and "Homologação · experimental" in html:
            falhas.append("produção mostra rótulo de homologação")

    rel["falhas"] = falhas
    rel["resultado"] = "OK" if not falhas else "FALHA"
    texto = json.dumps(rel, ensure_ascii=False, indent=1)
    if saida:
        open(saida, "w", encoding="utf-8").write(texto)
    print(json.dumps({k: v for k, v in rel.items() if k != "divergentes"}, ensure_ascii=False, indent=1))
    sys.exit(0 if not falhas else 1)


if __name__ == "__main__":
    main()

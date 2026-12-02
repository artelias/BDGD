"""Compara os arquivos de public/ do commit publicado com o que o dominio de producao serve."""
import hashlib, subprocess, sys, json, urllib.request, urllib.error, concurrent.futures as cf
REPO=r"D:\NUCLEO_BDGD_2025\repo"; SHA=sys.argv[1]; BASE=sys.argv[2].rstrip('/'); OUT=sys.argv[3]
PFX="nucleo-dados-bdgd/web/public/"
nomes=subprocess.run(["git","-C",REPO,"ls-tree","-r","--name-only",SHA,PFX],capture_output=True,text=True,check=True).stdout.split()
def blob(p): return subprocess.run(["git","-C",REPO,"show",f"{SHA}:{p}"],capture_output=True,check=True).stdout
def get(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"verificacao-integridade"}),timeout=60) as r: return r.status,r.read()
    except urllib.error.HTTPError as e: return e.code,b""
def um(p):
    rel=p[len(PFX):]; st,b=get(f"{BASE}/{rel}"); g=blob(p)
    return rel,st,hashlib.sha256(g).hexdigest()==hashlib.sha256(b).hexdigest(),len(g),len(b)
with cf.ThreadPoolExecutor(12) as ex: res=list(ex.map(um,nomes))
ok=sum(1 for r in res if r[1]==200 and r[2]); div=[r for r in res if not(r[1]==200 and r[2])]
rotas={}
for rota in ["/","/explorar/","/matriz/","/comparar/","/evolucao/","/previsoes/","/metodologia/","/confiabilidade/","/auditoria-publicacoes/","/design/","/laboratorio-motor-v2/"]:
    st,b=get(BASE+rota); rotas[rota]={"status":st,"bytes":len(b),"menciona_motor_v2":b.lower().count(b"motor v2")}
sond={u:get(BASE+u)[0] for u in ["/data/motor-v2/indice.json","/data/motor-v2/","/data-motor-v2/indice.json"]}
r={"sha":SHA,"base":BASE,"arquivos":len(res),"identicos":ok,"divergentes":[dict(zip(["arquivo","status","igual","bytes_git","bytes_servidos"],d)) for d in div],"rotas":rotas,"sondas_motor_v2":sond}
json.dump(r,open(OUT,"w",encoding="utf-8"),ensure_ascii=False,indent=1)
print(json.dumps({k:v for k,v in r.items() if k!="divergentes"},ensure_ascii=False,indent=1)); print("divergentes:",len(div)); [print(" ",d) for d in div[:15]]

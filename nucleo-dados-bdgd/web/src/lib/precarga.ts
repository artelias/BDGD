/** Pré-carga dos dados do caminho crítico (missão master 06/12/2026, NUC-47).
 *
 * Um script curto no <head> pede, já na leitura do HTML, arquivos que a rota certamente usa e que estão no FIM de uma cadeia longa;
 * o código da página consome a MESMA resposta (tomarPrecarga/buscar), sem segunda requisição. Nada é calculado aqui e nenhum dado
 * muda: só a ordem no tempo.
 *
 * Medição de 06/12 (4G simulada): pré-carregar o índice do pacote e o conceito em todas as rotas PIOROU as telas cujo tempo é
 * dominado pelo JavaScript (Matriz, Previsões, Evolução, Panorama no celular), porque a banda passa a ser disputada com os scripts.
 * Ficaram só os dois casos que ganham: a aba Grupos comparáveis (conjuntos.json, 2,3 MB, antes pedido só depois da página montar)
 * e o índice das projeções territoriais (1,6 KB) no Explorar com agrupamento ou recorte territorial.
 *
 * Regras:
 *  - só arquivos que a rota sempre lê (ou que a URL determina sem ambiguidade); errar aqui custaria banda, nunca um número;
 *  - cada resposta é consumida uma única vez (a entrada sai do mapa ao ser tomada); falha de rede na pré-carga cai no fetch normal;
 *  - nunca o Motor V2 (o portão decide no build e o arquivo nem existe com ele fechado). */

type Pre = Record<string, Promise<Response>>;
declare global { interface Window { __bdgdPre?: Pre } }

/** resposta pré-carregada para a URL (caminho absoluto, sem host), ou null; retira do mapa (uso único) */
export function tomarPrecarga(url: string): Promise<Response> | null {
  if (typeof window === "undefined") return null;
  const mapa = window.__bdgdPre;
  const r = mapa?.[url];
  if (!r) return null;
  delete mapa[url];
  return r;
}

/** fetch que aproveita a pré-carga do <head>; se a pré-carga falhou na rede, refaz a requisição normalmente */
export function buscar(url: string, init?: RequestInit): Promise<Response> {
  const pre = tomarPrecarga(url);
  return pre ? pre.catch(() => fetch(url, init)) : fetch(url, init);
}

/** Script do <head>, montado no build. */
export function scriptPrecarga(): string {
  const corpo = `(function(){try{
var l=location,p=l.pathname,q=new URLSearchParams(l.search),P=window.__bdgdPre={};
function f(u){if(!P[u])P[u]=fetch(u,{cache:"force-cache"});return P[u];}
if(/^\\/explorar\\/?$/.test(p)&&(/^(sub|ctmt|conj|municipio)$/.test(q.get("por")||"")||/(^|&)u_(sub|ctmt|conj|mun|area)=/.test(l.search.slice(1))))f("/data/2025-12-31/territorial/projecoes/indice.json");
else if(/^\\/confiabilidade\\/?$/.test(p)&&q.get("aba")==="grupos"){f("/data/confiabilidade/clusters/conjuntos.json");f("/data/confiabilidade/clusters/evolucao.json");}
}catch(e){}})();`;
  return corpo.replace(/\n/g, "");
}

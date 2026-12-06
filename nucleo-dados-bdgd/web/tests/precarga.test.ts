import { afterEach, describe, expect, it, vi } from "vitest";
import { DATA_ROOT } from "../src/lib/data-context";
import { CONF_ROOT } from "../src/lib/confiabilidade/dados";
import { buscar, scriptPrecarga, tomarPrecarga } from "../src/lib/precarga";

/* NUC-47 (missão 06/12): o <head> só ANTECIPA requisições que o app faria com a MESMA URL; nenhum dado muda.
 * Só dois casos ficaram, porque a medição mostrou ganho neles e perda nos demais (banda disputada com o JavaScript no 4G). */
const rodar = (url: string) => {
  const pedidos: string[] = [];
  const u = new URL(url, "http://x");
  const fetch = vi.fn((x: string) => { pedidos.push(x); return Promise.resolve(new Response("{}")); });
  new Function("window", "location", "fetch", "URLSearchParams", scriptPrecarga())({}, { pathname: u.pathname, search: u.search }, fetch, URLSearchParams);
  return pedidos;
};

describe("pré-carga do caminho crítico", () => {
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });
  it("Explorar com agrupamento ou recorte territorial: só o índice das projeções, na mesma URL do app", () => {
    for (const url of ["/explorar/?ativo=trafo_dist&por=ctmt", "/explorar/?ativo=trafo_dist&u_sub=26:1", "/explorar/?u_area=UB"])
      expect(rodar(url), url).toEqual([`${DATA_ROOT}/territorial/projecoes/indice.json`]);
  });
  it("Grupos comparáveis: os dois produtos da aba, na mesma raiz do módulo", () => {
    expect(rodar("/confiabilidade/?aba=grupos&ano=2025")).toEqual([`${CONF_ROOT}/clusters/conjuntos.json`, `${CONF_ROOT}/clusters/evolucao.json`]);
  });
  it("nenhuma outra rota antecipa nada (Panorama, Matriz, Previsões, Evolução, Explorar sem recorte, outras abas)", () => {
    for (const url of ["/", "/matriz/", "/previsoes/", "/evolucao/", "/explorar/?ativo=trafo_dist", "/explorar/?por=tipo", "/confiabilidade/", "/confiabilidade/?aba=comparar", "/investimentos/"])
      expect(rodar(url), url).toEqual([]);
  });
  it("a resposta pré-carregada é consumida uma única vez; depois volta ao fetch normal", async () => {
    const pre = Promise.resolve(new Response('{"a":1}'));
    (globalThis as { window?: unknown }).window = { __bdgdPre: { "/data/x.json": pre } };
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"a":2}'));
    expect(tomarPrecarga("/data/x.json")).toBe(pre);
    expect(tomarPrecarga("/data/x.json")).toBeNull();
    await (await buscar("/data/x.json")).json();
    expect(f).toHaveBeenCalledTimes(1);
    f.mockRestore();
  });
  it("falha de rede na pré-carga refaz a requisição", async () => {
    (globalThis as { window?: unknown }).window = { __bdgdPre: { "/data/y.json": Promise.reject(new TypeError("rede")) } };
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"ok":true}'));
    expect(await (await buscar("/data/y.json")).json()).toEqual({ ok: true });
    f.mockRestore();
  });
});

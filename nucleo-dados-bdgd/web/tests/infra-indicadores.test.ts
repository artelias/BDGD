import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { filtrarObjetos, rankear, type IndicadoresDoc } from "../src/components/explorar/IndicadoresInfra";
import { menuUnificado, FAMILIA_INFRA } from "../src/lib/menu-infra";
import { fmtMedida } from "../src/lib/format";
import type { MenuItem } from "../src/lib/types";

/* Explorar > Infraestrutura (NUC-66) — produto infraestrutura/indicadores/<tipo>.json (etl/bdgd2025/98_indicadores_infra.py).
 * Conferido contra os outros produtos publicados, nunca contra números fixos:
 *  - objetos = linhas reais do inventário nacional (mesmas chaves DIST + código, sem os baldes sem vínculo);
 *  - indicadores aditivos: valor de cada objeto = coluna do inventário (nulo -> 0 se a DIST tem o ativo; N/D se não tem);
 *  - razões: recalculadas aqui a partir dos componentes publicados; N/D exatamente quando o denominador é zero ou N/D;
 *  - área (NUC-48) e municípios (NUC-49): iguais aos produtos por objeto, com o motivo publicado no N/D;
 *  - ranking: ordem exata, N/D fora, empate pelo nome; recorte por escopo, recorte universal e busca. */
const BASE = resolve(__dirname, "../public/data/2025-12-31");
const ler = <T,>(p: string): T => JSON.parse(readFileSync(resolve(BASE, p), "utf8")) as T;
const tem = existsSync(resolve(BASE, "infraestrutura/indicadores/ctmt.json"));
type Nac = { cols: string[]; rows: Array<Array<string | number | null>> };
type Attr = { campos: string[]; rows: Array<Array<string | number | boolean | null>> };
const ESPECIAIS = new Set(["SEM_VINCULO", "SEM_CODIGO", "NA"]);
const perto = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

describe.skipIf(!tem)("Indicadores de infraestrutura — contrato e reconciliação", { timeout: 120_000 }, () => {
  for (const tipo of ["sub", "ctmt", "ctat", "conj"] as const) {
    const doc = ler<IndicadoresDoc>(`infraestrutura/indicadores/${tipo}.json`);
    const nac = ler<Nac>(`inventario/nacional/${tipo}.json`);
    const ci = (c: string) => nac.cols.indexOf(c);
    const reais = nac.rows.filter((r) => !ESPECIAIS.has(String(r[ci("chave")])));

    it(`${tipo.toUpperCase()}: um objeto por linha real do inventário nacional, mesmas chaves e nomes`, () => {
      expect(doc.objetos.chave.length).toBe(reais.length);
      expect(doc.objetos.dist).toEqual(reais.map((r) => r[0]));
      expect(doc.objetos.chave).toEqual(reais.map((r) => String(r[ci("chave")])));
      expect(doc.objetos.nome).toEqual(reais.map((r) => r[ci("nome")] ?? ""));
      expect(doc.excluidos.baldes_sem_vinculo).toBe(nac.rows.length - reais.length);
      for (const ind of doc.indicadores) {
        const v = doc.valores[ind.id];
        expect(v.length, ind.id).toBe(reais.length);
        expect(ind.cobertura.com_valor, ind.id).toBe(v.filter((x) => x !== null).length);
        // todo N/D tem motivo publicado; nenhum valor tem motivo
        expect(v.map((x, i) => (x === null) !== !!doc.nd[ind.id]?.[String(i)]).filter(Boolean).length, `${ind.id}: N/D sem motivo ou motivo com valor`).toBe(0);
        for (const c of Object.values(doc.nd[ind.id] ?? {})) expect(doc.motivos[c], c).toBeTruthy();
        expect(["formula", "fonte", "unidade", "rotulo"].every((k) => (ind as unknown as Record<string, string>)[k]?.length > 0)).toBe(true);
      }
    });

    it(`${tipo.toUpperCase()}: indicadores aditivos = colunas do inventário, regra de nulos por DIST, somas por DIST`, () => {
      for (const ind of doc.indicadores.filter((x) => x.aditivo && ci(x.id) >= 0)) {
        const i = ci(ind.id);
        const temNaDist = new Set(reais.filter((r) => r[i] !== null).map((r) => r[0] as number));
        const porDist = new Map<number, [number, number]>();
        reais.forEach((r, k) => {
          const esperado = r[i] === null ? (temNaDist.has(r[0] as number) ? 0 : null) : Number(r[i]);
          const got = doc.valores[ind.id][k];
          if (esperado === null) expect(got, `${ind.id} ${r[0]}:${r[1]}`).toBeNull();
          else expect(perto(got as number, esperado), `${ind.id} ${r[0]}:${r[1]}`).toBe(true);
          const acc = porDist.get(r[0] as number) ?? [0, 0];
          porDist.set(r[0] as number, [acc[0] + (got ?? 0), acc[1] + (r[i] === null ? 0 : Number(r[i]))]);
        });
        for (const [d, [a, b]] of porDist) expect(Math.abs(a - b) <= 1e-6 * Math.max(1, b), `${ind.id} DIST ${d}`).toBe(true);
      }
    });

    it(`${tipo.toUpperCase()}: razões recalculadas a partir dos componentes; N/D só sem denominador`, () => {
      const RAZOES: Record<string, [string, string]> = {
        consumidores_por_alimentador: ["consumidores", "alimentadores"], km_mt_por_consumidor: ["rede_mt_km", "consumidores"],
        consumidores_por_km_mt: ["consumidores", "rede_mt_km"], consumidores_por_km2: ["consumidores", "area_km2"],
        consumidores_por_trafo: ["consumidores", "trafo_dist"], km_mt_por_km2: ["rede_mt_km", "area_km2"],
      };
      for (const ind of doc.indicadores.filter((x) => x.id in RAZOES)) {
        expect(ind.aditivo).toBe(false);
        expect(ind.componentes).toEqual(RAZOES[ind.id]);
        const [n, d] = RAZOES[ind.id];
        doc.valores[ind.id].forEach((x, k) => {
          const a = doc.valores[n][k], b = doc.valores[d][k];
          if (a === null || b === null || b === 0) {
            expect(x).toBeNull();
            expect(doc.nd[ind.id][String(k)]).toBe(a === null ? "NUMERADOR_ND" : b === null ? "DENOMINADOR_ND" : "DENOMINADOR_ZERO");
          } else expect(Math.abs((x as number) - a / b) <= 1e-10 * Math.max(1, Math.abs(a / b)), `${ind.id}[${k}]`).toBe(true);
        });
      }
    });

    it(`${tipo.toUpperCase()}: área (NUC-48) e municípios (NUC-49) iguais aos produtos por objeto`, () => {
      const chave = (d: unknown, c: unknown) => `${d}:${c}`;
      const idx = new Map(doc.objetos.chave.map((c, i) => [chave(doc.objetos.dist[i], c), i]));
      const confere = (ind: string, prod: Attr, campo: string, f: (x: number) => number = (x) => x, motivoPub?: string) => {
        const ic = prod.campos.indexOf(campo), im = motivoPub ? prod.campos.indexOf(motivoPub) : -1;
        const por = new Map(prod.rows.map((r) => [chave(r[0], r[1]), r]));
        doc.objetos.chave.forEach((c, i) => {
          const r = por.get(chave(doc.objetos.dist[i], c));
          const esperado = r && r[ic] !== null ? f(r[ic] as number) : null;
          const got = doc.valores[ind][i];
          if (esperado === null) {
            expect(got, `${ind} ${c}`).toBeNull();
            if (r && im >= 0 && r[im]) expect(doc.nd[ind][String(i)]).toBe(r[im]);
          } else expect(Math.abs((got as number) - esperado) <= 1e-9, `${ind} ${c}`).toBe(true);
        });
        expect(idx.size).toBe(doc.objetos.chave.length);
      };
      if (tipo === "sub") {
        confere("area_m2", ler<Attr>("inventario/atributos/sub.json"), "area_m2", undefined, "motivo");
        confere("municipios_atendidos", ler<Attr>("inventario/atributos/sub_municipio_atendido.json"), "n_municipios");
        const a = ler<Attr>("inventario/atributos/sub.json");
        const comAlerta = a.rows.filter((r) => r[4] && idx.has(chave(r[0], r[1])));
        expect(Object.keys(doc.alertas?.area_m2 ?? {}).length).toBe(comAlerta.length);
      }
      if (tipo === "conj") confere("area_km2", ler<Attr>("inventario/atributos/conj.json"), "area_km2", undefined, "motivo");
      if (tipo === "ctmt" || tipo === "ctat") {
        const m = ler<Attr>(`inventario/atributos/${tipo}_municipio.json`);
        confere("municipios", m, "n_municipios");
        // auditoria 03/12: "sem município" separado de "outros municípios"; com o predominante, as três parcelas somam 100%
        const ik = m.campos.indexOf("km"), is = m.campos.indexOf("km_sem_municipio"), ifr = m.campos.indexOf("fracao_km");
        const por = new Map(m.rows.map((r) => [chave(r[0], r[1]), r]));
        let fora = 0;
        doc.objetos.chave.forEach((c, i) => {
          const r = por.get(chave(doc.objetos.dist[i], c));
          const o = doc.valores.pct_outros_municipios[i], sem = doc.valores.pct_sem_municipio[i];
          if (!r || !r[ik]) { if (o !== null || sem !== null) fora++; return; }
          if (Math.abs((sem as number) - (r[is] as number) / (r[ik] as number)) > 1e-9) fora++;
          if (Math.abs((o as number) + (sem as number) + (r[ifr] as number) - 1) > 2e-5) fora++;
        });
        expect(fora, "parcelas de município").toBe(0);
        expect(doc.indicadores.some((x) => x.id === "pct_fora_predominante")).toBe(false);
      }
    });

    it(`${tipo.toUpperCase()}: ranking exato — N/D fora, maiores decrescente, menores crescente, empate pelo nome`, () => {
      const todos = filtrarObjetos(doc, { dists: new Set(doc.objetos.dist) });
      expect(todos.length).toBe(doc.objetos.chave.length);
      for (const ind of doc.indicadores) {
        const v = doc.valores[ind.id];
        const mai = rankear(doc, ind.id, todos, "maiores"), men = rankear(doc, ind.id, todos, "menores");
        expect(mai.ranking.length + mai.semValor.length).toBe(todos.length);
        expect(mai.ranking.every((i) => v[i] !== null)).toBe(true);
        expect(mai.semValor.every((i) => v[i] === null)).toBe(true);
        let fora = 0;
        for (let k = 1; k < mai.ranking.length; k++) {
          const a = mai.ranking[k - 1], b = mai.ranking[k];
          if (!((v[a] as number) > (v[b] as number) || ((v[a] as number) === (v[b] as number) && doc.objetos.nome[a].localeCompare(doc.objetos.nome[b], "pt-BR") <= 0))) fora++;
        }
        expect(fora, `${ind.id}: pares fora de ordem`).toBe(0);
        const max = Math.max(...mai.ranking.map((i) => v[i] as number)), min = Math.min(...men.ranking.map((i) => v[i] as number));
        if (mai.ranking.length) { expect(v[mai.ranking[0]]).toBe(max); expect(v[men.ranking[0]]).toBe(min); }
      }
    });
  }

  it("universo explícito: conjuntos da BDGD 2025 + códigos só do histórico ANEEL = cadastro de áreas (3.631)", () => {
    const doc = ler<IndicadoresDoc & { universo: { objetos: number; distribuidoras_com_cadastro: number; historico_sem_2025: { codigos: number; ultimo_ano: Record<string, number> } } }>("infraestrutura/indicadores/conj.json");
    const a = ler<Attr>("inventario/atributos/conj.json");
    expect(doc.universo.objetos + doc.universo.historico_sem_2025.codigos).toBe(a.rows.length);
    expect(Object.values(doc.universo.historico_sem_2025.ultimo_ano).reduce((x, y) => x + y, 0)).toBe(doc.universo.historico_sem_2025.codigos);
    expect(Object.keys(doc.universo.historico_sem_2025.ultimo_ano).every((y) => Number(y) < 2025)).toBe(true);
    const sub = ler<IndicadoresDoc & { universo: { distribuidoras_com_cadastro: number } }>("infraestrutura/indicadores/sub.json");
    expect(sub.universo.distribuidoras_com_cadastro).toBe(new Set(sub.objetos.dist).size);
  });

  it("alerta de cadastro em consumidores/km MT: exatamente as razões positivas com rede MT < 100 m; valores mantidos", () => {
    const doc = ler<IndicadoresDoc>("infraestrutura/indicadores/ctmt.json");
    const al = doc.alertas!.consumidores_por_km_mt, v = doc.valores.consumidores_por_km_mt, km = doc.valores.rede_mt_km;
    const esperado = v.map((x, i) => (x && km[i] !== null && (km[i] as number) < 0.1 ? String(i) : null)).filter((x): x is string => x !== null);
    expect(Object.keys(al).sort()).toEqual(esperado.sort());
    expect(esperado.every((i) => v[Number(i)] !== null)).toBe(true);
  });

  it("recortes: escopo por DIST, recorte universal (chaves e SUB do alimentador), categoria e busca", () => {
    const doc = ler<IndicadoresDoc>("infraestrutura/indicadores/ctmt.json");
    const d0 = doc.objetos.dist[0];
    const daDist = filtrarObjetos(doc, { dists: new Set([d0]) });
    expect(daDist.every((i) => doc.objetos.dist[i] === d0)).toBe(true);
    expect(daDist.length).toBe(doc.objetos.dist.filter((d) => d === d0).length);
    const i0 = daDist[0];
    const so = filtrarObjetos(doc, { dists: new Set(doc.objetos.dist), chaves: new Map([[d0, new Set([doc.objetos.chave[i0]])]]) });
    expect(so).toEqual([i0]);
    const sub = doc.objetos.sub![daDist.find((i) => doc.objetos.sub![i] && doc.objetos.sub![i] !== "SEM_CODIGO")!]!;
    const daSub = filtrarObjetos(doc, { dists: new Set([d0]), subs: new Map([[d0, new Set([sub])]]) });
    expect(daSub.length).toBeGreaterThan(0);
    expect(daSub.every((i) => doc.objetos.sub![i] === sub)).toBe(true);
    const busca = filtrarObjetos(doc, { dists: new Set(doc.objetos.dist), busca: doc.objetos.chave[i0] });
    expect(busca).toContain(i0);
    const cat = doc.objetos.cat![i0]!;
    expect(filtrarObjetos(doc, { dists: new Set([d0]), categoria: cat }).every((i) => doc.objetos.cat![i] === cat)).toBe(true);
  });
});

describe("Formatação por unidade do objeto (NUC-65/66)", () => {
  it("área não é contagem; razões pequenas não viram zero; percentual a partir da fração", () => {
    expect(fmtMedida(3787.4, "m²")).toBe("3.787,4");
    expect(fmtMedida(0.136, "km²")).toBe("0,136");
    expect(fmtMedida(null, "m²")).toBe("N/D");
    expect(fmtMedida(0, "UC")).toBe("0");
    expect(fmtMedida(12.5, "itens")).toBe("valor inválido");
    expect(fmtMedida(0.003784, "%")).toBe("0,38%");
    expect(fmtMedida(0.0123456, "km/UC")).toBe("0,0123");
    expect(fmtMedida(152.456, "UC/km")).toBe("152,46");
    expect(fmtMedida(1052213.4, "m²")).toBe("1.052.213,4");
  });
});

describe("Família Infraestrutura no menu do Explorar", () => {
  const it0 = (id: string, nome: string): MenuItem => ({ id, nome, conceito: id }) as MenuItem;
  it("renomeia o grupo e deixa Subestações, Alimentadores e Conjuntos; CTAT sai do menu e segue acessível no painel", () => {
    const menu = menuUnificado([
      { grupo: "Redes", itens: [it0("redes", "Redes")] },
      { grupo: "Subestações e circuitos", itens: [it0("subestacoes", "Subestações"), it0("alimentadores", "Alimentadores"), it0("circuitos_at", "Circuitos de alta tensão"), it0("conjuntos", "Conjuntos")] },
    ]);
    expect(menu[0].grupo).toBe("Redes");
    expect(menu[1].grupo).toBe(FAMILIA_INFRA);
    expect(menu[1].itens.map((i) => i.id)).toEqual(["subestacoes", "alimentadores", "conjuntos"]);
    expect(menu[1].itens.map((i) => i.nome)).toEqual(["Subestações", "Alimentadores", "Conjuntos"]);
  });
});

/* NUC-66 (missão 06/12): DEC/FEC por conjunto no ranking de Infraestrutura, do produto validado da Confiabilidade.
 * Conferido contra confiabilidade/clusters/conjuntos.json, não contra o gerador: junção exata por (DIST, código), só apuração de
 * 12 meses (des = true), razão = valor ÷ limite publicado, N/D com motivo nos demais. */
const CONT = resolve(__dirname, "../public/data/confiabilidade/clusters/conjuntos.json");
describe.skipIf(!tem || !existsSync(CONT))("Conjuntos — DEC/FEC 2025 da apuração ANEEL", () => {
  const doc = ler<IndicadoresDoc>("infraestrutura/indicadores/conj.json");
  const c = JSON.parse(readFileSync(CONT, "utf8")) as { campos: string[]; linhas: unknown[][] };
  const ix = (k: string) => c.campos.indexOf(k);
  const ref = new Map(c.linhas.filter((l) => l[ix("ano")] === 2025).map((l) => [`${l[ix("dist")]}:${l[ix("c")]}`, l]));
  it("cada conjunto da BDGD tem exatamente o valor publicado (ou N/D com o motivo da elegibilidade)", () => {
    for (const [id, campo, lim] of [["dec", "dec", null], ["fec", "fec", null], ["dec_limite", "dec", "ld"], ["fec_limite", "fec", "lf"]] as const) {
      const v = doc.valores[id];
      expect(v, id).toBeDefined();
      v.forEach((x, i) => {
        const l = ref.get(`${doc.objetos.dist[i]}:${doc.objetos.chave[i]}`);
        if (!l) { expect(x).toBeNull(); expect(doc.nd[id][String(i)]).toBe("SEM_APURACAO_2025"); return; }
        if (l[ix("des")] !== true) { expect(x).toBeNull(); expect(doc.nd[id][String(i)]).toBe("APURACAO_PARCIAL"); return; }
        const num = l[ix(campo)] as number;
        if (lim === null) { expect(x).toBe(num); return; }
        const den = l[ix(lim)] as number;
        if (!den) { expect(x).toBeNull(); return; }
        expect(perto(x as number, num / den), `${id} ${i}`).toBe(true);
      });
    }
  });
  it("cobertura declarada = contagem independente; continuidade não é aditiva", () => {
    const chaves = doc.objetos.chave.map((k, i) => `${doc.objetos.dist[i]}:${k}`);
    expect(doc.continuidade?.conjuntos_bdgd).toBe(chaves.length);
    expect(doc.continuidade?.com_apuracao).toBe(chaves.filter((k) => ref.has(k)).length);
    expect(doc.continuidade?.elegiveis).toBe(chaves.filter((k) => ref.get(k)?.[ix("des")] === true).length);
    for (const id of ["dec", "fec", "dec_limite", "fec_limite"]) expect(doc.indicadores.find((x) => x.id === id)?.aditivo).toBe(false);
    expect(doc.indisponiveis.find((x) => x.id === "dec_fec")).toBeUndefined();
  });
  it("formato: DEC/FEC e razão com 2 casas, nunca arredondados a inteiro", () => {
    expect(fmtMedida(12.345, "h")).toBe("12,35");
    expect(fmtMedida(3.1, "interrupções")).toBe("3,1");
    expect(fmtMedida(0.875, "razão")).toBe("0,88");
  });
});

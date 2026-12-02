// NUC-32 — variáveis do modelo do Motor V2: só as registradas no produto servido.
import { describe, expect, it } from "vitest";
import { variaveisModeloV2, type ModeloV2 } from "@/lib/motor-v2";

const base: ModeloV2 = { id: null, algoritmo: null, escopo: "comparaveis", tipo: "ml", base_da_projecao: null, mecanismo: null, justificativa: null, nota: null,
  melhor_baseline: null, melhor_ml: null, homologado: false, motivo_nao_homologado: "x", coeficientes: null };

describe("variáveis do modelo do Motor V2", () => {
  it("ML paramétrico: lista da nota com coeficientes dos termos", () => {
    const v = variaveisModeloV2({ ...base, nota: "ML elastic_net/comparaveis features=['log_estoque', 'crescimento_anterior'] params={'alpha': 0.01}",
      coeficientes: { status: "recuperado_e_verificado", forma: "d = b0 + soma(b_i * x_i)", termos: [{ variavel: "log_estoque", coeficiente: -0.0157, valor_na_ancora: null }],
        padronizados: [{ variavel: "log_estoque", coeficiente: -0.0104 }] } })!;
    expect(v.map((x) => x.variavel)).toEqual(["log_estoque", "crescimento_anterior"]);
    expect(v[0]).toMatchObject({ coeficiente: -0.0157, padronizado: -0.0104 });
    expect(v[1]).toMatchObject({ coeficiente: null });
    expect(v[1].rotulo).toMatch(/t−2 para t−1/);
  });
  it("ML não paramétrico: variáveis sem coeficientes", () => {
    const v = variaveisModeloV2({ ...base, nota: "ML random_forest/comparaveis features=['log_estoque', 'log_consumidores', 'log_rede_mt_km'] params={}",
      coeficientes: { status: "N/D", motivo: "modelo nao parametrico: sem coeficientes; ver mecanismo" } })!;
    expect(v).toHaveLength(3);
    expect(v.every((x) => x.coeficiente === null)).toBe(true);
  });
  it("baseline não tem variável explicativa; registro ausente não é inventado", () => {
    expect(variaveisModeloV2({ ...base, tipo: "baseline", nota: "persistencia" })).toEqual([]);
    expect(variaveisModeloV2({ ...base, nota: "sem lista" })).toBeNull();
    expect(variaveisModeloV2(null)).toBeNull();
  });
  it("variável fora do contrato fica identificada como tal", () => {
    expect(variaveisModeloV2({ ...base, nota: "features=['x_nova']" })![0].rotulo).toMatch(/sem descrição no contrato/);
  });
});

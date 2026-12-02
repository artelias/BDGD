# NUC-31 — Proposta: inferência formal para o critério ajustado das hipóteses (NÃO publicada)

**Situação:** proposta metodológica para revisão estatística humana. Nada nos vereditos, em `fatores.json` ou na interface foi alterado.

## Problema

O veredito COMPATIVEL usa uma regra composta: as correlações parcial (ao contexto) **e** dentro da distribuidora-ano precisam ter IC 95% sem zero no sinal esperado.

A interface mostra só o valor-p do Spearman bruto. Esse p não testa a regra composta e supõe observações independentes, o que a amostra não tem: conjuntos da mesma empresa, com repetição entre anos.

## Método proposto

**Teste de interseção-união** (IUT; Berger, 1982):
- H0: ao menos uma das duas associações (parcial, dentro) é ≤ 0 no sinal esperado.
- H1: as duas são > 0 no sinal esperado.

**Componentes:** valor-p bootstrap unilateral por reamostragem de **distribuidoras inteiras**, o mesmo desenho dos IC publicados, que respeita a dependência:
- p = (1 + #{θ*_b ≤ 0}) / (B + 1) para sinal esperado positivo, e o simétrico para o negativo;
- H4, sem sinal esperado: usa o sinal observado da parcial, coerente com a regra oficial de "mesmo sinal".

**Decisão:**
- p_IUT = max(p_parcial, p_dentro); rejeita H0 se p_IUT ≤ α unilateral = 0,025, coerente com IC 95% bilateral;
- não precisa de ajuste de multiplicidade dentro da hipótese;
- Holm entre as 8 hipóteses fica como leitura familiar adicional.

**Reprodução** (ambiente `.venv-motor`, a partir de `nucleo-dados-bdgd`):

```
python -m confiabilidade.inferencia_ajustada --reamostras 999
```

Semente `20261112` (a do estudo). Saída: `NUC-31-inferencia-ajustada.json`.

## Resultado (999 reamostras, 02/12/2026)

| Hipótese | Veredito oficial | p_IUT | p_IUT (Holm) | Decisão formal coerente? |
|---|---|---:|---:|---|
| H1 | INCONCLUSIVA | 0,037 | 0,185 | sim (não rejeita) |
| H2 | COMPATIVEL | 0,002 | 0,012 | sim (rejeita) |
| H3 | INCONCLUSIVA | 0,593 | 1,000 | sim |
| H4 | INCONCLUSIVA | 0,062 | 0,248 | sim |
| H5 | INCONCLUSIVA | 0,462 | 1,000 | sim |
| H5b | INCONCLUSIVA | 0,420 | 1,000 | sim |
| H6a | COMPATIVEL | 0,001 | 0,008 | sim (rejeita) |
| H6b | COMPATIVEL | 0,001 | 0,008 | sim (rejeita) |

O piso de p com B = 999 é 0,001. H7 (variações defasadas) fica fora do IUT.

## Leitura

- A regra composta existente equivale, em decisão, ao IUT nas 8 hipóteses. O teste formal não muda nenhum veredito.
- As três hipóteses compatíveis continuam significativas com Holm.
- "Não rejeitar H0" (INCONCLUSIVA) não prova ausência de associação.
- Rejeitar H0 composta indica associação condicional consistente, **não causalidade**.

## Para adotar (decisão humana)

1. Revisão estatística independente do desenho (IUT com bootstrap por distribuidora, α unilateral, uso do sinal observado em H4).
2. Se aceito: publicar `p_iut` como campo novo em `fatores.json`, com versão de contrato, e mostrá-lo no detalhe de cada hipótese, identificado como "valor-p do critério composto (bootstrap por distribuidora)".

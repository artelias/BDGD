# Bloqueios e pendências (06/12/2026)

## Bloqueio de ambiente desta execução

Esta missão rodou na nuvem. A conversa não estava ligada ao Windows, então não houve acesso a PowerShell, ao Codex CLI, ao Graphify
nem às bases em `D:\NUCLEO_BDGD_2025`. Tudo que exige Parquet, GDB ou malha IBGE ficou registrado abaixo, com o que falta e onde
retomar. Nada foi estimado para contornar a falta das bases.

| Frente | O que falta | Depende de | Onde retomar |
|---|---|---|---|
| NUC-66 — potência de transformação por SUB | Σ POT_NOM dos EQTRAT/EQTRMT com TUC 570 por SUB, validada contra o cubo nacional | Parquet local (EQTRAT, EQTRMT, UNTRAT/UNTRMT) | `etl/bdgd2025/98_indicadores_infra.py` (entrada nova em `defs["sub"]`, hoje em `indisponiveis`) |
| NUC-46 — combinações fora do plano de projeções | Brasil + agrupamento por infraestrutura + característica técnica extra ainda baixam os cubos por DIST | plano de cardinalidade com as consultas reais e espaço em disco/Vercel | `etl/bdgd2025/97_projecoes_territoriais.py`; ver `03_DESEMPENHO.md` |
| Histórico 2022–2025 (Light, Cemig, Enel SP) | verificar se as pendências conhecidas continuam; reprocessar publicações mais recentes por competência | GDBs/Parquets locais | `docs/NUC-25-26-27/universo-nacional-2022-2025.csv`, `historico/serie.json` |
| NUC-48/49/50 — revisão independente | rodada do Codex sobre áreas, município espacial e bitola | Codex CLI | relatório `docs/EXECUCAO_LOCAL/RELATORIO_NUC48_50_202612.md` |
| Revisão independente desta missão | Codex frente C sobre os commits desta branch | Codex CLI | `git log 888b1da..HEAD` |

## Decisões humanas (não presumidas)

| Item | Decisão |
|---|---|
| NUC-7 | Parecer regulatório D1–D5 do especialista em DEC/FEC |
| NUC-32 / NUC-35 | Aceites H1–H6 do Motor V2, termos 04 e 08, parecer 10. O portão continua fechado na produção |
| NUC-28 / 29 / 30 | Encerrar como duplicatas de 25 / 26 / 27 (relações já registradas) |
| NUC-36 | Encerrar como substituída pela candidata v5 / NUC-67 |
| Vercel | Lista definitiva de deployments a excluir (proposta de preservação em `01_VERCEL.md`) |
| Produção | Merge e deploy de produção: não autorizados nesta missão |

## Fora de escopo por instrução

- Patrimonial e Investimentos continuam ocultos e intactos.
- DEC/FEC não foi reaberto: os indicadores por conjunto só leem o produto validado.
- NUC-72 continua em Backlog e não foi iniciada.
- v3 e v4 não foram tocadas.

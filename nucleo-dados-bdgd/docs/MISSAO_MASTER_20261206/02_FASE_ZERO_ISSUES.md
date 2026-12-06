# Fase zero — Linear × projeto real (06/12/2026)

Base auditada: candidata v5, PR #53, branch `feat/nuc43-decfec-validacao-e-foco-20261203`, SHA `888b1da` (CI 5/5 verde no head,
inclusive "Lint, tipos, testes, build e E2E", que roda a suíte Playwright inteira nos builds de produção e de homologação).
Método: para cada issue, o commit que a implementa precisa estar no histórico da v5 (`git merge-base --is-ancestor`), com teste
automatizado e evidência de reconciliação nos relatórios `docs/EXECUCAO_LOCAL/` e `docs/NUC-25-26-27/`. Código sozinho não fecha issue.

Classes: 1 implementada e validada · 2 implementada, falta homologação humana · 3 parcial · 4 não implementada · 5 duplicada ou
substituída · 6 depende de decisão humana · 7 depende de fonte indisponível.

| Issue | Status no Linear | Classe | Evidência na v5 | Pendência real | Ação proposta |
|---|---|---|---|---|---|
| NUC-25 Matriz, filtros universais | In Review | 1 | `cd888e6`; cubo territorial 11 conceitos × 99 DIST; 288 recortes × SQL no Parquet, 0 divergência; E2E `filtros-universais-matriz` | — | Done |
| NUC-26 Explorar, filtros universais | In Review | 1 | `44e3b4e`; Codex R1/R2; E2E `filtros-universais-explorar` | — | Done |
| NUC-27 Valores Brasil | In Review | 1 | `0b30d16`; subtotal nacional × Parquet 14 ativos × 99 DIST, 0 divergência; E2E `valores-brasil` | — | Done |
| NUC-28 / 29 / 30 | Todo | 5 | duplicatas funcionais de 25 / 26 / 27 (mapeamento critério a critério já registrado) | — | encerrar como duplicata (decisão humana) |
| NUC-31 Fatores associados | In Review | 2 + 6 | `0c0166a`; Codex R2 reproduziu os 9 vereditos | proposta IUT depende de parecer científico | manter In Review |
| NUC-32 Previsões com Motor V2 | In Review | 2 + 6 | `ebca3f2`, `5b26ea1`; portão de publicação preservado; E2E produção/homologação/publicação simulada | aceites H1–H6, termos 04/08, parecer 10 | manter In Review |
| NUC-33 Analisar por SUB/CTMT/CONJ | Todo | 2 | `883059d` + NUC-38 (`a1e1ee8`) em Brasil, Grupo e DIST; E2E `nuc38-brasil` | homologação visual | In Review |
| NUC-34 Cartões Todos/Por equipamento | Todo | 2 | `0dd8e5c`; inventário nacional (`inventario/nacional/*`); E2E `infraestrutura-cartoes`, `inventario-recorte` | homologação visual | In Review |
| NUC-35 Motor V2 simplificado | Todo | 2 + 6 | `0889152`: "Como este valor foi estimado?", variáveis do produto servido; E2E `motor-v2` | aceite do Motor V2 | In Review |
| NUC-36 Homologação integrada (PR #36) | Todo | 5 | substituída pela candidata v5 (PR #53), que contém #36 | — | encerrar como substituída por NUC-67/v5 (decisão humana) |
| NUC-37 "Do Brasil" na base observada | Todo | 2 | `0dd8e5c`, `254146b`; E2E com razão conferida | homologação | In Review |
| NUC-38 Brasil/Grupo/DIST sem limite de 12 | In Progress | 2 | `a1e1ee8`, `254146b`; medidores 105.036.802 reconciliados (PAC); E2E 21 casos | combinações fora do plano de projeções ainda baixam cubos por DIST (fica na NUC-46/47) | In Review |
| NUC-46 Materialização offline | Todo | 3 | `a551ecf`: 77 projeções nacionais (`97_projecoes_territoriais.py`), idênticas ao reduzido por DIST | ver `03_DESEMPENHO.md` (combinações fora do plano, Top 10 já ordenado, payload de exportação) | In Progress |
| NUC-47 Frontend sob demanda | Todo | 3 | `6436107`: um arquivo por conceito, cache por versão, lista de municípios materializada | metas 1,5 s / 2,5 s ainda não atingidas em todas as telas no celular | In Progress |
| NUC-48 Áreas | Todo | 2 | `inventario/atributos/{sub,conj}.json`; 7.757/7.792 SUB, 3.147 CONJ; testes `nuc48-50-produtos` | potência dos transformadores de força por SUB (NUC-66) depende do Parquet | In Review |
| NUC-49 Município espacial | Todo | 2 | `5e31834`: malha IBGE 2025, km por DIST = Redes MT/AT em 99/99 | — | In Review |
| NUC-50 Bitola | Todo | 2 | `7da76b6`: 251 combinações DIST × nível = Σ COMP e cubo principal | — | In Review |
| NUC-65 Área "valor inválido" | In Review | 1 | `35f9177`..`13dd143`; E2E `nuc65-area-inventario` | — | Done |
| NUC-66 Família Infraestrutura e rankings | Backlog | 2 + 7 | `77c6e13`, `df1502a`; nesta missão: DEC, FEC, DEC ÷ limite e FEC ÷ limite 2025 por conjunto | potência de transformação por SUB (TUC 570) exige o Parquet local | In Review |
| NUC-67 Release comercial | In Progress | 3 | v5 = candidata; Patrimonial e Investimentos ocultos | consolidação desta missão | In Progress |
| NUC-7 Parecer DEC/FEC | Todo | 6 | pacote do parecer em `f2fbcc4` | decisão D1–D5 do especialista | manter aberta |
| NUC-72 Gráfico 3D | Backlog | — | — | não iniciar | manter Backlog |

Observações:
- NUC-39 a 45 já estão em Done e a frente DEC/FEC não foi reaberta.
- O universo nacional usado nas telas é 102 distribuidoras (99 com BDGD 2025, 3 lacunas reais em 2025), com subtotal rotulado
  (NUC-27). Nenhum ano tem total Brasil completo comprovado.

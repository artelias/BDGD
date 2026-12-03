# Inteligência Econômica e Investimentos — NUC-69/70/71

## Arquitetura de produto
Rota independente /investimentos/, com cinco seções: visão econômica, investimentos PDD, patrimônio físico e BRR, custos e expansão, fontes e metodologia.

## Fontes e contratos
| Produto | Arquivo | Fonte | Interpretação |
|---|---|---|---|
| PDD | investimentos/pdd/index.json, agentes/*.json, brasil.json | https://dadosabertos.aneel.gov.br/dataset/pdd | Agente/CNPJ/UF/ano/tipo/classe; sem TUC, obra ou COD_ID individual |
| Inventário econômico | inteligencia-patrimonial/carteira-economica.json | BDGD 2025 + correspondências auditadas | 21 categorias em 3 empresas e cobertura monetária parcial |
| BRR divulgada | inteligencia-patrimonial/brr-divulgada.json | RI Energisa, revisões tarifárias | Capital regulatório por data de revisão, não preço individual BDGD |
| Preços | precos-distribuicao.csv e precos-seop-pa-2024.csv | Compras/atas/propostas e SEOP/PA | 40 referências documentais com limites de escopo e data |
| RIT, BMP, DCR, CVM | URLs na metodologia | ANEEL / CVM | Fontes potenciais; ainda não foram imputados valores sem extração real |

## ETL PDD, com Python stdlib
Comandos:
- python scripts/pdd_aneel.py --self-test
- python scripts/pdd_aneel.py --ingest
- python scripts/pdd_aneel.py --check
- python scripts/pdd_aneel.py --ingest --input arquivo.csv

O parser valida o contrato, valores em Decimal, centavos inteiros, zero verdadeiro, ausência N/D, SHA256, duplicidades e precisão segura. Dados ausentes ou ambíguos não são interpolados.
O cubo gera projeções offline de ano × tipo × classe. A interface consulta os arquivos agregados por agente e nunca soma registros monetários no navegador. Gráficos usam percentuais de largura pré-calculados no ETL.

A identificação CNPJ-DIST exige de/para auditado. A moeda dos campos monetários do PDD não está definida de forma inequívoca no dicionário examinado; o painel apresenta números originais sem símbolo R$ até comprovação formal. BRR da fonte RI é apresentada em R$ milhões.

## Atualização segura
Workflow .github/workflows/pdd-investimentos.yml aciona somente na branch isolada ou manualmente. Baixa fonte oficial, valida e faz commit de dados apenas na branch de desenvolvimento; nunca em produção. Falha de origem ou schema bloqueia publicação e preserva o manifesto em status aguardando_ingestao.

## Qualidade
npm run lint; npm run typecheck; npm run test; npm run build.
python scripts/pdd_aneel.py --self-test; python scripts/pdd_aneel.py --check.
Playwright e2e/nuc69-investimentos.spec.ts: navegação, indisponibilidade sem valores fictícios, dados PDD se publicados, BDGD/BRR e mobile 320px.
Antes de afirmar que o PDD foi importado, conferir status publicado, SHA256, número de agentes e origens originais.

## Próximas etapas
NUC-68: localizar laudos RTP/BRR, VNR e avaliação desagregada por TUC; sem ratear BRR por total de postes.
NUC-70: RIT/BMP/DCR/CVM por concessionária, período e CNPJ; contabilidade societária distinta de regulatória.
NUC-71: PNCP/SINAPI, preços equivalentes e composições MT/BT. Custo por km depende de cabos/fases, estruturas, postes, instalação e base monetária comum.
A cobertura atual de preços no estoque BDGD é parcial; patrimônio total e CAPEX incremental permanecem N/D.


## Metodologia única e links profundos (03/12/2026)
A **única página pública de fontes, metodologias, fórmulas e limitações** é `/metodologia/`, seção `#economia`, integrada ao índice lateral já existente.
Âncoras:
- `/metodologia/#economia-pdd` — investimento planejado, realizado, execução, ranking, moeda, cobertura e fonte ANEEL.
- `/metodologia/#economia-brr` — BRR bruta/líquida, PRORET 2.3, RTP, VNR e datas-base.
- `/metodologia/#economia-estoque` — estoque BDGD, classes de preço A/B/C/D, dados de postos por município, cobertura e escopo.
- `/metodologia/#economia-custos` — preços locais, BPR, SISBASE-P, PNCP, SINAPI e requisitos para custo de expansão.
- `/metodologia/#economia-contabil` — RIT/BMP/DCR/CVM e limitações contábeis.
- `/metodologia/#economia-governanca` — SHA256, de/para CNPJ→DIST, zero versus N/D e materialização offline.

As áreas `/investimentos/` e `/inteligencia-patrimonial/` mantêm **somente funções analíticas**, com links contextuais para os respectivos blocos; antigas abas isoladas de Metodologia foram retiradas. Testes E2E verificam os links, inclusive os atalhos profundos.

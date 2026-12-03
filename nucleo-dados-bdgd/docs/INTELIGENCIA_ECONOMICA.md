# Inteligência Econômica e Investimentos — NUC-69/70/71

## Arquitetura de produto
Rota independente /investimentos/, com **quatro abas operacionais**: visão econômica, investimentos PDD, patrimônio físico e BRR, custos e expansão. Fontes, fórmulas e limitações ficam exclusivamente na página central `/metodologia/#economia`.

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
- `/metodologia/#economia-estoque` — estoque BDGD, classes de preço A/B/C/D, dados de postes por município, cobertura e escopo.
- `/metodologia/#economia-custos` — preços locais, BPR, SISBASE-P, PNCP, SINAPI e requisitos para custo de expansão.
- `/metodologia/#economia-contabil` — RIT/BMP/DCR/CVM e limitações contábeis.
- `/metodologia/#economia-governanca` — SHA256, de/para CNPJ→DIST, zero versus N/D e materialização offline.

As áreas `/investimentos/` e `/inteligencia-patrimonial/` mantêm **somente funções analíticas**, com links contextuais para os respectivos blocos; antigas abas isoladas de Metodologia foram retiradas. Testes E2E verificam os links, inclusive os atalhos profundos.


## Contrato de homologação patrimonial — handoff para Claude (03/12/2026)

**Escopo e dependências:** catálogo/documentos e BRR: PR #41; carteira física e custo parcial: PR #48; integração econômica: PR #50; Preview patrimonial legado isolado: PR #49. As branches são empilhadas, mas **não mesclar** automaticamente nem promover para produção. A apresentação/Preview #45 do Claude permanece intacta.

### O que deve estar visível, sem inventar custo total
| Conceito | Contrato verificável na interface |
|---|---|
| Brasil BDGD | Matriz pré-calculada de **99** distribuidoras (estoque físico), sem insinuar que todas tenham preço |
| BRR do RI | **9** distribuidoras Energisa; R$ milhões, cada uma com sua revisão/data e fonte própria, **não** soma com preços de postes |
| Carteira BDGD piloto | **3** empresas (EPB, EAC, EMR), **21** categorias em cada uma, total **63** linhas físicas |
| Postes documentados | **15.296 / 1.849.830**, **0,8268868%** do estoque de postes dessas três empresas; não extrapolar para o patrimônio total |
| EPB | 13.936 postes com correspondência; **R$ 18.751.800,00** de fornecimento de 03/2025 (13.886) e **R$ 115.000,00** de fornecimento de 08/2025 (50) são **parcelas separadas** |
| EAC | 1.360 postes com referência a **R$ 3.644.981,87** (fornecimento/assentamento; 03/2025), também separado da EPB |
| EMR | 326.731 postes físicos, 0 vínculos monetários: **N/D ≠ R$ 0** |
| Preços documentais | 40 observações em duas naturezas **22 compras/atas/propostas + 18 custos orçamentários SEOP/PA**; não presumir custo instalado nem somar composição a seus itens |
| Expansão MT/BT | Mostrar km/infraestrutura existente, mas **custo incremental, R$/km e CAPEX projetado = N/D** até cesta técnica compatível e preços homologados |
| PDD | Manifesto **aguardando_ingestao** até importação, auditoria de moeda e de/para CNPJ–DIST; não exibir totais fictícios nem supor preço por ativo |

### Metodologia centralizada: critérios de aceite
- Uma única página `/metodologia/` e seção `#economia`, sem sexta aba duplicada nos módulos financeiros.
- Validar seis âncoras: `#economia-pdd`, `#economia-brr`, `#economia-estoque`, `#economia-custos`, `#economia-contabil`, `#economia-governanca`.
- Cada bloco deve distinguir **fonte, competência, unidade, grão, método, classe de correspondência, lacunas e limites de inferência**.
- Conferir links primários ANEEL/PRORET, RI Energisa, SEOP/PA, PNCP/SINAPI, BPR e documentação de carteira. Atalho legado `?aba=metodologia` deve redirecionar para `/metodologia/#economia-estoque` (Patrimonial) ou `#economia` (Investimentos).
- A fonte **PDD** só passa a `publicado` depois de ETL com origem, SHA256, números de registros/agentes, moeda verificada e vínculo DIST confiável; não converter automaticamente o dataset consolidado em custo unitário, CAPEX por TUC ou custo/km.

### Correções de E2E e regressão
- O teste `e2e/inteligencia-patrimonial.spec.ts` passa a localizar as parcelas monetárias dentro da seção **Postes com referência local**, evitando duplicidade com a carteira. A busca legada usa o label acessível **Buscar neste recorte**, evitando o conflito com **Buscar preço por especificação**.
- O teste `e2e/qa-final.spec.ts` passa a verificar o título efetivo da Metodologia **dos ativos e investimentos** em desktop e iPhone.
- `e2e/nuc69-investimentos.spec.ts` cobre as seis âncoras, fontes oficiais, classes de correspondência, N/D, proveniência PDD e navegação.
- Os testes das branches PRs #48 e #49 receberam correções equivalentes de seletor. **A alteração do teste não garante CI verde sem nova execução no SHA final.**

### Sequência de validação para Claude (ambiente de build, sem execução simultânea)
Na raiz `nucleo-dados-bdgd/web` (Node 22):
```bash
npm ci
npm run check:carteira-economica
npm run check:cobertura-nacional
npm run selftest:pdd
npm run check:pdd
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright test e2e/inteligencia-patrimonial.spec.ts e2e/nuc61-carteira-economica.spec.ts e2e/nuc69-investimentos.spec.ts e2e/qa-final.spec.ts
```
Em seguida, validar o **CI completo do GitHub Actions no SHA exato**; o conjunto focado não substitui a regressão nacional. Não rodar capturas e Playwright em paralelo na mesma pasta `test-results` nem em `playwright-report`.

### Casos reais obrigatórios em Preview
1. `/investimentos/`: matriz de 99 DIST, filtros por 9 BRRs / 3 pilotos / 2 com preço / 96 fora do piloto; exportação CSV.
2. `/inteligencia-patrimonial/?aba=panorama`: EPB, EAC e EMR, estoque físico, percentuais, meses e escopos, comparador e inventário de 21 categorias por empresa.
3. `/investimentos/?aba=pdd`: se não publicado, explicitar N/D e motivo; se publicado, reconciliar origem sem presumir unidade monetária.
4. `/metodologia/#economia`: links de todas as abas, seis seções, origem e competência. Desktop, mobile 320 px, acessibilidade e sem scroll horizontal.

**Portão de entrega:** CI íntegro, visual real conferido, dados de fonte reconciliados, CSV consistente, zero erro de runtime. Não mascarar falhas E2E com `.first()` ou remoção de asserções. PRs permanecem draft até aceite humano explícito.

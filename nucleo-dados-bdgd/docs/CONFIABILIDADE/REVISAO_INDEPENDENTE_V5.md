# Revisão independente v5 — NUC-39/40/41/42/45

Base imutável: 2dcdcc3d9df543e25c42a0795d9aec4512f66ca1. Comparação independente dos produtos nacionais e dos clusters: 12.502 identidades DIST:CONJ:ANO, 287.546 comparações de campos compartilhados, zero diferença, zero chaves extras, ausentes ou duplicadas. Não constitui nova leitura dos arquivos brutos ANEEL.

- NUC-39: cobertura e motivos de exclusão de todas as competências, por distribuidora, em `validacao/v2_elegibilidade_por_dist_2022_2025.csv` (396 distribuidora-anos). Motivos não exclusivos. Parquet bruto e reprodução local do ETL não foram reexecutados nesta revisão.
- NUC-40: relatório indicava 150 conjuntos, 10 empresas e ARI P10 ≥ 0,70; constantes e manifesto utilizam 30, 5 e 0,60. Corrigida a documentação, não a seleção k=5. A estabilidade independente com 200 réplicas (P10 0,626) exige cautela.
- NUC-41: medianas e quartis de DEC/FEC e limites incluíam linhas com des=false, enquanto percentis/rankings as excluíam. Corrigidos 38 resumos na geração e no JSON materializado. Ex.: grupo 2 em 2025, mediana DEC 7,715 → 8,195 h; FEC 3,865 → 4,07. Sem alterar valores oficiais, grupos, referências ou dados físicos. Novo teste de n/P25/mediana/P75.
- NUC-42/45: 323 dos 2.870 alvos de evolução possuem contexto/desfecho/identidade temporal inadequados em algum ano, considerando alerta de variação cadastral em 2025. B continua consultável; Δ do lado incomparável fica N/D, inclusive no CSV. Razões sobre limites não são mostradas quando desfecho incompleto. B não confirmado entre candidatos não recebe Δ comparável. Dos 430 B únicos sugeridos, 101 não têm histórico elegível 2022–2023, 4 têm apenas um ano, 325 têm ambos. Novo aviso de histórico insuficiente. Ausência de sinal nos 14350 vínculos não prova ausência de regressão à média; ranking não foi modificado.

## Aceite

Sem alteração na branch v5 do Claude, dados oficiais, clusters, hipóteses ou produção. Verificação automática do PR separado ainda necessária. Não substitui o parecer NUC-7 nem comprova causalidade.

## Integração na candidata v5

Integrada por merge na branch do PR #53 sobre `64eaa27`, depois do CI verde do PR #54 (`44b2b39`). Conferido na integração:
38 de 336 resumos alterados (só DEC, FEC e limites), atribuições, excelência e método idênticos; 323 alvos incomparáveis
(279 com apuração 2025 incompleta, 213 com variação cadastral); 430 B únicos (101 sem histórico 2022–2023, 4 com um ano, 325 com
ambos). Pipeline regerado sem diferença em `clusters.json`, `conjuntos.json`, `evolucao.json` e `validacao.json`; hipóteses
preservadas (7 compatíveis, 33 inconclusivas, 0 não sustentadas); hashes de `validacao/resultados.json` atualizados.

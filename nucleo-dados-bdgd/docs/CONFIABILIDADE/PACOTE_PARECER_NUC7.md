# Pacote para parecer regulatório — Confiabilidade DEC/FEC (NUC-7)

**Destinatário:** especialista humano em regulação da distribuição (PRODIST, Módulo 8), identificado nominalmente no registro final.
**Objeto:** módulo `/confiabilidade` da candidata v5 (PR #53). **Estado:** nenhuma aprovação regulatória está declarada.
Os campos de decisão e de assinatura ficam em branco; só o especialista os preenche. O checklist geral de 12 itens continua em
[CHECKLIST_REGULATORIO.md](CHECKLIST_REGULATORIO.md); este pacote reúne as **cinco decisões** que dependem do parecer, com evidência
reproduzível.

**Evidência de base (reproduzível):** `python -m confiabilidade.validacao_clusters` relê o arquivo bruto da ANEEL
(indicadores 2020–2029, SHA-256 `a0d7f00e…1078`; limites, SHA-256 `99c5065c…bd`; gerado pela ANEEL em 05/11/2026) e compara com o
publicado: **0 divergências** de DEC, FEC (soma dos 12 meses), meses apurados e limites em 12.502 conjunto-anos (diferença máxima
0,00). Saída em `docs/CONFIABILIDADE/validacao/`.

---

## D1. Tratamento de XNC e XPC

**O que o módulo faz:** o indicador apurado é a soma das componentes internas (DEC = DECIP + DECIND; FEC = FECIP + FECIND). As
componentes externas XP e XN aparecem como "fora do DEC/FEC". XNC e XPC (externas em dia crítico) são somadas a INC, INE, INO e IPC
num bloco "Expurgado", exibido como "não compõe".

**Ordem de grandeza (arquivo bruto, conjunto-meses 2022–2025):**

| Ano | Conjunto-meses | Com XNC informado | DEC XNC > 0 | DEC XPC > 0 | (XNC + XPC) ÷ DEC |
|---|---:|---:|---:|---:|---:|
| 2022 | 37.363 | 6.209 | 17 | 1 | 0,01% |
| 2023 | 37.421 | 5.980 | 1 | 0 | 0,00% |
| 2024 | 37.584 | 5.988 | 3 | 1 | 0,00% |
| 2025 | 37.795 | 5.988 | 2 | 0 | 0,00% |

O efeito numérico é desprezível; a questão é **conceitual** (rótulo e posição na ficha).

| Decisão (C / CR / NC) | Orientação do especialista |
|---|---|
| | XNC/XPC devem ser exibidas como "expurgo" ou como "externa"? |

## D2. Exclusão ou apresentação de apurações parciais

**O que o módulo faz:** com menos de 12 meses de DEC **ou** de FEC, o valor anual é exibido com aviso de apuração parcial e fica fora
de limite, rankings, posições, pares, grupos comparáveis (desfecho), referências de excelência e de evolução, e do Comparador
(A − B só entre anos completos).

**Caso Elektro 2025 (DIST 385):** a ANEEL não publica o FEC de **junho/2025** em nenhum dos **130** conjuntos (verificado no bruto:
único mês faltante, padrão único). Resultado: 0 conjuntos da Elektro com desfecho completo em 2025; 109 têm contexto e grupo, mas não
entram em rankings nem referências. O DEC 2025 está completo e é exibido. Em 2025, a apuração parcial atinge **134** conjunto-anos
no total.

| Decisão | Orientação |
|---|---|
| | Exibir com aviso e excluir das comparações é adequado, ou o ano parcial deve ser omitido da interface? |

## D3. Regra experimental de 5% na reconstrução por DIC/FIC

**O que o módulo faz:** reconstrói o DEC/FEC somando os DIC/FIC da BDGD ÷ NumCon oficial, só nos meses com oficial, e marca o
conjunto-ano como `RECONSTRUIDO_VALIDADO` quando |reconstruído − oficial| ≤ 0,05 **ou** ≤ 5% do oficial em DEC e FEC (93,0% dos
pares). É auditoria de coerência da BDGD; **nunca** substitui o oficial. Detalhes: [FORMULAS_E_RECONCILIACAO.md](FORMULAS_E_RECONCILIACAO.md).

| Decisão | Orientação |
|---|---|
| | Manter, ajustar (qual tolerância) ou retirar o selo da interface? |

## D4. Indicadores oficiais iguais a zero nas referências de excelência

**O que o módulo faz:** a referência de excelência de cada grupo é um conjunto real, abaixo dos limites de DEC e FEC em 2024 e 2025,
com o melhor escore médio de percentis no grupo. Valores oficiais **não** são descartados por parecerem improváveis; zero é
sinalizado na tela.

**Caso do Grupo 5 (porte grande · rede curta · alta densidade · urbano):** a referência é **Copel-Dis, conjunto 14592 "Centro"**
(≈ 16,2 mil consumidores). No arquivo bruto: DEC = 0 em **12 de 12** meses de 2024 e **11 de 12** de 2025 (DEC 2025 = 0,01 h);
FEC = 0 em **24 de 24** meses. Entre os 553 candidatos do grupo, 2 têm zero oficial (o próprio "Centro" e mais um); 551 não têm.
**Sensibilidade publicada:** sem candidatos com DEC ou FEC oficial igual a zero, a referência do grupo seria **Light, conjunto 15012 "COPACABANA"**
(`clusters.json → excelencia["5"].sensibilidade.sem_valor_oficial_zero`, exibido na aba Grupos comparáveis).

Observação adicional (não regulatória, para ciência): no Grupo 2, a referência (Equatorial PA, MUANÁ) ficou abaixo dos limites nos
dois anos, mas a razão ÷ limite mais que dobrou de 2024 para 2025; o produto passa a sinalizar isso (`alerta_piora`).

| Decisão | Orientação |
|---|---|
| | Conjunto com DEC/FEC oficial zerado pode servir como referência de excelência? Manter com ressalva, substituir pela alternativa sem zero ou exigir verificação junto à distribuidora/ANEEL? |

## D5. Distinção entre valores oficiais ANEEL e métricas derivadas da BDGD

**O que o módulo faz:** selos "oficial ANEEL" (DEC, FEC, limites, componentes, NumCon) × "derivado" (agregado da distribuidora pela
média ponderada mensal; infraestrutura BDGD por conjunto; reconstrução; grupos de contexto; referências; estatística). O agregado
da distribuidora pode diferir em centésimos do global ANEEL e é rotulado como derivado.

**Pontos de atenção levantados na validação:**
- 2025: **148** conjunto-anos com consumidores ANEEL × BDGD divergentes (> 15%) ficam sem contexto (fora dos grupos), entre eles
  **todos os 147** da Equatorial GO.
- 2024→2025: 18,9% dos conjuntos variam mais de 10% em consumidores na BDGD; 48 códigos ANEEL só em 2024 e 66 só em 2025
  (reconfigurações). A comparação 2024→2025 exclui variação cadastral > 30%.

| Decisão | Orientação |
|---|---|
| | A rotulagem oficial × derivado é suficiente? Algum valor derivado deve deixar de ser exibido ao lado do oficial? |

---

## Registro (preenchimento exclusivo do especialista)

| Campo | |
|---|---|
| Nome | |
| Função / registro profissional | |
| Commit avaliado | |
| D1 · D2 · D3 · D4 · D5 | |
| Decisão geral (aprovado / aprovado com ressalvas / reprovado) | |
| Ressalvas | |
| Data | |
| Assinatura | |

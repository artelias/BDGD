# NUC-27 — auditoria dos valores Brasil

Executado na nuvem em 01/12/2026, só com artefatos versionados. Inventário automático de todas as rotas com escopo Brasil (Panorama, Matriz, Comparador nas três abas, Evolução, Previsões, Metodologia, Confiabilidade, Laboratório Motor V2, Auditoria de publicações e os 20 itens do Explorar), coletando cada N/D com rótulo, componente e motivo, antes e depois. Matriz completa: [matriz-auditoria-brasil.csv](matriz-auditoria-brasil.csv).

## Causa raiz comum

O universo histórico considerado tem **114** distribuidoras; o pacote 2025 processa **99** (BDGD 2025 publicada). As outras **15** (70, 71, 72, 73, 75, 84, 386, 397, 2904, 5217, 5274, 5279, 6611, 6612, 6896) não têm BDGD 2025. Com isso, `coberturaNacionalIncompleta` faz todo total "Brasil" falhar fechado — o que é **correto**: não existe total nacional comprovado. O defeito era de apresentação: várias telas mostravam N/D sem oferecer o subtotal rotulado, sem a cobertura e, no Comparador, com o motivo errado.

Evidência sobre as 15 (série histórica versionada): nenhuma tem valor validado em 2024; em 2023, só 2 (0,07% das UCs validadas). Só 2 têm incorporação documentada (6611 → 6600, 6612 → 6585). **Declarar o Brasil 2025 completo é decisão de homologação** e depende de prova (pendência 5 em [PENDENCIAS-BASE-LOCAL.md](PENDENCIAS-BASE-LOCAL.md)); esta entrega não a toma.

## Correções (sem mudar resultados oficiais nem o Motor V2)

Contrato único em `web/src/lib/cobertura-nacional.ts`: cobertura (99/114, 15 sem BDGD 2025), rótulo "Subtotal de N distribuidoras com BDGD 2025" e motivo "Total Brasil indisponível: …". Nunca se chama o subtotal de Brasil.

| Tela | Antes | Depois |
|---|---|---|
| Panorama — Inventário de ativos | N/D sem número em todas as linhas | subtotal* rotulado, como os KPIs da mesma tela; motivo no tooltip |
| Explorar — coluna "No recorte" | N/D em todas as categorias quando 1 DIST não tem valor | parte calculada sobre as DISTs completas (98 de 99), com * e nota |
| Explorar — participações nacionais | N/D | N/D mantido + quociente sobre o subtotal disponível, rotulado "não é a participação no Brasil" (só com denominador homogêneo) |
| Explorar — menu lateral | 90.251.993 (UCs ativas) ao lado de 101.961.322 (todas as situações) | número omitido quando a população do item difere da do ativo |
| Evolução — cartões | N/D sem alternativa | N/D mantido + subtotal observado 2025 e painel balanceado (variação, CAGR), rotulados |
| Comparador — referência Brasil | motivo "referência sem valor homologado" | motivo real + nova referência "Subtotal nacional" |
| Matriz — linha total com todas as DISTs | "Total do recorte" | "Subtotal nacional disponível · 99 distribuidoras com BDGD 2025 · não é o total Brasil" |

Mantidos por serem indisponibilidade legítima: "Brasil (cobertura completa)" da Evolução (regra homologada; CI `validate-homologacao-web`), células de ativo inexistente na Matriz, DEC/FEC (não aditivos), totais de cenários do Motor V2 (nacional só Moderado parcial), WAPE de cenários extremos.

## Reconciliação (na nuvem: com o pacote publicado)

`web/tests/cobertura-nacional.test.ts` confere o SHA-256 de `output-publicavel/2025-12-31/ativos_totais.csv` contra o manifesto e, para **todos** os ativos e medidas, que a soma das DISTs com valor no portal é igual à soma do pacote, com o mesmo número de DISTs com valor. Casos representativos:

| Ativo | Medida | Subtotal (portal = pacote) | DISTs com valor | Sem valor |
|---|---|---:|---:|---:|
| Unidades consumidoras | quantidade | 90.251.993 | 98 | 1 |
| Rede de média tensão | km | 3.146.152,064 | 99 | 0 |
| Rede de baixa tensão | km | 1.750.884,381 | 99 | 0 |
| Transformadores de distribuição | quantidade | 6.103.972 | 99 | 0 |
| Transformadores de distribuição | kVA | 241.184.935 | 99 | 0 |
| Chaves | quantidade | 5.268.771 | 99 | 0 |
| Iluminação pública | quantidade | 21.126.745 | 99 | 0 |

**Pendente (base local):** reconciliação com o Parquet por SQL independente (`scripts-locais/reconcilia_brasil.py`) e o mesmo para os recortes com filtros universais e específicos (`reconcilia_filtros_universais.py`). Nenhum desses cálculos é declarado validado contra a base canônica.

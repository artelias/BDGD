# NUC-31 — Conclusões acessíveis sobre fatores associados ao DEC/FEC

Esta alteração é **exclusivamente interpretativa e de interface**. Não reprocessa ou modifica os valores de confiabilidade, a amostra, os intervalos, os valores-p ou os vereditos de fatores.json.

## Fonte e metodologia

- Os nove IDs publicados são H1, H2, H3, H4, H5, H5b, H6a, H6b e H7.
- O gerador é o módulo Python confiabilidade/estatistica.py, especialmente as funções correlacoes, bootstrap_dist, veredito, veredito_variacao e hipoteses.
- As hipóteses H1–H6b usam comparação bruta de postos (Spearman), correlação parcial ajustada por variáveis de contexto e análise dentro da distribuidora-ano.
- A incerteza é expressa por intervalos de 95% estimados com reamostragem de distribuidoras inteiras (300 réplicas na execução publicada).
- O veredito combina coerência de sinal e os intervalos ajustado e dentro da distribuidora; **não é o resultado de um teste-p único**.
- A H7 usa variações da infraestrutura entre 2022 e 2023 e mudanças posteriores de DEC/FEC entre 2023 e 2025, excluindo alterações cadastrais que inviabilizam a comparação.

## O que o valor-p representa

O único campo p presente em associacoes é gerado por scipy.stats.spearmanr(y, x). Ele **pertence à correlação bruta**, sem ajuste de contexto.

Não existe um campo de valor-p nem uma decisão formal de rejeitar H0 para a regra composta que gera hipoteses[].veredito. Por isso a interface:
1. Mostra o p bruto com essa identificação explícita, nunca como p da hipótese ajustada.
2. Não infere a rejeição de H0 para a hipótese composta.
3. Trata um p armazenado como 0 como limite de precisão da representação, não probabilidade nula.
4. Mantém o veredito original, incluindo os resultados inconclusivos.

## Apresentação

A conclusão e o status aparecem inicialmente; a evidência original, as correlações, intervalos e explicação metodológica são apresentados sob demanda num componente HTML details/summary, que funciona por teclado e leitor de tela.

O texto específico de cada hipótese só é aplicado quando o veredito ainda coincide com o produto revisado. Se um futuro processamento alterar o veredito, a interface usa uma frase genérica compatível com a nova classificação, evitando manter conclusões obsoletas.

## Aceite

Testes Vitest devem cobrir o contrato real, mudanças no veredito, casos sem p e p numericamente zero. E2E devem cobrir as nove hipóteses, abertura por clique/teclado, alternância DEC/FEC e largura no mobile.

A revisão de código e o CI não substituem uma revisão humana da redação e das implicações estatísticas. Não executar merge ou deploy de produção sem autorização.

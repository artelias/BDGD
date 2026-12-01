# LEIA-ME — produto interno do Motor V2 (não é previsão)

**Os arquivos desta pasta são resultados internos e experimentais. Não são previsões homologadas, não são dados oficiais da ANEEL e não devem ser usados como projeção do setor elétrico.**

## O que é esta pasta

`indice.json` e `distribuidoras/*.json` são a saída completa do exportador do Motor V2 (schema `motor-v2-homologacao/1`, status `HOMOLOGACAO_EXPERIMENTAL_NAO_PUBLICAVEL_EM_PRODUCAO`). Servem de entrada para a build e para os testes. **O site nunca serve esta pasta.**

Quando autorizado, o portão de build (`web/scripts/motor-v2-gate.mjs`) gera a partir dela o **perfil público** `publicacao-experimental-termo-08/1` (`web/scripts/motor-v2-publico.mjs`). Esse perfil é o único conteúdo do Motor V2 que pode aparecer no portal.

## O que esta pasta contém e o perfil público não

| Conteúdo | Situação |
|---|---|
| Histórico observado 2022–2025 por distribuidora | dado aberto da BDGD (ANEEL), também publicado no portal |
| Cenários das 25 métricas de contagem e extensão | experimentais; publicáveis só pelo perfil público, com aviso, depois da decisão do termo 08 |
| Cenários de **consumidores reconciliados** e das **métricas em kVA** | **fora** da publicação (termo 08, seção 2) |
| Taxas e valores de **cenários bloqueados** pelo portão de plausibilidade, e os originais dos corrigidos | **reprovados** pela auditoria de plausibilidade; não são cenários válidos |
| Totais de 2030 dos cenários extremos | não publicáveis (agregados só do Moderado) |
| Erros, baselines, coeficientes, justificativas e evidências por série | diagnóstico interno de modelagem |

## Natureza da restrição

A restrição é **científica**, não de acesso. Nenhum arquivo contém dado pessoal, informação sigilosa ou credencial; tudo deriva de dados abertos. A pasta continua pública por decisão do responsável (01/12/2026, opção B), sem reescrita de histórico.

O que não pode ser feito é **apresentar** estes números como previsão, como cenário validado ou como resultado homologado. Nenhum modelo do Motor V2 tem homologação científica (parecer `HOMOLOGACAO/CIENTIFICA/10_PARECER_CIENTIFICO_CONSOLIDADO.md`). A licença do repositório permite o reuso do código e dos arquivos, mas não muda a natureza destes resultados.

## Referências

- Termo de publicação experimental: `HOMOLOGACAO/ENGENHARIA/08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md`
- Candidata de publicação e filtragem: `HOMOLOGACAO/ENGENHARIA/10_CANDIDATA_PUBLICACAO_MOTOR_V2.md`
- Aceite humano: `HOMOLOGACAO/ACEITE_MOTOR_V2_20261201/`

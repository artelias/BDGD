Revisado `HEAD=8682a04` contra `6e9ed95`, somente leitura e sem rede. Executei verificações em memória sobre 114 distribuidoras, 3.420 CSVs individuais e 289 CSVs de grupos. Não executei build nem Playwright, pois geram arquivos; o `out/` existente é de homologação.

Pelo código, não identifiquei caminho que exponha **resultados ou navegação do laboratório na build padrão de produção**: configuração, remoção dos JSONs e renderização usam o mesmo portão. A rota mantém cabeçalho descritivo e anos fora do portão, mas não valores projetados. Não há deploy do portal nos workflows alterados; a configuração externa da integração Vercel não é verificável pelo repositório.

1. **MÉDIO — A soma Moderada ainda depende dos extremos, com motivo de exclusão incorreto.**  
   **Local:** [motor-v2.ts:164](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/src/lib/motor-v2.ts:164), [MotorV2Previsoes.tsx:266](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/src/components/pages/MotorV2Previsoes.tsx:266).  
   **Evidência:** `somaGrupo` exige três cenários publicáveis. Celesc/medidores tem Moderado válido, âncora 2025 e `entra_em_totais=true`, chegando a **4.898.229 em 2030**, mas o grupo fica sem previsão porque Agressivo está bloqueado. A tela atribui a exclusão à falta de projeção com âncora 2025. Tabela e CSV compartilham a mesma seleção, portanto concordam entre si.  
   **Correção:** admitir séries com Moderado válido ou explicitar que o agregado mantém uma coorte restrita aos três cenários, apresentando o motivo real de cada exclusão.

2. **MÉDIO — Tooltip aceita HTML vindo do índice.**  
   **Local:** [MotorV2Previsoes.tsx:172](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/src/components/pages/MotorV2Previsoes.tsx:172), [motor-v2.ts:147](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/src/lib/motor-v2.ts:147).  
   **Evidência:** `axisValue` é interpolado sem escape. Reproduzi um índice com `anos_historicos[0]="<img src=x onerror=alert(1)>"`: o validador aceita e o formatter devolve esse elemento como HTML. Os dados versionados atuais não contêm esse conteúdo; a exploração depende de alteração do JSON servido.  
   **Correção:** validar os anos como inteiros e escapar os textos interpolados, ou usar tooltip sem interpretação de HTML.

3. **MÉDIO — Falha de validação pode escapar do tratamento de erro da interface — preexistente.**  
   **Local:** [MotorV2Previsoes.tsx:149](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/src/components/pages/MotorV2Previsoes.tsx:149).  
   **Evidência:** `validarDist(j)` roda dentro do atualizador funcional de `setDados`. Uma exceção durante a aplicação desse atualizador pelo React não fica protegida pelo `.catch` da requisição. Um JSON inválido pode provocar erro de renderização em vez do alerta com “Tentar novamente”.  
   **Correção:** validar antes de chamar `setDados`, dentro da cadeia da Promise; testar resposta HTTP válida com contrato inválido.

4. **MÉDIO — O termo 08 confunde unidades de contagem e abrangência da evidência.**  
   **Local:** [08:39](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/HOMOLOGACAO/ENGENHARIA/08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md:39), [08:53](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/HOMOLOGACAO/ENGENHARIA/08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md:53), [08:57](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/HOMOLOGACAO/ENGENHARIA/08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md:57).  
   **Evidência:** os **255** coincidem com o índice, mas incluem quatro Moderados das séries inteiramente bloqueadas: são **251 extremos + 4 Moderados**. Os “360 códigos de sucessão” são **360 registros de 12 distribuidoras**. As 2.278 séries com WAPE correspondem às ancoradas em 2025; **200 têm uma origem**, e 2.078 têm duas. Os valores 25 combinações incluídas, 2.484 séries completas, 219 parciais e 25 correções conferem.  
   **Correção:** corrigir unidades e explicitar as coortes; gerar essas estatísticas com script auditável.

5. **MÉDIO — Evidências documentais citadas não estão disponíveis no repositório.**  
   **Local:** [07:34](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/HOMOLOGACAO/ENGENHARIA/07_REGULARIZACAO_PUBLICACAO_6E9ED95.md:34), [08:11](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/HOMOLOGACAO/ENGENHARIA/08_TERMO_PUBLICACAO_EXPERIMENTAL_MOTOR_V2.md:11).  
   **Evidência:** não localizei versionados `verificar_producao.py`, `producao_integridade_6e9ed95.json`, `ci_6e9ed95.json` nem `09_EVIDENCIAS_RC_1_1.md`. Assim, igualdade dos 477 arquivos servidos, deployment, ambiente e preview não são comprováveis localmente. Isso não demonstra falsidade. Os documentos deixam corretamente as aprovações pendentes.  
   **Correção:** anexar evidências sanitizadas com hashes, datas e SHA avaliado, ou identificar as afirmações como registros externos ainda não verificáveis.

6. **MÉDIO — Os testes não cobrem integralmente as garantias novas.**  
   **Local:** [workflow:103](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/.github/workflows/nucleo-bdgd-web.yml:103), [motor-v2.spec.ts:57](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/e2e/motor-v2.spec.ts:57), [motor-v2.test.ts:202](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/tests/motor-v2.test.ts:202).  
   **Evidência:** produção recebe verificações de diretório e uma string em HTML/JSON; o E2E roda após substituí-la pela build de homologação. Falta verificar a rota e a navegação hidratadas em produção. O teste de grupo verifica cabeçalhos/desativação, mas não compara números da tabela com CSV e soma independente. Os testes de CSV usam `split`, sem exercitar corretamente campos escapados. **Não identifiquei afrouxamento indevido:** a substituição das verificações dos extremos em `release-correcoes.spec.ts` corresponde ao comportamento solicitado.  
   **Correção:** adicionar verificações específicas de produção, comparação numérica independente e leitura de CSV com parser.

7. **BAIXO — Escape de CSV não cobre retorno de carro isolado.**  
   **Local:** [motor-v2.ts:189](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/src/lib/motor-v2.ts:189).  
   **Evidência:** `;`, aspas, LF e CRLF funcionaram. Com empresa `"A\rB"`, reproduzi registros com **2 e 15 colunas**, quando deveriam ter 16. Nos CSVs dos dados atuais, não encontrei divergências de largura ou valores.  
   **Correção:** incluir `\r` na expressão de escape e testar a recuperação integral do campo após parsing.

8. **BAIXO — Radios têm semântica ARIA sem interação completa de teclado — preexistente.**  
   **Local:** [MotorV2Previsoes.tsx:105](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/src/components/pages/MotorV2Previsoes.tsx:105).  
   **Evidência:** os botões usam `role="radio"`, mas não implementam navegação por setas nem gerenciamento de foco de um radiogroup. Sem previsão, Moderado também permanece `aria-checked=true`, embora desativado. Em grupos com previsão, a seleção derivada efetivamente passa para Moderado e desativa os extremos.  
   **Correção:** usar radios nativos ou implementar o padrão completo de teclado e seleção, incluindo o estado sem previsão.

9. **BAIXO — `engines.node=22.x` não fixa o Node usado pelo CI.**  
   **Local:** [workflow:55](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/.github/workflows/nucleo-bdgd-web.yml:55), [package.json:41](/D:/NUCLEO_BDGD_2025/wt-rc-1-1/nucleo-dados-bdgd/web/package.json:41).  
   **Evidência:** o workflow apenas imprime a versão instalada em `ubuntu-latest`; `engines` normalmente produz aviso, sem selecionar o runtime. A mudança não garante que CI e publicação usem Node 22.  
   **Correção:** selecionar explicitamente Node 22 no workflow antes de `npm ci`.

VEREDITO: APROVADO COM RESSALVAS
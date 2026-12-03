"use client";
import Link from "next/link";
import { useAsset } from "@/lib/data-context";
import s from "./metodologia.module.css";

type PddManifesto = {status:string;fonte:string;sha256:string|null;capturado_em:string|null;linhas_origem:number;agentes_distintos:number;captura_modo?:string};

/** Referência metodológica central do módulo de Inteligência Econômica. */
export function MetodologiaEconomica() {
  const {data:pdd,error}=useAsset<PddManifesto>("investimentos/pdd/index.json");
  const publicado=pdd?.status==="publicado";
  return <>
    <p>Este bloco documenta a <Link href="/investimentos/">Inteligência Econômica e Investimentos</Link>.
    Estoque BDGD, capital regulatório, investimento declarado, preço de equipamento e orçamento de obra
    são conceitos diferentes: não somar nem atribuir preços por simples proporção de totais agregados.</p>

    <h3 id="economia-pdd">PDD — investimentos planejados e realizados pela ANEEL</h3>
    <p>Fonte: <a href="https://dadosabertos.aneel.gov.br/dataset/pdd" target="_blank" rel="noopener noreferrer">PDD/ANEEL</a>.
    Contratos: <a href="https://dadosabertos.aneel.gov.br/dataset/6838f13d-7ea5-4482-a2b9-1515fa56ef42/resource/e3229241-fbe1-48e4-812b-397c6f2cce55/download/dm-pdd.pdf" target="_blank" rel="noopener noreferrer">dicionário oficial</a> e
    <a href="https://dadosabertos.aneel.gov.br/dataset/6838f13d-7ea5-4482-a2b9-1515fa56ef42/resource/30b8fbb7-4d7a-49d1-8985-97e9bb7d65e0/download/pdd-distribuicao-aneel.csv" target="_blank" rel="noopener noreferrer"> CSV da fonte</a>.</p>
    <dl>
      <div className={s.rule}><dt>Grão</dt><dd>Agente (<code>SigAgente</code>, <code>NumCpfCnpj</code>), UF, ano (<code>AnoReferencia</code>), tipo e classe de obra. Não há COD_ID ou TUC do bem individual nos campos disponíveis.</dd></div>
      <div className={s.rule}><dt>Planejado / realizado</dt><dd>Soma dos valores presentes de <code>VlrTotalPlanejado</code> ou <code>VlrTotalRealizado</code> no mesmo recorte agente × ano × tipo × classe. A quantidade de registros com valor é informada; N/D não vira zero.</dd></div>
      <div className={s.rule}><dt>Execução (%)</dt><dd><code>100 × realizado / planejado</code> quando ambos são conhecidos e planejado é positivo. No somatório plurianual, execução fica N/D; a comparação anual não representa cumprimento de todo o plano plurianual.</dd></div>
      <div className={s.rule}><dt>Ranking</dt><dd>Ordem decrescente do investimento planejado no mesmo ano, com todos os tipos e classes. Ausências ficam fora, sem equivaler a zero. Só agentes com valor planejado em 100% das linhas do ano entram na ordenação, evitando classificações baseadas em somas parciais. Ranking não mede eficiência operacional ou preço por ativo.</dd></div>
      <div className={s.rule}><dt>Precisão e unidade</dt><dd>Importação por Decimal e armazenamento em centavos inteiros. Campos financeiros do PDD estão declarados como texto; a unidade monetária não foi confirmada de forma inequívoca no dicionário. O painel não acrescenta R$ ao PDD sem essa confirmação.</dd></div>
    </dl>
    <p className="caption" data-testid="economia-pdd-proveniencia">
      Estado da ingestão PDD: {error ? "manifesto inacessível" : !pdd ? "consultando manifesto" :
        publicado ? ("publicado · "+pdd.agentes_distintos+" agentes · "+pdd.linhas_origem+
           " linhas · SHA-256 "+(pdd.sha256??"N/D")+" · captura "+(pdd.capturado_em??"N/D")) :
        "aguardando captura e homologação do CSV real; não foram exibidos números estimados"}.
      {publicado&&pdd?.captura_modo ? " Modo: "+pdd.captura_modo+"." : ""}
    </p>

    <h3>Cobertura financeira nacional (99 distribuidoras BDGD)</h3>
    <p>O produto <code>investimentos/cobertura-nacional.json</code> cruza exclusivamente chaves
    <code> DIST</code> já existentes nos produtos públicos do site. O universo BDGD 2025 contém
    99 distribuidoras; neste módulo foram catalogadas BRRs divulgadas para nove e avaliadas três
    carteiras físicas (EAC, EMR, EPB). Apenas duas empresas piloto têm custo documental parcial
    de postes. Para outras 96, &ldquo;fora do piloto&rdquo; não significa ausência de preços, patrimônio
    ou BRR na realidade; significa apenas <b>que não houve estudo monetário neste projeto</b>.
    BRRs de revisões diferentes não são somadas, e a ausência de BRR catalogada não é tratada
    como valor zero. A matriz nacional é pré-calculada e exportável em CSV.</p>

    <h3 id="economia-brr">RTP, BRR e Valor Novo de Reposição (VNR)</h3>
    <p>A <b>Base de Remuneração Regulatória</b> provém das revisões tarifárias. Método de referência:
      <a href="https://www.gov.br/aneel/pt-br/centrais-de-conteudos/procedimentos-regulatorios/proret" target="_blank" rel="noopener noreferrer"> PRORET, Submódulo 2.3</a>.
      BRR líquida das nove distribuidoras divulgada no <a href="https://ri.energisa.com.br/a-energisa/areas-de-atuacao-2/" target="_blank" rel="noopener noreferrer">RI da Energisa</a>,
      em R$ milhões e por última revisão individual; a BRR bruta da EPB é apresentada separadamente.</p>
    <dl>
      <div className={s.rule}><dt>BRR bruta e líquida</dt><dd>Conceitos distintos; não se somam. BRR não representa valor de mercado nem custo de reposição da BDGD de 2025. Revisões de 2023, 2025 e 2026 não formam uma mesma data-base.</dd></div>
      <div className={s.rule}><dt>VNR e laudos</dt><dd>VNR, depreciação e preços desagregados por TUC dependem do laudo analítico de avaliação e reconciliação de campos. Não dividir BRR total por postes, transformadores, km de rede ou consumidores para gerar preços unitários.</dd></div>
    </dl>

    <h3 id="economia-estoque">Estoque físico BDGD × cobertura de preços</h3>
    <p>Base física: BDGD de 31/12/2025. Piloto com 21 categorias por EAC, EMR e EPB no produto
      <code> carteira-economica.json</code>, reconciliadas com <code>cobertura.json</code> e cinco
      correspondências documentadas de postes em <code>atribuicoes.json</code>. Não há avaliação total
      da empresa com essa cobertura monetária parcial.</p>
    <dl>
      <div className={s.rule}><dt>Cobertura (%)</dt><dd><code>100 × quantidade com referência compatível / estoque físico da categoria</code>. Sem preço = estoque − quantidade com referência, na mesma unidade. Sem referência = custo N/D, não R$ 0.</dd></div>
      <div className={s.rule}><dt>Subtotal parcial</dt><dd><code>Σ quantidade do modelo × preço documental correspondente</code>, em centavos, com documento, mês-base, município, fornecimento/instalação e especificação. Não somar parcelas de meses-base e escopos heterogêneos como patrimônio homogêneo.</dd></div>
      <div className={s.rule}><dt>Unidades e geografia</dt><dd>Contagens, km e kVA são diferentes. Extensão declarada do eixo de rede não é metragem de cabos; recorte espacial monetizado exige vínculo técnico demonstrado. Não atribuir a um alimentador a BRR da distribuidora por proporção.</dd></div>
    </dl>

    <h3>Classes de correspondência patrimonial do piloto</h3>
    <dl>
      <div className={s.rule}><dt>Classe A</dt><dd>Correspondência direta entre segmento/identificador e especificações; nenhuma correspondência deste nível foi comprovada no piloto.</dd></div>
      <div className={s.rule}><dt>Classe B</dt><dd>Equivalência técnica documentada; nenhuma correspondência classificada nesta categoria no piloto.</dd></div>
      <div className={s.rule}><dt>Classe C</dt><dd>Aproximação com referência pública local, aplicada somente aos postes de concreto da TUC 255, próprios e em serviço, segundo os atributos compatíveis e ressalvas da origem.</dd></div>
      <div className={s.rule}><dt>Classe D</dt><dd>Ativos sem preço de referência aplicável; valor monetário indisponível, e nunca igual a zero presumido.</dd></div>
      <div className={s.rule}><dt>Origens locais</dt><dd>Rio Branco: orçamento com fornecimento e assentamento com base concretada e BDI. Areia de Baraúnas: ata apenas de fornecimento. João Pessoa: proposta Vila dos Pescadores, itens 9.5 e 9.6, custo direto de material antes do BDI. Os dados mantêm município, especificação, mês-base e limite de extrapolação; o tipo construtivo B permanece uma aproximação para o estoque.</dd></div>
      <div className={s.rule}><dt>Composição ausente</dt><dd>COM, CA e JOA não foram acrescentados aos preços locais do piloto. Transporte, escala de compra e fundação efetiva podem diferir; não confundir montante documentado com valor novo de reposição homologado.</dd></div>
    </dl>

    <h3 id="economia-custos">Fontes de preços e método do custo de expansão</h3>
    <p>O catálogo distingue preços documentais de compras/atas/propostas e custos públicos de orçamento,
      entre eles a <a href="https://www.seop.pa.gov.br/sites/default/files/planilha_padrao_seop_outubro_2024.pdf#page=23" target="_blank" rel="noopener noreferrer">SEOP/PA outubro de 2024, sem BDI</a>.
      Fontes complementares em análise:
      <a href="https://www.gov.br/pncp/pt-br" target="_blank" rel="noopener noreferrer"> PNCP</a>,
      <a href="https://www.gov.br/compras/pt-br/cidadao/portal-de-dados-abertos" target="_blank" rel="noopener noreferrer"> Compras.gov</a> e
      <a href="https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx" target="_blank" rel="noopener noreferrer"> SINAPI/CAIXA</a>.</p>
    <dl>
      <div className={s.rule}><dt>Equivalência técnica</dt><dd>Preço exige TUC e atributos MCPSE, potência/tensão/fases ou material/altura/esforço do poste, unidade, condição física, território, mês-base e escopo. Conjunto aéreo composto não é somado a equipamentos avulsos que já inclui.</dd></div>
      <div className={s.rule}><dt>Expansão MT/BT</dt><dd>Orçamento depende de topologia, fases, bitolas, metros de condutor, postes, proteção, transformadores, instalação, frete e incidências compatíveis. Sem cesta completa e valores homologados, <b>custo incremental e R$/km são N/D</b>. PDD agregado também não é preço por obra ou km.</dd></div>
    </dl>

    <p>Referências regulatórias complementares de custos devem respeitar o regime de aplicação:
      <a href="https://dadosabertos.aneel.gov.br/dataset/bpr-banco-de-precos-de-referencia-subestacao" target="_blank" rel="noopener noreferrer"> BPR Subestações</a> e
      <a href="https://dadosabertos.aneel.gov.br/dataset/bpr-banco-de-precos-de-referencia-linha-de-transmissao" target="_blank" rel="noopener noreferrer"> BPR Linhas</a> descrevem ativos de transmissão,
      não um catálogo genérico de custos de distribuição. O SISBASE-P de setembro/2011 usa módulos
      para permissionárias no âmbito do PRORET 8.1; suas regras de atualização e elegibilidade precisam
      ser comprovadas antes de eventual uso para concessionárias. A competência de preços sempre acompanha
      a fonte e não é convertida por taxa arbitrária.</p>

    <h3 id="economia-contabil">Informações contábeis: RIT, BMP, DCR e CVM</h3>
    <p>Fontes de integração futura:
      <a href="https://www.gov.br/aneel/pt-br/centrais-de-conteudos/relatorios-e-indicadores/tarifas-e-informacoes-economico-financeiras" target="_blank" rel="noopener noreferrer"> RIT/BMP/ANEEL</a>,
      DCR e <a href="https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp" target="_blank" rel="noopener noreferrer"> DFP/CVM</a>.
      Confrontar entidade legal, CNPJ, período e contabilidade societária/regulatória.
      Ativo contábil, CAPEX realizado, PDD planejado, VNR e BRR não são a mesma grandeza.
      Nenhuma série contábil foi imputada ao estoque físico sem extração e reconciliação.</p>

    <h3 id="economia-governanca">Proveniência, ETL e condições de publicação</h3>
    <dl>
      <div className={s.rule}><dt>Origem</dt><dd>Identificador do recurso, URL primária, SHA-256 do conteúdo, data e modo de captura. CSV PDD com schema alterado, número ambíguo, duplicata ou perda de precisão não entra como dado validado.</dd></div>
      <div className={s.rule}><dt>Vínculo entre fontes</dt><dd>O de/para <code>SigAgente/NumCpfCnpj → DIST</code> exige validação formal, inclusive incorporações. Sem ele, PDD e BDGD são exibidos separadamente; não calcular indicadores cruzados fictícios.</dd></div>
      <div className={s.rule}><dt>Performance</dt><dd>Python materializa agregações por agente/ano/tipo/classe e rankings, com identificação e cobertura. O navegador consulta os produtos prontos; não agrega financeiramente milhares de linhas.</dd></div>
      <div className={s.rule}><dt>Disponibilidade</dt><dd>Zero real permanece zero; N/D, não aplicável e ausência de preço não são zero presumido. Sem homologação da importação PDD, seus KPIs permanecem indisponíveis.</dd></div>
    </dl>
    <p><Link href="/investimentos/">Voltar para Investimentos e Capital</Link>. A documentação de engenharia também está em
      <code> docs/INTELIGENCIA_ECONOMICA.md</code> do repositório.</p>
  </>;
}

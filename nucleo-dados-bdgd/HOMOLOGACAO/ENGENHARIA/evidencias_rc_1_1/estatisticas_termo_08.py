"""Reproduz as estatísticas citadas no termo 08 a partir do produto versionado do Motor V2 (web/data-motor-v2).

    python HOMOLOGACAO/ENGENHARIA/evidencias_rc_1_1/estatisticas_termo_08.py      (a partir de nucleo-dados-bdgd/)

Só leitura; nenhum modelo é executado."""
import collections
import glob
import json
import os

RAIZ = os.path.join(os.path.dirname(__file__), '..', '..', '..', 'web', 'data-motor-v2')
ix = json.load(open(os.path.join(RAIZ, 'indice.json'), encoding='utf-8'))
FORA = lambda o, m: o == 'consumidores' or m == 'potencia_kva'          # escopo proposto (web/src/lib/motor-v2.ts)

estados, tipos, sucessao = collections.Counter(), collections.Counter(), collections.Counter()
ext_bloq = 0
wape, origens = [], collections.Counter()
for f in sorted(glob.glob(os.path.join(RAIZ, 'distribuidoras', '*.json'))):
    d = json.load(open(f, encoding='utf-8'))
    for s in d['series']:
        estados[s['estado']] += 1
        if s['estado'] == 'SUCESSAO_SOCIETARIA': sucessao[d['dist']] += 1
        if s['modelo']: tipos[s['modelo']['tipo']] += 1
        ext_bloq += sum(1 for c, v in (s.get('cenarios_status') or {}).items() if v == 'BLOQUEADO' and c != 'Moderado')
        e = s.get('erros')
        if s['estado'] in ('PROJETADA_EXPERIMENTAL', 'PROJETADA_BASELINE') and e and e['wape'] is not None:
            wape.append(e['wape']); origens[e['origens']] += 1
wape.sort()
r = ix['resumo']
saida = {
    'combinacoes': r['universo']['combinacoes'], 'dist': r['universo']['dist'],
    'combinacoes_objetivo_metrica': len(ix['objetivos']),
    'incluidas_no_escopo_proposto': sum(1 for o in ix['objetivos'] if not FORA(o['objetivo'], o['metrica'])),
    'series_com_15_valores': r['cobertura_previsao']['com_15_valores'],
    'moderado_com_extremo_bloqueado': r['cobertura_previsao']['com_moderado_e_extremo_bloqueado'],
    'cenarios_bloqueados_indice': r['cobertura_previsao']['cenarios_extremos_bloqueados'],
    'extremos_bloqueados_nos_arquivos': ext_bloq,
    'cenarios_corrigidos': r['cobertura_previsao']['cenarios_extremos_corrigidos'],
    'series_bloqueadas_inteiras': r['cobertura_previsao']['series_bloqueadas_inteiras'],
    'fracao': r['cobertura_previsao']['fracao'], 'fracao_aplicavel': r['cobertura_previsao']['fracao_aplicavel'],
    'dist_com_projecao': r['dist_com_alguma_projecao'],
    'sucessao_registros': sum(sucessao.values()), 'sucessao_dist': len(sucessao),
    'sem_ancora_2025': estados['SEM_ANCORA_2025'],
    'modelos_por_tipo': dict(tipos), 'coeficientes': ix['coeficientes'],
    'wape_series': len(wape), 'wape_mediana': wape[len(wape) // 2], 'wape_p90': wape[int(0.9 * len(wape))],
    'wape_series_por_n_origens': dict(origens),
}
print(json.dumps(saida, ensure_ascii=False, indent=1))

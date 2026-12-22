"""Soma das diárias: mesma fonte e filtro do relatório Valores Diários."""
QUERY = """
SELECT date_trunc(%s, data)::date periodo,
       sum(valor) valor, count(*) registros
FROM logistica_html.fatos_atual
WHERE fonte = 'ocorrencias' AND data BETWEEN %s AND %s
  AND upper(descricao) SIMILAR TO '%%(DIARIA|DIÁRIA)%%'
GROUP BY 1 ORDER BY 1
"""


def consultar_diarias(banco, start, end, mode):
    granularity = {'corrente': 'month', 'mes': 'month',
                   'semana': 'week', 'dia': 'day', 'ano': 'year'}[mode]
    if start > end:
        return {}
    with banco() as connection:
        rows = connection.execute(QUERY, (granularity, start, end)).fetchall()
    return {row['periodo']: row for row in rows}


def metrica_diarias(row):
    amount = row.get('valor') if row else None
    return {
        'id': 'diarias', 'nome': 'Diárias', 'meta': None,
        'unidade': 'R$', 'decimais': 2,
        'valor': float(amount) if amount is not None else None,
        'registros': int(row['registros']) if row else 0,
        'desvio': None, 'cor': 'cinza', 'direcao': None,
        'situacao': 'Valor total no período' if row else 'Sem lançamentos no período',
        'formula': 'Soma de valor da fonte ocorrencias, cuja descrição contém '
                   'DIARIA ou DIÁRIA, pela data da ocorrência. Mesmo filtro '
                   'do relatório Valores Diários; soma do mês, semana ou dia '
                   'selecionado, limitada a D−1.'
    }

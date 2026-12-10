"""Percentual de OCs com complemento: leitura, sem média de percentuais diários."""
from datetime import date

QUERY = """
WITH cargas AS (
    SELECT DISTINCT date_trunc(%s, data)::date periodo, unidade, oc
    FROM logistica_html.fatos_atual
    WHERE fonte = 'cargas' AND data BETWEEN %s AND %s
      AND NULLIF(trim(oc), '') IS NOT NULL
), complementos AS (
    SELECT date_trunc(%s, data)::date periodo, unidade, oc,
           sum(frete_total) valor
    FROM logistica_html.fatos_atual
    WHERE fonte = 'diferenca_frete' AND data BETWEEN %s AND %s
    GROUP BY 1, 2, 3
)
SELECT c.periodo, count(*) total_ocs,
       count(*) FILTER (WHERE cp.valor > 0) ocs_com_complemento
FROM cargas c
LEFT JOIN complementos cp USING (periodo, unidade, oc)
GROUP BY c.periodo ORDER BY c.periodo
"""


def consultar_complementos(banco, start, end, mode):
    granularity = {'corrente': 'month', 'mes': 'month',
                   'semana': 'week', 'dia': 'day'}[mode]
    start = max(start, date(2026, 1, 1))
    if start > end:
        return {}
    with banco() as connection:
        rows = connection.execute(QUERY, (granularity, start, end,
                                         granularity, start, end)).fetchall()
    return {row['periodo']: row for row in rows}


def metrica_complemento(row):
    total = int(row['total_ocs']) if row else 0
    count = int(row['ocs_com_complemento']) if row else 0
    return {
        'id': 'ocs_complemento', 'nome': 'OCs com complemento de rota',
        'meta': None, 'unidade': '%', 'decimais': 2,
        'valor': 100 * count / total if total else None,
        'total_ocs': total, 'ocs_com_complemento': count,
        'desvio': None, 'cor': 'cinza', 'direcao': None,
        'situacao': 'Sem meta definida' if total else 'Sem OCs no período',
        'formula': 'OCs distintas (unidade + OC) com soma do complemento de rota '
                   'positiva / todas as OCs distintas do período × 100. '
                   'Complemento: frete_total da fonte diferenca_frete. '
                   'Mesma janela de datas nas duas fontes; dados a partir de 2026.'
    }

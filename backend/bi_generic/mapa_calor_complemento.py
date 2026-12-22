"""Desvios de Roteirização: OCs com ocupação ou complemento positivo, uma vez por OC."""
from datetime import date
from decimal import Decimal

QUERY = """
WITH cargas AS (
    SELECT DISTINCT date_trunc(%s, data)::date periodo, unidade, oc
    FROM logistica_html.fatos_atual
    WHERE fonte = 'cargas' AND data BETWEEN %s AND %s
      AND NULLIF(trim(oc), '') IS NOT NULL
), desvios AS (
    SELECT DISTINCT date_trunc(%s, data)::date periodo, unidade, oc
    FROM logistica_html.fatos_atual
    WHERE fonte = 'diferenca_frete' AND data BETWEEN %s AND %s
      AND (frete > 0 OR frete_total > 0)
)
SELECT c.periodo, count(*) total_ocs,
       count(*) FILTER (WHERE cp.oc IS NOT NULL) ocs_com_complemento
FROM cargas c
LEFT JOIN desvios cp USING (periodo, unidade, oc)
GROUP BY c.periodo ORDER BY c.periodo
"""


def consultar_complementos(banco, start, end, mode):
    granularity = {'corrente': 'month', 'mes': 'month',
                   'semana': 'week', 'dia': 'day', 'ano': 'year'}[mode]
    start = max(start, date(2026, 1, 1))
    if start > end:
        return {}
    with banco() as connection:
        rows = connection.execute(QUERY, (granularity, start, end,
                                         granularity, start, end)).fetchall()
    return {row['periodo']: row for row in rows}


def metrica_complemento(row, _grade=None):
    total = int(row['total_ocs']) if row else 0
    count = int(row['ocs_com_complemento']) if row else 0
    value = Decimal(100) * count / total if total else None
    delta = value - Decimal(50) if value is not None else None
    adverse = -delta if delta is not None else None
    color, label = (('sem-dados', 'Sem OCs no período') if adverse is None else
                    ('verde', 'Meta atingida') if adverse <= 0 else
                    ('amarelo', 'Até 1 p.p. abaixo') if adverse <= 1 else
                    ('laranja', 'De 1 a menos de 3 p.p. abaixo') if adverse < 3 else
                    ('vermelho', '3 p.p. ou mais abaixo'))
    status = {'valor': float(value) if value is not None else None,
              'desvio': float(delta) if delta is not None else None,
              'desvio_unidade': 'p.p.', 'direcao': 'maior',
              'cor': color, 'situacao': label}
    return {
        'id': 'ocs_complemento', 'nome': 'Desvios de Roteirização',
        'meta': 50, 'unidade': '%', 'decimais': 2,
        'total_ocs': total, 'ocs_com_complemento': count,
        **status,
        'formula': 'OCs distintas (unidade + OC) com pelo menos um lançamento '
                   'positivo de ocupação (frete) OU complemento de rota '
                   '(frete_total), na fonte diferenca_frete, divididas por todas '
                   'as OCs distintas da fonte cargas no período × 100. '
                   'A mesma OC conta uma única vez, mesmo com ambos os desvios '
                   'ou vários lançamentos. Negativos não anulam positivos. '
                   'Diárias não entram. Mesma janela de datas nas duas fontes; '
                   'dados a partir de 2026. Meta: 50%; quanto maior, melhor. '
                   'Distância da meta e faixas em pontos percentuais.'
    }

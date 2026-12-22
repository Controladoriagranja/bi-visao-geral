"""Meta de aves/dia: mesma seleção de dias e turnos do calendário PCP.

Espelha productivityTargets.grade, em BI-PCP/assets/js/pcp-cirurgico.js.
Não altera realizado, calendário nem as metas dos outros indicadores.
"""
from datetime import timedelta
from math import isfinite


def _company(value):
    text = str(value or '').strip().upper()
    if text in ('10', 'AVENOVA', 'AVE NOVA', 'AVE'):
        return '10'
    if text in ('111', 'REAL', 'REAL ALIMENTOS', 'RA'):
        return '111'
    return None


def _heads(rows, company, shifts=False):
    sections = {}
    for row in rows:
        if _company(row.get('empresa')) != company:
            continue
        if not shifts and row.get('descricao') != 'Cabeças':
            continue
        section = row.get('secao')
        if section not in ('Abate - Total', 'Recepção de Aves Vivas'):
            continue
        value = row.get('quantidade')
        if value is None or not isfinite(float(value)):
            continue
        turn = str(row.get('turno_codigo')) if shifts else ''
        if shifts and turn not in ('1', '2'):
            continue
        values = sections.setdefault((row['data'], turn), {})
        values[section] = max(values.get(section, float('-inf')), float(value))
    return {key: values.get('Abate - Total', values.get('Recepção de Aves Vivas'))
            for key, values in sections.items()}


def meta_media_calendario(company, period, mode, start, end, heads, shifts, targets):
    """Uma única regra parametrizada por empresa e intervalo; precisão integral.

    Abate tem prioridade sobre recepção, MAX por dia/seção/turno. Sem abate
    não soma meta. AN: só turnos positivos; apenas T1 usa a referência SAB,
    inclusive durante a semana, conforme a regra vigente do calendário.
    Uma referência obrigatória ausente invalida a meta, sem soma parcial.
    """
    first = max(start, period)
    last = (period.replace(month=12,day=31) if mode == 'ano' else period if mode == 'dia' else period + timedelta(days=6)
            if mode == 'semana' else
            (period.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1))
    last = min(end, last)
    actual = _heads(heads, company)
    days = sorted(day for (day, _), value in actual.items()
                  if first <= day <= last and value > 0)
    turns = _heads(shifts, company, True) if company == '10' else {}
    total = 0.0
    valid = bool(days)
    for day in days:
        if day.weekday() == 6:
            continue  # O calendário não possui referência de domingo.
        suffix = ('SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB')[day.weekday()]
        if company == '10':
            first_turn = turns.get((day, '1'), 0) > 0
            second_turn = turns.get((day, '2'), 0) > 0
            if not first_turn and not second_turn:
                valid = False
                break
            codes = ['PROD_AN_T' + turn + '_' + ('SAB' if first_turn and not second_turn and turn == '1' else suffix)
                     for turn, positive in [('1', first_turn), ('2', second_turn)] if positive]
        else:
            codes = ['PROD_RA_' + suffix]
        for code in codes:
            value = targets.get((str(day.replace(day=1)), code))
            if value is None or not isfinite(float(value)) or float(value) < 0:
                valid = False
                break
            total += float(value)
        if not valid:
            break
    total = total if valid else None
    return {'meta_total': total, 'dias_produzidos': len(days),
            'datas_produzidas': [day.isoformat() for day in days],
            'meta_media': total / len(days) if total is not None and days else None}

"""Samenvatting van de toetsing natte depositie (data/result.json uit toetsing.spec.ts).

Gebruik (vanuit app/): python3 -I scripts/toetsing-lml/analyse_lml.py [pad/naar/result.json]
"""
import json, math, os, sys
from collections import defaultdict

f = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'result.json')
R = json.load(open(f))
TAUS = list(dict.fromkeys(r.get('tau') for r in R))
if len(TAUS) > 1:  # meerdere aanvultijden (LML_TAU): tabellen voor de eerste
    print(f'aanvultijden {TAUS}; hieronder tau = {TAUS[0]} uur\n')
    R = [r for r in R if r.get('tau') == TAUS[0]]
HS = sorted({r['h'] for r in R})
SO_YEARS = {2021, 2022}  # SO4 ligt vanaf 2023 meestal onder de detectiegrens


def pearson(a, b):
    n = len(a); ma = sum(a) / n; mb = sum(b) / n
    sa = math.sqrt(sum((x - ma) ** 2 for x in a)); sb = math.sqrt(sum((y - mb) ** 2 for y in b))
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (sa * sb) if sa and sb else float('nan')


def ratio(h, mk, ok, years=None):
    rs = [r for r in R if r['h'] == h and (years is None or r['y'] in years)]
    o = sum(r['meas'][ok] for r in rs)
    return sum(sum(r['mod'][k] for k in mk) for r in rs) / o if o else float('nan')


HN = ['HNO3'] if any('HNO3' in r['mod'] for r in R) else []
groups = {'NHx': (['NH3', 'NH4'], 'NHx', None), 'NOy zonder HNO3': (['NO2', 'NO3'], 'NOy', None), 'NOy': (['NO2', 'NO3'] + HN, 'NOy', None), 'SOx 21-22': (['SO2', 'SO4'], 'SOx', SO_YEARS)}
print(f'{len({(r["stn"], r["y"]) for r in R})} station-jaren\n')
print('model / meting (som over stations en jaren)')
print('h (m)  ' + '  '.join(f'{g:>15}' for g in groups) + '   N totaal')
tab = {}
for h in HS:
    vals = [ratio(h, *groups[g]) for g in groups]
    rs = [r for r in R if r['h'] == h]
    nt = sum(r['mod']['NH3'] + r['mod']['NH4'] + r['mod']['NO2'] + r['mod']['NO3'] + sum(r['mod'][k] for k in HN) for r in rs) / sum(r['meas']['NHx'] + r['meas']['NOy'] for r in rs)
    tab[h] = vals + [nt]
    print(f'{h:5}  ' + '  '.join(f'{v:15.2f}' for v in vals) + f'   {nt:8.2f}')

print('\nbeste h (lineair geïnterpoleerd, model/meting = 1):')
for j, g in enumerate(list(groups) + ['N totaal']):
    best = None
    for h0, h1 in zip(HS, HS[1:]):
        a, b = tab[h0][j], tab[h1][j]
        if (a - 1) * (b - 1) <= 0 and a != b:
            best = h0 + (1 - a) * (h1 - h0) / (b - a)
    print(f'  {g:15} {"%.0f m" % best if best else "buiten bereik"}')

hd = max((r['h'] for r in R if r['perPeriod']), default=None)
print(f'\nper station en jaar (h = {hd} m), mol/ha over de gemeten perioden')
print('station          jaar  dekking  NHx meting  model   NOy meting  model   NH3 CAMS  NH3 LML')
for r in R:
    if r['h'] != hd:
        continue
    m = r['mod']; lml = f"{r['lmlNH3']:7.1f}" if r['lmlNH3'] is not None else '      –'
    print(f"{r['name'][:15]:15} {r['y']}  {r['cov']:7.2f}  {r['meas']['NHx']:10.0f}  {m['NH3'] + m['NH4']:5.0f}   {r['meas']['NOy']:10.0f}  {m['NO2'] + m['NO3'] + sum(m[k] for k in HN):5.0f}   {r['camsNH3']:8.1f}  {lml}")

rs = [r for r in R if r['h'] == hd]
print('\ncorrelatie station-jaren: NHx r = %.2f, NOy r = %.2f' % (
    pearson([r['meas']['NHx'] for r in rs], [r['mod']['NH3'] + r['mod']['NH4'] for r in rs]),
    pearson([r['meas']['NOy'] for r in rs], [r['mod']['NO2'] + r['mod']['NO3'] + sum(r['mod'][k] for k in HN) for r in rs])))
pp = [p for r in rs for p in r['perPeriod']]
if pp:
    print('correlatie per periode: NHx r = %.2f, NOy r = %.2f, NHx tegen alleen neerslag r = %.2f (n = %d)' % (
        pearson([p['NH4'] for p in pp], [p['mod']['NH3'] + p['mod']['NH4'] for p in pp]),
        pearson([p['NO3'] for p in pp], [p['mod']['NO2'] + p['mod']['NO3'] + sum(p['mod'].get(k, 0) for k in HN) for p in pp]),
        pearson([p['NH4'] for p in pp], [p['P'] for p in pp]), len(pp)))
    m = defaultdict(lambda: [0.0] * 4)
    for p in pp:
        x = m[int(p['b'][5:7])]
        x[0] += p['NH4']; x[1] += p['mod']['NH3'] + p['mod']['NH4']; x[2] += p['NO3']; x[3] += p['mod']['NO2'] + p['mod']['NO3'] + sum(p['mod'].get(k, 0) for k in HN)
    print('\nmodel / meting per beginmaand van de periode')
    for mo in sorted(m):
        x = m[mo]
        print(f'  {mo:2}  NHx {x[1] / x[0]:5.2f}  NOy {x[3] / x[2]:5.2f}')

lml = [r for r in R if r['lmlNH3'] is not None]
if lml:
    print('\nmet gemeten LML-NH3 in plaats van CAMS-NH3 (NHx model/meting):')
    for h in HS:
        rr = [r for r in lml if r['h'] == h]
        o = sum(r['meas']['NHx'] for r in rr)
        print(f"  h = {h:5}: CAMS {sum(r['mod']['NH3'] + r['mod']['NH4'] for r in rr) / o:.2f}   LML {sum(r['mod']['NH3lml'] + r['mod']['NH4'] for r in rr) / o:.2f}")

"""Voorbereiding toetsing natte depositie aan RIVM-regenwatermetingen (LMRe).

Haalt de vastgestelde jaarbestanden regenwater van data.rivm.nl op (als ze nog niet in de
datamap staan) en zet ze, samen met de LML-uurconcentratie NH3 (optioneel), om naar prep.json.

Gebruik (vanuit app/):
  python3 -I scripts/toetsing-lml/prep_lml.py [--jaren 2021-2025] [--data scripts/toetsing-lml/data]
                                               [--nh3 <map met NH3/{jaar}.json uit het BRP-dashboard>]
"""
import argparse, csv, datetime as dt, json, os, sys, urllib.request

URL = 'https://data.rivm.nl/data/luchtmeetnet/Vastgesteld-jaar/{y}/{y}_HC_regenwater.csv'
BRP_NH3 = os.path.expanduser('~/Library/CloudStorage/Dropbox/DeHeijCode/HTML/BRP_EmissieGewassen/v6/data/LML/data_cache')
NH3_STNS = ('NL10131', 'NL10538', 'NL10929')  # LML-NH3 op dezelfde plek als regenwater Vredepeel, Wieringerwerf, Valthermond

ap = argparse.ArgumentParser()
ap.add_argument('--jaren', default='2021-2025')
ap.add_argument('--data', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data'))
ap.add_argument('--nh3', default=BRP_NH3, help='map met NH3/{jaar}.json (alleen gelezen)')
a = ap.parse_args()
y0, _, y1 = a.jaren.partition('-')
years = range(int(y0), int(y1 or y0) + 1)
os.makedirs(a.data, exist_ok=True)


def hidx(t):
    """Uurindex in een jaar van 8760 uur (UTC, 29 februari overgeslagen), zoals hourIndex in cams.ts."""
    u = dt.datetime.fromisoformat(t).astimezone(dt.timezone.utc)
    if u.month == 2 and u.day == 29:
        return None, None
    doy = u.timetuple().tm_yday
    leap = (u.year % 4 == 0 and u.year % 100 != 0) or u.year % 400 == 0
    if leap and u.month > 2:
        doy -= 1
    return u.year, (doy - 1) * 24 + u.hour


res = {'years': list(years), 'rain': [], 'nh3': {}}
for y in years:
    f = os.path.join(a.data, f'{y}_HC_regenwater.csv')
    if not os.path.exists(f):
        print('ophalen', URL.format(y=y))
        try:
            urllib.request.urlretrieve(URL.format(y=y), f)
        except Exception as e:  # jaar nog niet vastgesteld
            print('  niet beschikbaar:', e)
            continue
    with open(f, encoding='utf-8') as fh:
        for r in csv.DictReader((l for l in fh if not l.startswith('#')), delimiter=';'):
            if r['component'] not in ('NH4', 'NO3', 'SO4', 'massa_hc'):
                continue
            res['rain'].append({'stn': r['meetlocatie_id'], 'c': r['component'], 'b': r['begindatumtijd'], 'e': r['einddatumtijd'],
                                'v': float(r['waarde']) if r['waarde'] else None, 'dl': r['kleiner_DL'] == 'TRUE', 'unit': r['eenheid']})
    nf = os.path.join(a.nh3, 'NH3', f'{y}.json')
    if not os.path.exists(nf):
        continue
    d = json.load(open(nf))
    for stn in NH3_STNS:
        arr = [None] * 8760
        for s, t, v, _u in d['records']:
            if s != stn or v is None:
                continue
            yy, i = hidx(t)
            if yy == y and i is not None and 0 <= i < 8760:
                arr[i] = v
        if any(x is not None for x in arr):
            res['nh3'][f'{stn}:{y}'] = arr

out = os.path.join(a.data, 'prep.json')
json.dump(res, open(out, 'w'))
print(out, len(res['rain']), 'regenwaterwaarden;', 'LML-NH3:', sorted(res['nh3']))

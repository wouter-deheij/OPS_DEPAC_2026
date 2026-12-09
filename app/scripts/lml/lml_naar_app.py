"""LML-uurconcentratie NH3 (Luchtmeetnet, RIVM) uit de cache van het BRP-dashboard (v6) naar de app.

De BRP-map wordt alleen gelezen. Per jaar één bestand public/lml/nh3_<jaar>.bin:
Float32, stations × 8760 uur (UTC, 29 februari overgeslagen, zoals cams.ts), NaN = geen meting.
public/lml/lml.json bevat stations (id, naam, lat, lon) en per jaar de volgorde en dekking.

Gebruik (vanuit app/):
  python3 -I scripts/lml/lml_naar_app.py [--jaren 2021-2025] [--bron <BRP v6 data/LML>] [--uit public/lml]
"""
import argparse, datetime as dt, json, math, os, struct

BRP = os.path.expanduser('~/Library/CloudStorage/Dropbox/DeHeijCode/HTML/BRP_EmissieGewassen/v6/data/LML')
N = 8760

ap = argparse.ArgumentParser()
ap.add_argument('--jaren', default='2021-2025')
ap.add_argument('--bron', default=BRP, help='BRP v6 data/LML (alleen gelezen)')
ap.add_argument('--uit', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'lml'))
a = ap.parse_args()
y0, _, y1 = a.jaren.partition('-')
jaren = range(int(y0), int(y1 or y0) + 1)
os.makedirs(a.uit, exist_ok=True)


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


meta = {m['meetlocatie_id']: m for m in json.load(open(os.path.join(a.bron, 'metadata', 'meetlocaties.json')))}
stations, per_jaar = {}, {}
for y in jaren:
    f = os.path.join(a.bron, 'data_cache', 'NH3', f'{y}.json')
    if not os.path.exists(f):
        print('geen', f)
        continue
    reeks = {}
    for s, t, v, unit in json.load(open(f))['records']:
        if v is None:
            continue
        assert unit in ('µg/m³', 'ug/m3'), unit
        yy, i = hidx(t)
        if yy == y and i is not None:
            reeks.setdefault(s, [math.nan] * N)[i] = float(v)
    ids = sorted(reeks)
    with open(os.path.join(a.uit, f'nh3_{y}.bin'), 'wb') as fh:
        for s in ids:
            fh.write(struct.pack(f'<{N}f', *reeks[s]))
    dekking = {}
    for s in ids:
        ok = [x for x in reeks[s] if not math.isnan(x)]
        dekking[s] = {'n': len(ok), 'gem': round(sum(ok) / len(ok), 3)}
        m = meta.get(s, {})
        stations[s] = {'id': s, 'naam': m.get('meetlocatie_naam', s), 'plaats': m.get('meetlocatie_plaatsnaam', ''),
                       'lat': round(float(m['breedtegraad']), 5), 'lon': round(float(m['lengtegraad']), 5)}
    per_jaar[str(y)] = {'stations': ids, 'dekking': dekking}
    print(y, {s: dekking[s]['n'] for s in ids})

json.dump({'bron': 'Luchtmeetnet (RIVM), NH3 uurwaarden µg/m³, via BRP-dashboard v6 data/LML/data_cache',
           'uren': N, 'stations': [stations[s] for s in sorted(stations)], 'jaren': per_jaar},
          open(os.path.join(a.uit, 'lml.json'), 'w'), ensure_ascii=False, indent=1)
print('klaar:', a.uit)

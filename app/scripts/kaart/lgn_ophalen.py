"""Stap 1 van de kaartlagen: LGN2025 ophalen bij WUR (mapserver.lgn.nl, open data, CC BY 4.0).

De dienst geeft standaard een gekleurd beeld, en sommige klassen delen een kleur (granen en open
stuifzand zijn allebei geel). Daarom vraagt dit script de kaart op met een eigen SLD-stijl waarin
elke LGN-code een eigen kleur krijgt: #00HHLL met HHLL = de code. Zo komen de ruwe klassecodes binnen.

Heel Nederland in tegels van 50 x 50 km, bemonsterd op 25 m (zoals OPS met LGN7 op 25 m).
Uitvoer: <cache>/lgn2025_25m_<x>_<y>.png (RD, linksboven = (x, y + 50 km)).

Gebruik (vanuit app/):
  python3 -I scripts/kaart/lgn_ophalen.py --cache <map buiten de repo>
Daarna: scripts/kaart/lgn_naar_depac.py --cache <dezelfde map>.
"""
import argparse, os, sys, time, urllib.parse, urllib.request

BASE = 'https://mapserver.lgn.nl/?map=/etc/mapserver/LGN2025.map'
X0, X1, Y0, Y1 = 0, 280_000, 300_000, 625_000  # LGN-domein in RD (m)
TEGEL = 50_000
RES = 25
UA = {'User-Agent': 'opsdepac-kaartlagen/1.0'}

# legenda LGN2025 (GetLegendGraphic van dezelfde dienst)
LEGENDA = {
    1: 'agrarisch gras', 2: 'maïs', 3: 'aardappelen', 4: 'bieten', 5: 'granen', 6: 'overige landbouwgewassen',
    8: 'glastuinbouw', 9: 'boomgaarden', 10: 'bloembollen', 11: 'loofbos', 12: 'naaldbos', 16: 'zoet water',
    17: 'zout water', 18: 'bebouwing in primair bebouwd gebied', 19: 'bebouwing in secundair bebouwd gebied',
    20: 'bos in primair bebouwd gebied', 22: 'bos in secundair bebouwd gebied', 23: 'gras in primair bebouwd gebied',
    26: 'bebouwing in buitengebied', 27: 'overig grondgebruik in buitengebied', 28: 'gras in secundair bebouwd gebied',
    29: 'zonneparken', 30: 'kwelders', 31: 'open zand in kustgebied', 32: 'duinen met lage vegetatie',
    33: 'duinen met hoge vegetatie', 34: 'duinheide', 35: 'open stuifzand en/of rivierzand', 36: 'heide',
    37: 'matig vergraste heide', 38: 'sterk vergraste heide', 39: 'hoogveen', 40: 'bos in hoogveengebied',
    41: 'overige moerasvegetatie', 42: 'rietvegetatie', 43: 'bos in moerasgebied',
    45: 'natuurlijk beheerde agrarische graslanden', 46: 'gras in het kustgebied', 47: 'overig gras',
    61: 'boomkwekerijen', 62: 'fruitkwekerijen', 251: 'hoofdinfrastructuur en spoorbaanlichamen',
    252: 'halfverharde wegen, infrastructuur langzaam verkeer en overige infrastructuur', 253: 'smalle wegen',
    321: 'struikvegetatie in hoogveengebied (laag)', 322: 'struikvegetatie in moerasgebied (laag)',
    323: 'overige struikvegetatie (laag)', 331: 'struikvegetatie in hoogveengebied (hoog)',
    332: 'struikvegetatie in moerasgebied (hoog)', 333: 'overige struikvegetatie (hoog)',
}

SLD = ('<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">'
       '<NamedLayer><Name>LGN2025</Name><UserStyle><FeatureTypeStyle><Rule><RasterSymbolizer><ColorMap type="values">'
       + ''.join(f'<ColorMapEntry color="#00{c:04x}" quantity="{c}"/>' for c in sorted(LEGENDA))
       + '</ColorMap></RasterSymbolizer></Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>')


def tegels():
    for x in range(X0, X1, TEGEL):
        for y in range(Y0, Y1, TEGEL):
            yield x, min(x + TEGEL, X1), y, min(y + TEGEL, Y1)


def naam(cache, x0, y0):
    return os.path.join(cache, f'lgn2025_{RES}m_{x0 // 1000}_{y0 // 1000}.png')


def get(url, pad, pogingen=4):
    for i in range(pogingen):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
                if not r.headers.get('Content-Type', '').startswith('image/png'):
                    raise ValueError(f'geen PNG maar {r.headers.get("Content-Type")}: {r.read(300)!r}')
                b = r.read()
            with open(pad, 'wb') as f:
                f.write(b)
            return b
        except Exception as e:  # netwerk of server even weg: opnieuw
            print(f'  poging {i + 1} mislukt: {e}', file=sys.stderr)
            time.sleep(5 * (i + 1))
    raise SystemExit(f'ophalen mislukt: {url[:200]}')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', required=True)
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True)
    for x0, x1, y0, y1 in tegels():
        pad = naam(a.cache, x0, y0)
        if os.path.exists(pad):
            continue
        q = ('&SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=LGN2025&STYLES=&CRS=EPSG:28992'
             f'&BBOX={x0},{y0},{x1},{y1}&WIDTH={(x1 - x0) // RES}&HEIGHT={(y1 - y0) // RES}&FORMAT=image/png'
             '&SLD_BODY=' + urllib.parse.quote(SLD))
        t = time.time()
        b = get(BASE + q, pad)
        print(f'tegel {x0 // 1000},{y0 // 1000} km: {len(b) / 1e6:.2f} MB in {time.time() - t:.0f} s', flush=True)

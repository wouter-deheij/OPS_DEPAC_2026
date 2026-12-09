"""Controle van de z₀-kaartlaag (en de landgebruikslaag) uit lgn_naar_depac.py.

Vier onafhankelijke controles:
  A. formule   – OPS vgl. 5.14 met handvoorbeelden, en per cel opnieuw uitgerekend met een eenvoudige
                 lus over de 100 LGN-pixels (los van de gevectoriseerde berekening);
                 z0 per DEPAC-klasse gelijk aan SURFACE in app/src/core/resist.ts, z0 per LGN-klasse
                 gelijk aan die van de DEPAC-klasse behalve de bewust afwijkende klassen;
  B. codering  – PNG-palet ↔ JSON; RD-PNG's gelijk aan de berekende cellen; z0 terug uit de
                 palet-index (zoals kaartRaster.ts) tegen de exacte z0;
  C. ligging   – voor willekeurige punten: lon/lat → RD (pyproj) → cel (exact) tegen
                 lon/lat → RD (benaderingsformules, zoals wgs84ToRd in kaartRaster.ts) → cel in de
                 RD-PNG (de route van de app); en ter informatie de Mercator-PNG van de kaart;
  D. beeld     – z0 per dominante klasse en de verdeling.

Gebruik (vanuit app/):
  python3 -I scripts/kaart/controle_z0.py --cache <map met de LGN-tegels>
"""
import argparse, json, math, os, re, sys

import numpy as np
import rasterio
from pyproj import Transformer

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HIER)
import lgn_naar_depac as L  # noqa: E402

APP = os.path.join(HIER, '..', '..')
KAART = os.path.join(APP, 'public', 'kaart')
ok_alles = True


def meld(naam, goed, tekst):
    global ok_alles
    ok_alles &= bool(goed)
    print(f'  [{"OK " if goed else "FOUT"}] {naam}: {tekst}')


def z0_van_index(i, mn, mx, n):  # zelfde formule als z0OfIndex in kaartRaster.ts
    return math.exp(math.log(mn) + ((i - 0.5) / n) * (math.log(mx) - math.log(mn)))


def wgs84_rd(lat, lon):  # zelfde formules als wgs84ToRd in kaartRaster.ts
    p, l = 0.36 * (lat - 52.1551744), 0.36 * (lon - 5.38720621)
    x = (155000 + 190094.945 * l - 11832.228 * p * l - 114.221 * p * p * l - 32.391 * l ** 3
         - 0.705 * p - 2.34 * p ** 3 * l - 0.608 * p * l ** 3 - 0.008 * l * l + 0.148 * p * p * l ** 3)
    y = (463000 + 309056.544 * p + 3638.893 * l * l + 73.077 * p * p - 157.984 * p * l * l
         + 59.788 * p ** 3 + 0.433 * l - 6.439 * p * p * l * l - 0.032 * p * l + 0.092 * l ** 4 - 0.054 * p * l ** 4)
    return x, y


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', required=True)
    ap.add_argument('--n', type=int, default=5000, help='aantal steekproefpunten')
    a = ap.parse_args()
    rng = np.random.default_rng(1)

    lgn = L.lees_lgn(a.cache)
    tel, geldig, ok, dominant, z0 = L.aggregeer(lgn)
    h, w = dominant.shape
    meta = json.load(open(os.path.join(KAART, 'lgn2025_kaart.json')))

    print('A. Formule (OPS vgl. 5.14)')
    zk = L.z0_klasse()
    cdk = (L.KAPPA / np.log(L.ZREF / zk)) ** 2
    # handvoorbeelden
    zuiver = [float(L.z0_uit_cd(c)) for c in cdk]
    meld('zuivere klasse', np.allclose(zuiver, zk, rtol=1e-12), 'z0 van een cel met één klasse = z0 van die klasse')
    half = float(L.z0_uit_cd((cdk[0] + cdk[4]) / 2))
    meld('50 % gras + 50 % loofbos', abs(half - 0.4846) < 5e-4, f'{half:.4f} m (verwacht 0,4846 m; rekenkundig 0,515, meetkundig 0,173)')
    # SURFACE in resist.ts
    ts = open(os.path.join(APP, 'src', 'core', 'resist.ts')).read()
    blok = ts[ts.index('export const SURFACE'):]
    surf = [float(x) for x in re.findall(r'z0:\s*([0-9.]+)', blok)[:9]]
    meld('z0 per klasse = SURFACE', np.allclose(surf, zk), f'resist.ts {surf}')
    anders = {k: z for k, z in L.Z0_LGN.items() if z != L.DEPAC[L.LGN_DEPAC[k]][1]}
    meld('z0 per LGN-klasse', set(anders) <= set(L.Z0_AFWIJKEND) and set(L.Z0_LGN) == set(L.LGN_DEPAC),
         f'{len(L.Z0_LGN)} klassen, {len(anders)} wijken af van hun DEPAC-klasse: '
         + ', '.join(f'{k} {z:g}' for k, z in sorted(anders.items())))
    # onafhankelijke herberekening per cel
    cel = np.argwhere(ok)
    keuze = cel[rng.choice(len(cel), size=min(3000, len(cel)), replace=False)]
    afw = []
    for r, c in keuze:
        som, n = 0.0, 0
        for code in lgn[r * L.N:(r + 1) * L.N, c * L.N:(c + 1) * L.N].ravel().tolist():
            z = L.Z0_LGN.get(code)
            if z is None:
                continue
            som += (0.4 / math.log(10.0 / z)) ** 2
            n += 1
        zz = 10.0 * math.exp(-0.4 / math.sqrt(som / n))
        afw.append(abs(zz / z0[r, c] - 1))
    meld('herberekening per cel', max(afw) < 1e-9, f'{len(afw)} cellen, grootste relatieve afwijking {max(afw):.1e}')
    zl_ = list(L.Z0_LGN.values())
    meld('bereik', min(zl_) >= meta['z0']['min'] and max(zl_) <= meta['z0']['max'],
         f'z0 {np.nanmin(z0[ok]):.4f}–{np.nanmax(z0[ok]):.3f} m binnen de schaal {meta["z0"]["min"]}–{meta["z0"]["max"]} m')

    print('B. Codering in de PNG')
    with rasterio.open(os.path.join(KAART, meta['z0']['bestand'])) as r:
        zpng = r.read(1)
        cmap = r.colormap(1)
    with rasterio.open(os.path.join(KAART, meta['landgebruik']['bestand'])) as r:
        lpng = r.read(1)
        lmap = r.colormap(1)
    pal = ['#%02x%02x%02x' % cmap[i][:3] for i in range(1, meta['z0']['n'] + 1)]
    meld('palet z0 = JSON', pal == meta['z0']['kleuren'] and len(set(pal)) == len(pal), f'{len(pal)} unieke kleuren')
    lpal = {str(i): '#%02x%02x%02x' % lmap[i][:3] for i in range(1, 10)}
    meld('palet landgebruik = JSON', lpal == meta['landgebruik']['kleuren'], '9 klassen')
    idx = L.z0_index(z0, ok)
    rd = meta['rd']
    with rasterio.open(os.path.join(KAART, rd['z0'])) as r:
        zrd = r.read(1)
    with rasterio.open(os.path.join(KAART, rd['landgebruik'])) as r:
        lrd = r.read(1)
    meld('RD-PNG = cellen', (rd['x0'], rd['y1'], rd['cel'], rd['width'], rd['height']) == (L.X0, L.Y1, L.CEL, w, h)
         and np.array_equal(zrd, idx) and np.array_equal(lrd, dominant), f'{w} × {h} cellen van {L.CEL} m, beide lagen identiek')
    terug = np.array([z0_van_index(i, meta['z0']['min'], meta['z0']['max'], meta['z0']['n']) for i in idx[ok]])
    rel = np.abs(terug / z0[ok] - 1)
    stap = math.exp(math.log(meta['z0']['max'] / meta['z0']['min']) / meta['z0']['n']) - 1
    meld('z0 terug uit de index', rel.max() <= stap / 2 + 1e-9, f'grootste afwijking {100 * rel.max():.2f} % (halve stap {100 * stap / 2:.2f} %), mediaan {100 * np.median(rel):.2f} %')

    print('C. Ligging (route van de app tegen exact)')
    naar_rd = Transformer.from_crs('EPSG:4326', 'EPSG:28992', always_xy=True)
    x, y = naar_rd.transform(5.387206, 52.155172)  # Onze Lieve Vrouwetoren Amersfoort, RD (155000, 463000)
    meld('RD-transformatie', math.hypot(x - 155000, y - 463000) < 2, f'Amersfoort → ({x:.1f}, {y:.1f}), {math.hypot(x - 155000, y - 463000):.2f} m van (155000, 463000)')
    x0, y0, x1, y1 = meta['bbox3857']
    R = 6378137.0
    pts = []
    while len(pts) < a.n:
        lon, lat = rng.uniform(3.3, 7.2), rng.uniform(50.75, 53.55)
        rx, ry = naar_rd.transform(lon, lat)
        c, r = int((rx - L.X0) // L.CEL), int((L.Y1 - ry) // L.CEL)
        if 0 <= r < h and 0 <= c < w and ok[r, c]:
            pts.append((lon, lat, r, c))
    # route van de app: benaderingsformules → cel in de RD-PNG
    rd_z = rd_l = 0
    afw_rd = []
    for lon, lat, r, c in pts:
        ax, ay = wgs84_rd(lat, lon)
        ex, ey = naar_rd.transform(lon, lat)
        afw_rd.append(math.hypot(ax - ex, ay - ey))
        ac, ar = int((ax - rd['x0']) // rd['cel']), int((rd['y1'] - ay) // rd['cel'])
        rd_z += zrd[ar, ac] == idx[r, c]
        rd_l += lrd[ar, ac] == dominant[r, c]
    n = len(pts)
    meld('benaderingsformules RD', max(afw_rd) < 2, f'gemiddeld {np.mean(afw_rd):.2f} m, hoogstens {max(afw_rd):.2f} m van pyproj')
    meld('opzoeken z0 (app)', rd_z / n > 0.99, f'{100 * rd_z / n:.2f} % van {n} punten in dezelfde z0-stap')
    meld('opzoeken landgebruik (app)', rd_l / n > 0.99, f'{100 * rd_l / n:.2f} %')
    print('  ter informatie: de Mercator-PNG van de kaart (naaste buur, pixels van ~250 m op de grond)')
    gelijk_z, gelijk_l, buur_z, afst = 0, 0, 0, []
    for lon, lat, r, c in pts:
        mx, my = R * math.radians(lon), R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
        pc, pr = int((mx - x0) / (x1 - x0) * meta['width']), int((y1 - my) / (y1 - y0) * meta['height'])
        zi, li = zpng[pr, pc], lpng[pr, pc]
        gelijk_z += zi == idx[r, c]
        gelijk_l += li == dominant[r, c]
        # anders: komt de waarde uit een buurcel (naaste buur bij 400 m-pixels)?
        if zi != idx[r, c]:
            omg = idx[max(0, r - 1):r + 2, max(0, c - 1):c + 2]
            buur_z += zi in omg
        # afstand tussen het midden van de PNG-pixel en het punt (m, op de grond)
        pmx, pmy = x0 + (pc + 0.5) * (x1 - x0) / meta['width'], y1 - (pr + 0.5) * (y1 - y0) / meta['height']
        afst.append(math.hypot(pmx - mx, pmy - my) * math.cos(math.radians(lat)))
    meld('kaartbeeld: zelfde z0-stap', gelijk_z / n > 0.6, f'{100 * gelijk_z / n:.1f} % van {n} punten; van de rest komt {100 * buur_z / max(1, n - gelijk_z):.1f} % uit een aangrenzende cel')
    meld('kaartbeeld: zelfde landgebruik', gelijk_l / n > 0.7, f'{100 * gelijk_l / n:.1f} %')
    meld('kaartbeeld: pixelafstand', max(afst) < 250, f'midden van de PNG-pixel ligt gemiddeld {np.mean(afst):.0f} m en hoogstens {max(afst):.0f} m van het punt')

    print('D. Beeld')
    for k in range(1, 10):
        m = ok & (dominant == k)
        zz = z0[m]
        print(f'  dominant {k} {L.DEPAC[k][0]:<24} {m.sum():7d} cellen  z0 P10 {np.percentile(zz, 10):.4f}  mediaan {np.median(zz):.4f}  P90 {np.percentile(zz, 90):.3f} m (klasse {L.DEPAC[k][1]} m)')
    land = ok & (dominant != 6)
    zl = z0[land]
    print(f'  land: mediaan {np.median(zl):.3f} m, gemiddelde {zl.mean():.3f} m, effectief (via ⟨Cd⟩) {float(L.z0_uit_cd(((L.KAPPA / np.log(L.ZREF / zl)) ** 2).mean())):.3f} m')
    for g in (0.03, 0.1, 0.3, 0.5):
        print(f'  aandeel landcellen met z0 > {g} m: {100 * (zl > g).mean():.1f} %')
    print('\nALLES IN ORDE' if ok_alles else '\nER ZIJN FOUTEN')
    return 0 if ok_alles else 1


if __name__ == '__main__':
    sys.exit(main())

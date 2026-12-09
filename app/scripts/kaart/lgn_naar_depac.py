"""Stap 2 van de kaartlagen: LGN2025 (25 m) → landgebruik in DEPAC-klassen en z₀ op 250 m, zoals OPS (§5.1).

Per 250 m-cel in RD (100 monsters van 25 m):
  - aandeel van elke DEPAC-klasse en de dominante klasse;
  - z₀ uit het gemiddelde van de drag-coëfficiënt (OPS vgl. 5.14):
        Cd = (κ / ln(zref / z0))²,  κ = 0,4,  zref = 10 m,   z0_cel = zref · exp(−κ / √⟨Cd⟩)
    met z0 per LGN-klasse (Z0_LGN): standaard de z0 van de DEPAC-klasse uit SURFACE in
    app/src/core/resist.ts, met voorlopige afwijkingen voor o.a. groen en wegen in bebouwd gebied.
Cellen met minder dan 50 % LGN-gegevens (buitenland) krijgen geen waarde.

De rasters worden daarna (naaste buur) omgezet naar Web Mercator (EPSG:3857) en als PNG met palet
geschreven, zodat de kaart ze als beeldlaag op de vier hoeken kan leggen. De kleur van een pixel
geeft de waarde terug (zie app/src/core/kaartRaster.ts).

Gebruik (vanuit app/):
  python3 -I scripts/kaart/lgn_naar_depac.py --cache <map met de tegels van lgn_ophalen.py>
Uitvoer: app/public/kaart/lgn2025_depac_250m.png, lgn2025_z0_250m.png (Web Mercator, voor de kaart),
lgn2025_depac_250m_rd.png, lgn2025_z0_250m_rd.png (RD, voor het opzoeken) en lgn2025_kaart.json.
"""
import argparse, json, math, os, struct, sys, zlib

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.transform import from_origin
from rasterio.warp import Resampling, calculate_default_transform, reproject

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lgn_ophalen import LEGENDA, RES, X0, X1, Y0, Y1, naam, tegels  # noqa: E402

CEL = 250
N = CEL // RES  # monsters per celzijde
UIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'kaart')

# DEPAC-klassen (app/src/core/depac.ts LAND_USES) met z0 uit SURFACE (app/src/core/resist.ts)
DEPAC = {
    1: ('grasland', 0.03, '#9bd46a'),
    2: ('akkerland', 0.1, '#f2c14e'),
    3: ('permanente teelten', 0.25, '#e07a5f'),
    4: ('naaldbos', 1.0, '#1f6f43'),
    5: ('loofbos', 1.0, '#3fa34d'),
    6: ('water', 0.0002, '#3a86ff'),
    7: ('stedelijk', 1.0, '#9aa5b1'),
    8: ('heide en overige natuur', 0.03, '#b5179e'),
    9: ('kale grond', 0.01, '#f1e3c6'),
}

# LGN2025 → DEPAC (zie docs/10_Kaartlagen_onderzoek.md, §1.2)
LGN_DEPAC = {
    1: 1, 28: 1, 45: 1, 46: 1, 47: 1,                       # grasland (agrarisch, natuurlijk beheerd, kust, overig, secundair bebouwd)
    2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 10: 2,                    # akkerbouw en bloembollen
    9: 3, 61: 3, 62: 3,                                     # boomgaarden, boom- en fruitkwekerijen
    12: 4,                                                  # naaldbos
    11: 5, 22: 5, 40: 5, 43: 5, 331: 5, 332: 5, 333: 5,     # loofbos, bos in bebouwd/hoogveen/moeras, hoge struiken
    16: 6, 17: 6,                                           # zoet en zout water
    8: 7, 18: 7, 19: 7, 20: 7, 23: 7, 26: 7, 251: 7, 252: 7, 253: 7,  # bebouwing, kassen, groen in dicht bebouwd gebied, wegen
    27: 8, 29: 8, 30: 8, 32: 8, 33: 8, 34: 8, 36: 8, 37: 8, 38: 8, 39: 8, 41: 8, 42: 8,
    321: 8, 322: 8, 323: 8,                                 # heide, duin, kwelder, hoogveen, moeras, riet, lage struiken, overig
    31: 9, 35: 9,                                           # open zand (kust, stuifzand, rivierzand)
}
assert set(LGN_DEPAC) == set(LEGENDA), set(LEGENDA) ^ set(LGN_DEPAC)

# z0 (m) per LGN-klasse. Standaard de z0 van de DEPAC-klasse; afwijkend waar de DEPAC-klasse
# de ruwheid slecht beschrijft (vooral groen en wegen in bebouwd gebied). VOORLOPIGE AANNAMEN,
# te vervangen door de tabel van HYDRA/Verkaik (2001), zie docs/10_Kaartlagen_onderzoek.md.
Z0_AFWIJKEND = {
    23: 0.03,                       # gras in primair bebouwd gebied
    251: 0.03, 252: 0.03, 253: 0.03,  # hoofdinfrastructuur en spoor, halfverharde en smalle wegen
    18: 1.5,                        # bebouwing in primair bebouwd gebied (dichte bebouwing)
    19: 1.0,                        # bebouwing in secundair bebouwd gebied
    26: 0.5,                        # bebouwing in buitengebied (erven, verspreid)
    8: 0.5,                         # glastuinbouw
    29: 0.1, 27: 0.1,               # zonneparken, overig open terrein buitengebied
    331: 0.5, 332: 0.5, 333: 0.5,   # hoge struiken
    321: 0.1, 322: 0.1, 323: 0.1,   # lage struiken
    33: 0.25,                       # duinen met hoge vegetatie
    42: 0.1,                        # riet
}
Z0_LGN = {k: Z0_AFWIJKEND.get(k, DEPAC[v][1]) for k, v in LGN_DEPAC.items()}

KAPPA, ZREF = 0.4, 10.0
Z0_MIN, Z0_MAX, Z0_N = 1e-4, 2.0, 250
# viridis-achtige kleurschaal (ankerpunten)
VIRIDIS = ['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725']


def hex2rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def ramp(n):
    a = np.array([hex2rgb(h) for h in VIRIDIS], float)
    t = np.linspace(0, len(a) - 1, n)
    i = np.minimum(t.astype(int), len(a) - 2)
    f = (t - i)[:, None]
    out, gezien = [], set()
    for row in a[i] * (1 - f) + a[i + 1] * f:
        c = [int(round(v)) for v in row]
        while tuple(c) in gezien:  # elke stap een eigen kleur, zodat de kaart de waarde teruggeeft
            c[2] = c[2] + 1 if c[2] < 255 else c[2] - 2
        gezien.add(tuple(c))
        out.append(tuple(c))
    return out


def schrijf_png(pad, idx, palet):
    """PNG met palet; index 0 = doorzichtig (geen gegevens)."""
    h, w = idx.shape
    plte = b''.join(struct.pack('BBB', *c) for c in palet)
    trns = bytes([0] + [255] * (len(palet) - 1))
    rauw = b''.join(b'\x00' + idx[r].astype(np.uint8).tobytes() for r in range(h))

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    with open(pad, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 3, 0, 0, 0))
                + chunk(b'PLTE', plte) + chunk(b'tRNS', trns) + chunk(b'IDAT', zlib.compress(rauw, 9)) + chunk(b'IEND', b''))


def lees_lgn(cache):
    """LGN-codes op 25 m voor het hele domein (rij 0 = noord); 0 = geen gegevens."""
    W, H = (X1 - X0) // RES, (Y1 - Y0) // RES
    lgn = np.zeros((H, W), np.uint16)  # rij 0 = noord (Y1)
    for x0, x1, y0, y1 in tegels():
        with rasterio.open(naam(cache, x0, y0)) as r:
            b = r.read()
        rgb = b[:3].astype(np.uint16)
        code = (rgb[1] << 8) | rgb[2]
        code[(rgb[0] != 0)] = 0  # wit en andere kleuren = geen gegevens
        if b.shape[0] == 4:
            code[b[3] == 0] = 0
        r0, c0 = (Y1 - y1) // RES, (x0 - X0) // RES
        lgn[r0:r0 + code.shape[0], c0:c0 + code.shape[1]] = code
    return lgn


def z0_klasse():
    """z0 (m) per DEPAC-klasse 1..9"""
    return np.array([DEPAC[k][1] for k in range(1, 10)])


def z0_uit_cd(cd_gem):
    """OPS vgl. 5.14 terugrekenen: z0 = zref · exp(−κ/√⟨Cd⟩)"""
    return ZREF * np.exp(-KAPPA / np.sqrt(cd_gem))


def aggregeer(lgn):
    """Per 250 m-cel: telling per DEPAC-klasse (9, h, w), geldig-masker, dominante klasse en z0 (m)."""
    H, W = lgn.shape
    onbekend = sorted(set(np.unique(lgn).tolist()) - set(LEGENDA) - {0})
    if onbekend:
        print('let op: onbekende codes (als geen gegevens behandeld):', onbekend)
    lut = np.zeros(1024, np.uint8)
    for k, v in LGN_DEPAC.items():
        lut[k] = v
    dep = lut[lgn]

    h, w = H // N, W // N
    blok = dep[:h * N, :w * N].reshape(h, N, w, N)
    tel = np.stack([(blok == k).sum(axis=(1, 3)) for k in range(1, 10)])  # (9, h, w)
    geldig = tel.sum(0)
    ok = geldig >= N * N / 2
    dominant = np.where(ok, tel.argmax(0) + 1, 0).astype(np.uint8)
    # z0 per LGN-pixel → Cd per pixel → gemiddelde Cd per cel (OPS vgl. 5.14)
    cd_lut = np.zeros(1024)
    for k, z in Z0_LGN.items():
        cd_lut[k] = (KAPPA / math.log(ZREF / z)) ** 2
    cd_som = cd_lut[lgn[:h * N, :w * N]].reshape(h, N, w, N).sum(axis=(1, 3))  # geen gegevens telt als 0
    cd_gem = np.where(ok, cd_som / np.maximum(geldig, 1), np.nan)
    z0 = z0_uit_cd(cd_gem)
    return tel, geldig, ok, dominant, z0


def z0_index(z0, ok):
    """z0 → palet-index 1..Z0_N (logaritmisch), 0 = geen gegevens"""
    lz = (np.log(np.clip(z0, Z0_MIN, Z0_MAX)) - math.log(Z0_MIN)) / (math.log(Z0_MAX) - math.log(Z0_MIN))
    return np.where(ok, np.clip((lz * Z0_N).astype(int) + 1, 1, Z0_N), 0).astype(np.uint8)


def doelraster(w, h):
    """RD-raster van de cellen en het Web Mercator-doelraster (transform, breedte, hoogte)"""
    rd, wm = CRS.from_epsg(28992), CRS.from_epsg(3857)
    src_t = from_origin(X0, Y1, CEL, CEL)
    dst_t, dw, dh = calculate_default_transform(rd, wm, w, h, X0, Y1 - h * CEL, X0 + w * CEL, Y1, resolution=400)
    return rd, wm, src_t, dst_t, dw, dh


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', required=True)
    a = ap.parse_args()
    tel, geldig, ok, dominant, z0 = aggregeer(lees_lgn(a.cache))
    h, w = dominant.shape
    z0_idx = z0_index(z0, ok)

    # statistiek over Nederland (cellen met gegevens), te vergelijken met OPS tabel 5.1
    frac = tel[:, ok].sum(1) / geldig[ok].sum()
    dom = np.array([(dominant == k).sum() for k in range(1, 10)]) / ok.sum()
    print(f'{ok.sum()} cellen van 250 m met gegevens')
    for k in range(1, 10):
        print(f'  {k} {DEPAC[k][0]:<24} aandeel {100 * frac[k - 1]:5.1f} %   dominant in {100 * dom[k - 1]:5.1f} % van de cellen')
    zz = z0[ok]
    print(f'  z0: mediaan {np.median(zz):.3f} m, P10 {np.percentile(zz, 10):.4f} m, P90 {np.percentile(zz, 90):.3f} m')

    # naar Web Mercator (naaste buur)
    rd, wm, src_t, dst_t, dw, dh = doelraster(w, h)

    def warp(arr):
        out = np.zeros((dh, dw), np.uint8)
        reproject(arr, out, src_transform=src_t, src_crs=rd, dst_transform=dst_t, dst_crs=wm,
                  resampling=Resampling.nearest, src_nodata=0, dst_nodata=0)
        return out
    dom_wm, z0_wm = warp(dominant), warp(z0_idx)
    bx0, by1 = dst_t.c, dst_t.f
    bx1, by0 = bx0 + dw * dst_t.a, by1 + dh * dst_t.e
    R = 6378137.0

    def ll(x, y):
        return [round(math.degrees(x / R), 6), round(math.degrees(2 * math.atan(math.exp(y / R)) - math.pi / 2), 6)]

    os.makedirs(UIT, exist_ok=True)
    pal_lu = [(0, 0, 0)] + [hex2rgb(DEPAC[k][2]) for k in range(1, 10)]
    pal_z0 = [(0, 0, 0)] + ramp(Z0_N)
    schrijf_png(os.path.join(UIT, 'lgn2025_depac_250m.png'), dom_wm, pal_lu)
    schrijf_png(os.path.join(UIT, 'lgn2025_z0_250m.png'), z0_wm, pal_z0)
    # dezelfde cellen in het RD-raster zelf, om de waarde op een locatie exact op te zoeken
    schrijf_png(os.path.join(UIT, 'lgn2025_depac_250m_rd.png'), dominant, pal_lu)
    schrijf_png(os.path.join(UIT, 'lgn2025_z0_250m_rd.png'), z0_idx, pal_z0)
    meta = {
        'bron': 'LGN2025, Wageningen Environmental Research (mapserver.lgn.nl), bemonsterd op 25 m; bewerking: lgn_naar_depac.py',
        'licentie': 'CC BY 4.0',
        'cel': CEL,
        'bbox3857': [round(bx0, 2), round(by0, 2), round(bx1, 2), round(by1, 2)],
        'width': int(dw), 'height': int(dh),
        'hoeken': [ll(bx0, by1), ll(bx1, by1), ll(bx1, by0), ll(bx0, by0)],
        # RD-raster (EPSG:28992): kolom = (x − x0) / cel, rij = (y1 − y) / cel
        'rd': {'x0': X0, 'y1': Y1, 'cel': CEL, 'width': int(w), 'height': int(h),
               'landgebruik': 'lgn2025_depac_250m_rd.png', 'z0': 'lgn2025_z0_250m_rd.png'},
        'landgebruik': {
            'bestand': 'lgn2025_depac_250m.png',
            'kleuren': {str(k): DEPAC[k][2] for k in range(1, 10)},
            'aandeel': {str(k): round(float(frac[k - 1]), 4) for k in range(1, 10)},
        },
        'z0': {'bestand': 'lgn2025_z0_250m.png', 'min': Z0_MIN, 'max': Z0_MAX, 'n': Z0_N,
               'kleuren': ['#%02x%02x%02x' % c for c in pal_z0[1:]]},
    }
    json.dump(meta, open(os.path.join(UIT, 'lgn2025_kaart.json'), 'w'), ensure_ascii=False, indent=1)
    for f in ('lgn2025_depac_250m.png', 'lgn2025_z0_250m.png', 'lgn2025_depac_250m_rd.png',
              'lgn2025_z0_250m_rd.png', 'lgn2025_kaart.json'):
        print(f'{f}: {os.path.getsize(os.path.join(UIT, f)) / 1e3:.0f} kB')


if __name__ == '__main__':
    main()

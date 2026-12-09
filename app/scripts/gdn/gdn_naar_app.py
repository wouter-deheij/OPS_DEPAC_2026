"""GDN-kaarten van RIVM (totale depositie NHx en NOy, droog + nat, 1 × 1 km, mol N/ha/jaar) → app.

Leest de ESRI-ASCII-rasters (depo_<comp>_<jaar>/*.asc) uit een bronmap. Standaard is dat de map van
BRP_EmissieGewassen/v6; die wordt alleen gelezen, nooit aangepast.

Uitvoer in app/public/gdn/:
  - <comp>_<jaar>.bin: Uint16 little-endian, rij 0 = noord, waarde = mol N/ha/jaar afgerond op 1;
    65535 = geen gegevens. Alle rasters hebben hetzelfde RD-raster (zie gdn.json).
  - gdn.json: raster (x0, y1, cel, breedte, hoogte), jaren per component, soort per jaar
    (feitelijk of raming) en statistiek per laag.

Gebruik (vanuit app/):
  python3 -I scripts/gdn/gdn_naar_app.py [--bron <map met depo_nhx_2011, ...>]
"""
import argparse, glob, json, os, re

import numpy as np

HIER = os.path.dirname(os.path.abspath(__file__))
UIT = os.path.join(HIER, '..', '..', 'public', 'gdn')
BRON = os.path.expanduser('~/Library/CloudStorage/Dropbox/DeHeijCode/HTML/BRP_EmissieGewassen/v6/data/depositie_RIVM')
GEEN = 65535
# standaardraster (RD), gelijk aan de meeste GDN-jaren en precies 4 × het 250 m-raster van tabblad Kaart
RASTER = {'x0': 0.0, 'y1': 625000.0, 'cel': 1000.0, 'breedte': 280, 'hoogte': 325}


def lees_asc(pad):
    kop = {}
    with open(pad) as f:
        for _ in range(6):
            k, v = f.readline().split()
            kop[k.upper()] = float(v)
        data = np.loadtxt(f, dtype=np.float64)
    assert data.shape == (int(kop['NROWS']), int(kop['NCOLS'])), (pad, data.shape)
    return kop, data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--bron', default=BRON)
    args = ap.parse_args()
    os.makedirs(UIT, exist_ok=True)

    lagen = {'nhx': {}, 'noy': {}}
    for comp in ('nhx', 'noy'):
        for d in sorted(glob.glob(os.path.join(args.bron, f'depo_{comp}_*'))):
            m = re.search(r'_(\d{4})$', d)
            asc = glob.glob(os.path.join(d, '*.asc'))
            if not m or len(asc) != 1:
                continue
            jaar = int(m.group(1))
            kop, data = lees_asc(asc[0])
            # sommige jaren (NOy 2011–2022) hebben een kleiner raster: plaats ze in het standaardraster
            assert kop['CELLSIZE'] == RASTER['cel'], asc[0]
            c0 = int(round((kop['XLLCORNER'] - RASTER['x0']) / RASTER['cel']))
            r0 = int(round((RASTER['y1'] - (kop['YLLCORNER'] + kop['NROWS'] * kop['CELLSIZE'])) / RASTER['cel']))
            assert c0 >= 0 and r0 >= 0 and c0 + data.shape[1] <= RASTER['breedte'] and r0 + data.shape[0] <= RASTER['hoogte'], asc[0]
            vol = np.full((RASTER['hoogte'], RASTER['breedte']), kop['NODATA_VALUE'])
            vol[r0:r0 + data.shape[0], c0:c0 + data.shape[1]] = data
            data = vol
            geldig = data > kop['NODATA_VALUE'] / 2
            # negatieve waarden (komen in GDN niet voor, maar voor de zekerheid) → 0
            v = np.where(geldig, np.clip(np.rint(data), 0, GEEN - 1), GEEN).astype('<u2')
            v.tofile(os.path.join(UIT, f'{comp}_{jaar}.bin'))
            w = data[geldig]
            # ERL-bestanden zijn ramingen (vaststaand beleid, meerjarige meteo); de rest is feitelijk
            raming = 'ERL' in os.path.basename(asc[0]).upper()
            lagen[comp][str(jaar)] = {
                'bron': os.path.basename(asc[0]), 'raming': raming, 'n': int(geldig.sum()),
                'gem': round(float(w.mean()), 1), 'p5': round(float(np.percentile(w, 5)), 1),
                'p95': round(float(np.percentile(w, 95)), 1), 'max': round(float(w.max()), 1),
            }
            print(f'{comp} {jaar}: {geldig.sum()} cellen, gemiddeld {w.mean():.0f} mol/ha/jaar{" (raming)" if raming else ""}')

    meta = {
        'bron': 'RIVM, GDN-kaarten (Grootschalige Depositie Nederland), totale depositie droog + nat, OPS-pro',
        'eenheid': 'mol N/ha/jaar', 'geen': GEEN, 'raster': RASTER, 'lagen': lagen,
    }
    with open(os.path.join(UIT, 'gdn.json'), 'w') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()

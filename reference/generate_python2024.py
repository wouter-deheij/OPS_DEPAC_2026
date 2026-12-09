"""
Referentie-uitkomsten van de Python-vertaling uit 2024 (DEPAC_2024/Functions.py, alleen-lezen).

Draait de Python-functies op een raster van invoer en schrijft de uitkomsten (of de foutmelding)
naar app/src/core/__golden__/python2024.json. De test app/src/core/__tests__/python2024.test.ts
vergelijkt die met de TypeScript-port van de Fortran (OPS m_depac.f90).

Gebruik (vanuit de projectmap):
    python3 -B reference/generate_python2024.py   (vereist numpy)
"""
import contextlib
import io
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "DEPAC_2024"))

with contextlib.redirect_stdout(io.StringIO()):
    import Functions as F  # noqa: E402


def num(x):
    if x is None:
        return None
    x = float(x)
    return x if math.isfinite(x) else None


def call(fn, *a):
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            return {"ok": True, "v": fn(*a)}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "err": f"{type(e).__name__}: {e}"}


out = {"lai": [], "gw": [], "gsoil": [], "gstom": [], "comp": [], "par": []}

# rc_lai: alle landgebruiken, elke 5e dag, lat 52
for lu in range(1, 10):
    for d in range(1, 366, 5):
        r = call(F.rc_lai, d, 52.0, lu)
        out["lai"].append({"lu": lu, "d": d, **({"lai": num(r["v"][0]), "sai": num(r["v"][1])} if r["ok"] else {"err": r["err"]})})

# rc_gw: componenten
for comp in ["NH3", "SO2", "NO2", "NO", "O3"]:
    for (t, rh, nwet, sai) in [(12, 70, 0, 3.0), (12, 90, 1, 3.0), (-10, 90, 1, 1.0), (15, 85, 0, 3.0)]:
        r = call(F.rc_gw, comp, 2, t, rh, nwet, sai)
        out["gw"].append({"comp": comp, "t": t, "rh": rh, "nwet": nwet, "sai": sai, **({"gw": num(r["v"])} if r["ok"] else {"err": r["err"]})})

# rc_gsoil_eff: NH3/SO2/NO2/O3/NO, alle landgebruiken
for comp in ["NH3", "SO2", "NO2", "O3", "NO"]:
    diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil = F.rc_getpar(comp)
    for lu in range(1, 10):
        for (nwet, t, sai, ust) in [(0, 15, 3.5, 0.2), (1, 15, 3.5, 0.2), (0, -5, 3.5, 0.2), (0, 15, 6.0, 0.1)]:
            r = call(F.rc_gsoil_eff, lu, sai, ust, nwet, t, rsoil, rsoil_wet, rsoil_frozen)
            out["gsoil"].append({"comp": comp, "lu": lu, "nwet": nwet, "t": t, "sai": sai, "ust": ust, **({"g": num(r["v"])} if r["ok"] else {"err": r["err"]})})

# rc_gstom (NH3): verschillende stralingen en LAI
diffc = F.rc_getpar("NH3")[0]
for lu in [1, 2, 4, 5, 8]:
    for (lai, glrad, sinphi, t, rh) in [(2.0, 100, 0.8, 12, 90), (2.0, 100, 0.5, 12, 90), (3.5, 400, 0.866, 21.3, 83.7), (2.0, 200, 0.5, 15, 70)]:
        r = call(F.rc_gstom, "NH3", lu, lai, glrad, sinphi, t, rh, diffc, lai > 0, F.varglob.dO3)
        out["gstom"].append({"lu": lu, "lai": lai, "glrad": glrad, "sinphi": sinphi, "t": t, "rh": rh, **({"g": num(r["v"])} if r["ok"] else {"err": r["err"]})})

# rc_comp_point (NH3), alle landgebruiken
for lu in range(1, 10):
    r = call(F.rc_comp_point, "NH3", lu, 200, 15.0, 7.3, 8.9, 2.1, 430.0, 0.05, 0.05, 0.03, 0.13, 52.0)
    out["comp"].append({"lu": lu, **({"c": num(r["v"])} if r["ok"] else {"err": r["err"]})})

# par_dir_diff (Python gebruikt varglob.pres/pres_0 = 1013.25 hPa)
for (glrad, sinphi) in [(300, math.sin(math.pi / 3)), (1100, 1.0), (200, 0.5)]:
    r = call(F.par_dir_diff, glrad, sinphi, 1013.25, 1013.25)
    out["par"].append({"glrad": glrad, "sinphi": sinphi, **({"dir": num(r["v"][0]), "diff": num(r["v"][1])} if r["ok"] else {"err": r["err"]})})

dst = os.path.join(ROOT, "app", "src", "core", "__golden__", "python2024.json")
with open(dst, "w") as f:
    json.dump(out, f, indent=1)
print("geschreven:", dst)

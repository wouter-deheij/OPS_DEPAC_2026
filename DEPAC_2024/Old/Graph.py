
# Import de Modules die nodig zijn om de grafiek te maken.
import matplotlib.pyplot as plt
import numpy as np

# importeer alle functies die nodig zijn
from Functions import *
from variables_global import *
from m_depac import *

# Parameters voor de grafiek
temperatures = [0, 5, 10, 15, 20, 25, 30]
days_of_year = np.arange(0, 366)  # 0 tot 365 dagen
colors = ['b', 'g', 'r', 'c', 'm', 'y', 'k']

# Maak de grafiek
plt.figure(figsize=(10, 6))

for i, t in enumerate(temperatures):
    depac_values = []
    for day in days_of_year:
        rc_tot, ccomp_tot, rc_eff = depac(
            compnam, day_of_year=day, lat=lat, t=t, ust=ust, glrad=glrad, sinphi=sinphi, rh=rh,
            nwet=nwet, lu=lu, iratns=iratns, rc_tot=rc_tot,
            c_ave_prev_nh3=c_ave_prev_nh3, c_ave_prev_so2=c_ave_prev_so2,
            catm=catm, gamma_soil_water_fac=gamma_soil_water_fac,
            ra=ra, rb=rb, rc_eff=rc_eff
        )
        depac_values.append(rc_tot)  # Of een andere relevante waarde uit de output
    plt.plot(days_of_year, depac_values, color=colors[i], label=f't={t}°C')

# Labels en titel
plt.xlabel('Dag van het jaar')
plt.ylabel('DEPAC output (rc_tot)')
plt.title('DEPAC Output voor Verschillende Temperaturen')
plt.legend()
plt.grid(True)

# Toon de grafiek
plt.show()

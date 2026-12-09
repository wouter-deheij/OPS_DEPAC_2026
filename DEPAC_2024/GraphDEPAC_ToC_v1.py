# Import de Modules die nodig zijn om de grafiek te maken.
import matplotlib.pyplot as plt
import numpy as np

# Importeer alle functies en constante waarden die nodig zijn
from Functions import *
import variables_global as varglob
from m_depac import *  # Zorg ervoor dat de depac-functie correct is geïmporteerd

# Parameters voor de grafiek
concentration_ammoniak = varglob.catm # Neemt de concentratie catm over uit Variable_global.py
temperatures = [0, 5, 10, 15, 20, 25, 30]
days_of_year = np.arange(0, 366)  # 0 tot 365 dagen
colors = ['b', 'g', 'r', 'c', 'm', 'y', 'k']

# Kies de output die geplot moet worden: 1 = rc_tot, 2 = ccomp_tot, 3 = rc_eff
output_type = varglob.Output_DEPAC

# Maak de grafiek
plt.figure(figsize=(10, 6))

for i, t in enumerate(temperatures):
    depac_values = []
    for day in days_of_year:
        rc_tot, ccomp_tot, rc_eff = depac(
            varglob.compnam, day_of_year=day, lat=varglob.lat, t=t, ust=varglob.ust, glrad=varglob.glrad, sinphi=varglob.sinphi, rh=varglob.rh,
            nwet=varglob.nwet, lu=varglob.lu, iratns=varglob.iratns, rc_tot=rc_tot,
            c_ave_prev_nh3=varglob.c_ave_prev_nh3, c_ave_prev_so2=varglob.c_ave_prev_so2,
            catm=varglob.catm, gamma_soil_water_fac=varglob.gamma_soil_water_fac,
            ra=varglob.ra, rb=varglob.rb, rc_eff=rc_eff
        )
        
        # Selecteer de output op basis van output_type
        if output_type == 1:
            depac_values.append(rc_tot)
        elif output_type == 2:
            depac_values.append(ccomp_tot)
        elif output_type == 3:
            depac_values.append(rc_eff)
        else:
            raise ValueError("Ongeldige waarde voor output_type. Kies 1, 2 of 3.")

    plt.plot(days_of_year, depac_values, color=colors[i], label=f't={t}°C')

# Labels en titel aanpassen op basis van output_type
y_label = 'DEPAC output'
if output_type == 1:
    y_label = 'm_DEPAC.py output (rc_tot)'
elif output_type == 2:
    y_label = 'm_DEPAC.py output (ccomp_tot)'
elif output_type == 3:
    y_label = 'm_DEPAC.py output (rc_eff)'

plt.xlabel('Dag van het jaar (DoY)')
plt.ylabel(y_label)
plt.title(f'{y_label} @ verschillene temperaturen (Catm = {concentration_ammoniak}) & LU = {varglob.lu}')
plt.legend()
plt.grid(True)

# Toon de grafiek
plt.show()

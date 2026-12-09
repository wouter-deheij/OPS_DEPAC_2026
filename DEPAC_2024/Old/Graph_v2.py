# Import de Modules die nodig zijn om de grafiek te maken.
import matplotlib.pyplot as plt
import numpy as np

# Importeer alle functies die nodig zijn
from Functions import *
from variables_global import *
from m_depac import depac  # Zorg ervoor dat de depac-functie correct is geïmporteerd

# Parameters voor de grafiek
temperatures = [0, 5, 10, 15, 20, 25, 30]
days_of_year = np.arange(0, 366)  # 0 tot 365 dagen
colors = ['b', 'g', 'r', 'c', 'm', 'y', 'k']

# Kies de output die geplot moet worden: 1 = rc_tot, 2 = ccomp_tot, 3 = rc_eff
output_type = 1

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
    y_label = 'DEPAC output (rc_tot)'
elif output_type == 2:
    y_label = 'DEPAC output (ccomp_tot)'
elif output_type == 3:
    y_label = 'DEPAC output (rc_eff)'

plt.xlabel('Dag van het jaar')
plt.ylabel(y_label)
plt.title(f'DEPAC Output ({y_label}) voor Verschillende Temperaturen')
plt.legend()
plt.grid(True)

# Toon de grafiek
plt.show()

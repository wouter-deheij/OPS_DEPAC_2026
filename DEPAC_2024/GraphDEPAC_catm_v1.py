# Import de Modules die nodig zijn om de grafiek te maken.
import matplotlib.pyplot as plt
import numpy as np

# Importeer alle functies en constante waarden die nodig zijn
from Functions import *
from variables_global import *
from m_depac import *  # Zorg ervoor dat de depac-functie correct is geïmporteerd
from GraphTEMPERATURE_NL import average_temperature

# Keuze van de temperatuur : constant of op basis van de gemiddelde jaartemperatuur in Nederland 
# t_graph = t # Neemt de temperatuur t over uit Variable_global.py (alternatief is om de gemiddelde jaartemperatuur te gebruike)
t_graph = average_temperature(day_of_year)  # Gebruikt de gemiddelde temperatuur van het jaar GraphTEMPERATURE.py

# Parameters voor de grafiek
concentration_ammoniak = [0, 5, 10, 15, 20, 25, 30]
days_of_year = np.arange(0, 366)  # 0 tot 365 dagen
colors = ['b', 'g', 'r', 'c', 'm', 'y', 'k']

# Kies de output die geplot moet worden: 1 = rc_tot, 2 = ccomp_tot, 3 = rc_eff
output_type = Output_DEPAC

# Maak de grafiek
plt.figure(figsize=(10, 6))

for i, catm in enumerate(concentration_ammoniak):
    depac_values = []
    for day in days_of_year:
        rc_tot, ccomp_tot, rc_eff = depac(
            compnam, day_of_year=day, lat=lat, t=t_graph, ust=ust, glrad=glrad, sinphi=sinphi, rh=rh,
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

    plt.plot(days_of_year, depac_values, color=colors[i], label=f'Catm={catm}µg/m³')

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
plt.title(f'm_DEPAC.py (voor {y_label}) & verschilende concentraties & LU = {lu}')
plt.legend()
plt.grid(True)

# Toon de grafiek
plt.show()

# Importeren van de benodigde modules
import numpy as np
import matplotlib.pyplot as plt

# Importeren van de constante waarden uit het externe bestand
from variables_global import *
from m_depac import *
from GraphTEMPERATURE_NL import average_temperature

# Instellen van de constante waarden
Ra = ra  # Aerodynamic resistance (s/m)
Rb = rb  # Boundary layer resistance (s/m)

# uitzoeken of rc_tot of rc_eff gebruik moet worden in de berkening van de exchange velocity
# gebruik Rc_tot (flag1=0) of Rc_eff (flag1=1) op was van flag1 --- VERMOEDELIJK GEWOON Rc_tot gebruiken! ZIE OOK README.txt :
    # " Approach C' uses the same scheme as C (compensation point), but computes a effective total resistance Rc', 
    # such that the differential equation of approach A can be used(see rc_comp_point_rc_eff). "
flag1 = 0 

# flag2 wordt gebruikt om de flux te bepalen met  F_values = -ve_values * (Catm_values - Ccomp_tot_values) of F_values = -ve_values * (Catm_values)
# indien flag2 = 0 dan wordt F_values = -ve_values * (Catm_values - Ccomp_tot_values) gebruikt
flag2 = 0

# Keuze van de temperatuur : constant of op basis van de gemiddelde jaartemperatuur in Nederland 
# temperatures = t # Neemt de temperatuur t over uit Variable_global.py (alternatief is om de gemiddelde jaartemperatuur te gebruike)
temperatures = average_temperature(day_of_year)  # Gebruikt de gemiddelde temperatuur van het jaar GraphTEMPERATURE.py

# Definieer de variabele Catm waarden (ug/m3)
Catm_values = np.array([0, 2, 3, 4, 5, 6, 8, 10, 12, 18, 20, 25, 40, 60])

# Dagen in het jaar
days_of_year = [60,90 ,120, 180, 210, 240,270 ]

# Kleurenlijst voor de verschillende lijnen
colors = ['tab:red', 'tab:blue', 'tab:green', 'tab:orange']

# Plotten van de resultaten
fig, ax1 = plt.subplots()

# Primaire y-as (Flux_jaar)
ax1.set_xlabel('Atmosferische concentratie (ug/m³)')
ax1.set_ylabel('Depositie (Flux_jaar) uitgedrukt in kg/ha/jaar', color='tab:red')
ax1.tick_params(axis='y', labelcolor='tab:red')

# Secundaire y-as (ve)
ax2 = ax1.twinx()
ax2.set_ylabel('Exchange velocity (ve) (cm/sec)', color='tab:blue')
ax2.tick_params(axis='y', labelcolor='tab:blue')

for i, day_of_year in enumerate(days_of_year):
    # Placeholder voor de berekende waarden van Rc en Ccomp_tot
    Rc_values = []
    Ccomp_tot_values = []

    # Initialiseer rc_tot
    initial_rc_tot = 1000  # Voorbeeld initiële waarde voor rc_tot

    # Bereken Rc en Ccomp_tot voor elke waarde van Catm
    for catm in Catm_values:
        rc_tot, ccomp_tot, rc_eff = depac(
            compnam, day_of_year=day_of_year, lat=lat, t=temperatures, ust=ust, glrad=glrad,
            sinphi=sinphi, rh=rh, nwet=nwet, lu=lu, iratns=iratns,
            rc_tot=initial_rc_tot,
            c_ave_prev_nh3=c_ave_prev_nh3, c_ave_prev_so2=c_ave_prev_so2,
            catm=catm, gamma_soil_water_fac=gamma_soil_water_fac,
            ra=Ra, rb=Rb, rc_eff=rc_eff
        )
        if flag1==0: RC=rc_tot  # uitzoeken of rc_tot of rc_eff gebruik moet worden --> Rc_tot is meest logisch
        else: RC=rc_eff
        Rc_values.append(RC)    
        Ccomp_tot_values.append(ccomp_tot)

    # Zet de berekende waarden om naar numpy arrays
    Rc_values = np.array(Rc_values)
    Ccomp_tot_values = np.array(Ccomp_tot_values)

    # Bereken de stofwisselingsuitwisseling snelheid (exchange velocity (deposition or emission) v_e (m/sec)
    ve_values = 1 / (Ra + Rb + Rc_values)
    ve_cm_sec_values = ve_values * 100  # Omrekenen naar cm/sec

    # Bereken de Flux F (ug/m²/sec)
    if flag2==0: F_values = -ve_values * (Catm_values - Ccomp_tot_values)
    elif flag2==1: F_values = -ve_values * (Catm_values)
    else: print('flag2 does not have the correct value, possible options are flag2=0 or flag2=1')

    # Omrekenen naar jaarlijkse flux (kg/ha/jaar)

    F_jaar_values = F_values * 1e-9 * 1e4 * 3600 * 24 * 365

    # Plot de resultaten voor deze dag
    color = colors[i % len(colors)]
    ax1.plot(Catm_values, F_jaar_values, color=color, label=f'Dag {day_of_year}, {round(average_temperature(day_of_year))}°C')
    ax2.plot(Catm_values, ve_cm_sec_values, color=color, linestyle='--', label=f've (Dag {day_of_year}, {round(average_temperature(day_of_year))}°C)')
   
# Legenda toevoegen
ax1.legend(loc='lower left')
ax2.legend(loc='upper right')

fig.tight_layout()
plt.title(f'Flux_jaar {compnam} en ve tegen Catm voor verschillende dagen en land= {lu}')
plt.show()

# Importeren van de benodigde modules
import numpy as np
import matplotlib.pyplot as plt

# Importeren van de constante waarden uit het externe bestand
from variables_global import *
from m_depac import *

# Instellen van de constante waarden
Ra = ra  # Aerodynamic resistance (s/m) - default ra=100
Rb = rb  # Boundary layer resistance (s/m) - default rb=50

# Definieer de variabele Catm waarden (ug/m3)
Catm_values = np.array([0, 5, 10, 15, 20, 25, 30, 40, 60, 70, 80])

# Placeholder voor de berekende waarden van Rc en Ccomp_tot
Rc_values = []
Ccomp_tot_values = []

# Initialiseer rc_tot
initial_rc_tot = 1000  # Voorbeeld initiële waarde voor rc_tot

# Bereken Rc en Ccomp_tot voor elke waarde van Catm
for catm in Catm_values:
    rc_tot, ccomp_tot, rc_eff = depac(
        compnam, day_of_year=day_of_year, lat=lat, t=t, ust=ust, glrad=glrad,
        sinphi=sinphi, rh=rh, nwet=nwet, lu=lu, iratns=iratns,
        rc_tot=initial_rc_tot,
        c_ave_prev_nh3=c_ave_prev_nh3, c_ave_prev_so2=c_ave_prev_so2,
        catm=catm, gamma_soil_water_fac=gamma_soil_water_fac,
        ra=Ra, rb=Rb, rc_eff=rc_eff
    )
    Rc_values.append(rc_tot)
    Ccomp_tot_values.append(ccomp_tot)

# Zet de berekende waarden om naar numpy arrays
Rc_values = np.array(Rc_values)
Ccomp_tot_values = np.array(Ccomp_tot_values)

# Bereken de stofwisselingsuitwisseling snelheid v_e (m/sec)
ve_values = 1 / (Ra + Rb + Rc_values)
ve_cm_sec_values = ve_values * 100  # Omrekenen naar cm/sec

# Bereken de Flux F (ug/m²/sec)
F_values = -ve_values * (Catm_values - Ccomp_tot_values)

# Omrekenen naar jaarlijkse flux (kg/ha/jaar)
F_jaar_values = F_values * 1e-9 * 1e4 * 3600 * 24 * 365  # van ug/m²/sec naar kg/ha/jaar

# Plotten van de resultaten
fig, ax1 = plt.subplots()

# Primaire y-as (Flux_jaar)
color = 'tab:red'
ax1.set_xlabel('Atmosferische concentratie (ug/m³)')
ax1.set_ylabel('Depositie (Flux_jaar) uitgedrukt in kg/ha/jaar', color=color)
ax1.plot(Catm_values, F_jaar_values, color=color)
ax1.tick_params(axis='y', labelcolor=color)

# Secundaire y-as (ve)
ax2 = ax1.twinx()
color = 'tab:blue'
ax2.set_ylabel('Exchange velocity (ve) (cm/sec)', color=color)
ax2.plot(Catm_values, ve_cm_sec_values, color=color, linestyle='--')  # Lijn voor ve in cm/sec
ax2.tick_params(axis='y', labelcolor=color)

fig.tight_layout()
plt.title('Flux_jaar en ve tegen Catm')
plt.show()


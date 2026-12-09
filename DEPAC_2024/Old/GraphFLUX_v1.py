# Importeren van de benodigde modules
import numpy as np
import matplotlib.pyplot as plt

# Importeren van de constante waarden uit het externe bestand
from variables_global import *
from m_depac import *  # Zorg ervoor dat de depac-functie correct is geïmporteerd

# Definiëren van de constante waarden
Ra = ra  # Aerodynamic resistance (s/m) - default ra=100
Rb = rb  # Boundary layer resistance (s/m) - default rb=50
Rc = 10 #  Moet later geïmporteerd worden via m_depac
Ccomp_tot = 0  #  Moet later geïmporteerd worden via m_depac

# Bereken de stofwisselingsuitwisseling snelheid v_e (m/sec)
ve = 1 / (Ra + Rb + Rc)
ve_cm_sec = ve * 100  # Omrekenen naar cm/sec
print("Depositie snelheid is", ve, 'm/sec')
print("Depositie snelheid is", ve_cm_sec, 'cm/sec')

# Definieer de variabele Catm waarden (ug/m3)
Catm_values = np.array([0, 5, 10, 15, 20, 25, 30, 40, 60, 70, 80])

# Bereken de Flux F (ug/m²/sec)
F_values = -ve * (Catm_values - Ccomp_tot)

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
ax2.axhline(y=ve_cm_sec, color=color, linestyle='--')  # constante waarde voor ve in cm/sec
ax2.tick_params(axis='y', labelcolor=color)

fig.tight_layout()
plt.title('Flux_jaar en ve tegen Catm')
plt.show()


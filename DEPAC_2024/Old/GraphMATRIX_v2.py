import matplotlib.pyplot as plt
import numpy as np

# Importeer de functies en constante waarden
from Functions import *
from variables_global import *
from m_depac import *
from GraphTEMPERATURE_NL import average_temperature

# Keuze van de temperatuur : constant of op basis van de gemiddelde jaartemperatuur in Nederland 
# t_graph = t # Neemt de temperatuur t over uit Variable_global.py
t_graph = average_temperature(day_of_year)  # Gebruikt de gemiddelde temperatuur van het jaar GraphTEMPERATURE.py

# Parameters voor de grafiek
concentration_ammoniak = catm # Neemt de concentratie catm over uit Variable_global.py
temperatures = [t_graph]  # Kies een constante temperatuur, bijvoorbeeld 15°C
days_of_year = np.arange(0, 366)  # 0 tot 365 dagen

# Selecteer de temperatuur voor de huidige set grafieken
t = temperatures[0]

# Get component specific parameters
diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil = rc_getpar(compnam)

# Maak een figuur met subplots
fig, axs = plt.subplots(2, 4, figsize=(20, 10), constrained_layout=True)
axs = axs.flatten()  # Maak een 1D-array van de subplot-assen

# Bereken en plot voor elke dag van het jaar
lai_values, sai_values = [], []
gw_values, gstom_values, gsoil_eff_values = [], [], []
gc_tot_values, rc_tot_values, rc_eff_values, ccomp_tot_values = [], [], [], []

for day in days_of_year:
    # Berekeningen
    lai, sai = rc_lai(day, lat, lu)
    gw = rc_gw(compnam, iratns, t, rh, nwet, sai)
    gstom = rc_gstom(compnam, lu, lai, glrad, sinphi, t, rh, diffc, dwat, dO3)
    gsoil_eff = rc_gsoil_eff(lu, sai, ust, nwet, t, rsoil, rsoil_wet, rsoil_frozen)
    gc_tot, rc_tot = rc_rctot(gstom, gsoil_eff, gw)
    ccomp_tot = rc_comp_point(compnam, lu, day, t, concentration_ammoniak, c_ave_prev_nh3, c_ave_prev_so2, gamma_soil_water_fac, gw, gstom, gsoil_eff, gc_tot, lat)
    rc_eff = rc_comp_point_rc_eff(ccomp_tot, concentration_ammoniak, ra, rb, rc_tot)

    # Opslaan van de waarden
    lai_values.append(lai)
    sai_values.append(sai)
    gw_values.append(gw)
    gstom_values.append(gstom)
    gsoil_eff_values.append(gsoil_eff)
    gc_tot_values.append(gc_tot)
    rc_tot_values.append(rc_tot)
    rc_eff_values.append(rc_eff)
    ccomp_tot_values.append(ccomp_tot)

# Plot alle waarden
axs[0].plot(days_of_year, lai_values, label='LAI', color='b')
axs[0].set_title('LAI')
axs[0].set_xlabel('Dag van het jaar')
axs[0].set_ylabel('LAI')

axs[1].plot(days_of_year, sai_values, label='SAI', color='g')
axs[1].set_title('SAI')
axs[1].set_xlabel('Dag van het jaar')
axs[1].set_ylabel('SAI')

axs[2].plot(days_of_year, gw_values, label='gw', color='r')
axs[2].set_title('gw')
axs[2].set_xlabel('Dag van het jaar')
axs[2].set_ylabel('gw')

axs[3].plot(days_of_year, gstom_values, label='gstom', color='c')
axs[3].set_title('gstom')
axs[3].set_xlabel('Dag van het jaar')
axs[3].set_ylabel('gstom')

axs[4].plot(days_of_year, gsoil_eff_values, label='gsoil_eff', color='m')
axs[4].set_title('gsoil_eff')
axs[4].set_xlabel('Dag van het jaar')
axs[4].set_ylabel('gsoil_eff')

axs[5].plot(days_of_year, gc_tot_values, label='gc_tot', color='y')
axs[5].plot(days_of_year, rc_tot_values, label='rc_tot', color='k')
axs[5].set_title('gc_tot en rc_tot')
axs[5].set_xlabel('Dag van het jaar')
axs[5].set_ylabel('gc_tot / rc_tot')
axs[5].legend()

axs[6].plot(days_of_year, rc_eff_values, label='rc_eff', color='orange')
axs[6].set_title('rc_eff')
axs[6].set_xlabel('Dag van het jaar')
axs[6].set_ylabel('rc_eff')

axs[7].plot(days_of_year, ccomp_tot_values, label='ccomp_tot', color='purple')
axs[7].set_title('ccomp_tot')
axs[7].set_xlabel('Dag van het jaar')
axs[7].set_ylabel('ccomp_tot')

# Hoofdtitel met temperatuur en concentraties
fig.suptitle(f'Temperature average NL, Land use type: {lu}, Previous period averaged NH3: {c_ave_prev_nh3} µg/m³, Current atmospheric NH3: {concentration_ammoniak} µg/m³', fontsize=16)

# Toon de grafieken
plt.show()

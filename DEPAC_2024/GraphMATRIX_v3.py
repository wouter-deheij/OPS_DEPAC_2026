import matplotlib.pyplot as plt
import numpy as np

# Importeer de functies en constante waarden
from Functions import *
import variables_global as varglob
from m_depac import *
from GraphTEMPERATURE_NL import average_temperature

# Keuze van de temperatuur : constant of op basis van de gemiddelde jaartemperatuur in Nederland 
# t_graph = t # Neemt de temperatuur t over uit Variable_global.py
t_graph = average_temperature(varglob.day_of_year)  # Gebruikt de gemiddelde temperatuur van het jaar GraphTEMPERATURE.py

# Parameters voor de grafiek
concentration_ammoniaks = [2, 4, 8, 14]  # Atmospheric NH3 concentration array (ug/m3)
temperatures = [t_graph]  # Kies een constante temperatuur, bijvoorbeeld 15°C
days_of_year = np.arange(0, 366)  # 0 tot 365 dagen

# Selecteer de temperatuur voor de huidige set grafieken
t = temperatures[0]

# Get component specific parameters
diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil = rc_getpar(varglob.compnam)

# Maak een figuur met subplots
fig, axs = plt.subplots(2, 4, figsize=(15, 8), constrained_layout=True)
axs = axs.flatten()  # Maak een 1D-array van de subplot-assen

# Bereken en plot voor elke concentratie en dag van het jaar
for concentration_ammoniak in concentration_ammoniaks:
    lai_values, sai_values = [], []
    gw_values, gstom_values, gsoil_eff_values = [], [], []
    gc_tot_values, rc_tot_values, rc_eff_values, ccomp_tot_values = [], [], [], []

    for day in days_of_year:
        # Berekeningen
        lai, sai = rc_lai(day, varglob.lat, varglob.lu)
        gw = rc_gw(varglob.compnam, varglob.iratns, t, varglob.rh, varglob.nwet, sai)
        gstom = rc_gstom(varglob.compnam, varglob.lu, lai, varglob.glrad, varglob.sinphi, t, varglob.rh, diffc, varglob.dwat, varglob.dO3)
        gsoil_eff = rc_gsoil_eff(varglob.lu, sai, varglob.ust, varglob.nwet, t, rsoil, rsoil_wet, rsoil_frozen)
        gc_tot, rc_tot = rc_rctot(gstom, gsoil_eff, gw)
        ccomp_tot = rc_comp_point(varglob.compnam, varglob.lu, day, t, concentration_ammoniak, varglob.c_ave_prev_nh3, varglob.c_ave_prev_so2, varglob.gamma_soil_water_fac, gw, gstom, gsoil_eff, gc_tot, varglob.lat)
        rc_eff = rc_comp_point_rc_eff(ccomp_tot, concentration_ammoniak, varglob.ra, varglob.rb, rc_tot)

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
    axs[0].plot(days_of_year, lai_values, label=f'LAI (NH3={concentration_ammoniak} µg/m³)')
    axs[1].plot(days_of_year, sai_values, label=f'SAI (NH3={concentration_ammoniak} µg/m³)')
    axs[2].plot(days_of_year, gw_values, label=f'gw (NH3={concentration_ammoniak} µg/m³)')
    axs[3].plot(days_of_year, gstom_values, label=f'gstom (NH3={concentration_ammoniak} µg/m³)')
    axs[4].plot(days_of_year, gsoil_eff_values, label=f'gsoil_eff (NH3={concentration_ammoniak} µg/m³)')
    axs[5].plot(days_of_year, gc_tot_values, label=f'gc_tot (NH3={concentration_ammoniak} µg/m³)')
    axs[5].plot(days_of_year, rc_tot_values, label=f'rc_tot (NH3={concentration_ammoniak} µg/m³)')
    axs[6].plot(days_of_year, rc_eff_values, label=f'rc_eff (NH3={concentration_ammoniak} µg/m³)')
    axs[7].plot(days_of_year, ccomp_tot_values, label=f'ccomp_tot (NH3={concentration_ammoniak} µg/m³)')

# Titels, labels en legenden instellen
titles = ['LAI', 'SAI', 'gw', 'gstom', 'gsoil_eff', 'gc_tot en rc_tot', 'rc_eff', 'ccomp_tot']
y_labels = ['LAI', 'SAI', 'gw', 'gstom', 'gsoil_eff', 'gc_tot / rc_tot', 'rc_eff', 'ccomp_tot']

for i, ax in enumerate(axs):
    ax.set_title(titles[i])
    ax.set_xlabel('Dag van het jaar')
    ax.set_ylabel(y_labels[i])
    ax.legend()

# Hoofdtitel met temperatuur en concentraties
fig.suptitle(f'Temperature average NL, Land use type: {varglob.lu}', fontsize=16)

# Toon de grafieken
plt.show()

import matplotlib.pyplot as plt
import numpy as np

# Importeer de functies en constante waarden
from Functions import *
from variables_global import *
from m_depac import rc_lai, rc_gw, rc_gstom, rc_gsoil_eff, rc_rctot

# Get component specific parameters
diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil = rc_getpar(compnam)

# Parameters voor de grafiek
temperatures = [0, 5, 10, 15, 20, 25, 30]
days_of_year = np.arange(0, 366)
colors = ['b', 'g', 'r', 'c', 'm', 'y', 'k']

# Maak een figuur met subplots
fig, axs = plt.subplots(5, len(temperatures), figsize=(20, 15), constrained_layout=True)

# Bereken en plot voor elke temperatuur en dag van het jaar
for col, t in enumerate(temperatures):
    lai_values, sai_values = [], []
    gw_values, gstom_values, gsoil_eff_values = [], [], []
    gc_tot_values, rc_tot_values = [], []

    for day in days_of_year:
        # Berekeningen
        lai, sai = rc_lai(day, lat, lu)
        gw = rc_gw(compnam, iratns, t, rh, nwet, sai)
        gstom = rc_gstom(compnam, lu, lai, glrad, sinphi, t, rh, diffc, dwat, dO3)
        gsoil_eff = rc_gsoil_eff(lu, sai, ust, nwet, t, rsoil, rsoil_wet, rsoil_frozen)
        gc_tot, rc_tot = rc_rctot(gstom, gsoil_eff, gw)

        # Opslaan van de waarden
        lai_values.append(lai)
        sai_values.append(sai)
        gw_values.append(gw)
        gstom_values.append(gstom)
        gsoil_eff_values.append(gsoil_eff)
        gc_tot_values.append(gc_tot)
        rc_tot_values.append(rc_tot)

    # Plot LAI en SAI
    axs[0, col].plot(days_of_year, lai_values, label='LAI', color=colors[0])
    axs[0, col].plot(days_of_year, sai_values, label='SAI', color=colors[1])
    axs[0, col].set_title(f't={t}°C')
    axs[0, col].set_xlabel('Dag van het jaar')
    axs[0, col].set_ylabel('LAI / SAI')
    axs[0, col].legend()
    
    # Plot gw
    axs[1, col].plot(days_of_year, gw_values, label='gw', color=colors[2])
    axs[1, col].set_xlabel('Dag van het jaar')
    axs[1, col].set_ylabel('gw')
    
    # Plot gstom
    axs[2, col].plot(days_of_year, gstom_values, label='gstom', color=colors[3])
    axs[2, col].set_xlabel('Dag van het jaar')
    axs[2, col].set_ylabel('gstom')
    
    # Plot gsoil_eff
    axs[3, col].plot(days_of_year, gsoil_eff_values, label='gsoil_eff', color=colors[4])
    axs[3, col].set_xlabel('Dag van het jaar')
    axs[3, col].set_ylabel('gsoil_eff')
    
    # Plot gc_tot en rc_tot
    axs[4, col].plot(days_of_year, gc_tot_values, label='gc_tot', color=colors[5])
    axs[4, col].plot(days_of_year, rc_tot_values, label='rc_tot', color=colors[6])
    axs[4, col].set_xlabel('Dag van het jaar')
    axs[4, col].set_ylabel('gc_tot / rc_tot')
    axs[4, col].legend()

# Toon de grafieken
plt.show()

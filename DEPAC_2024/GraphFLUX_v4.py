# Importeren van de benodigde modules
import numpy as np
import matplotlib.pyplot as plt

# Importeren van de constante waarden uit het externe bestand
import variables_global as varglob
from m_depac import *
from m_RaRbRc import friction_velocity, aerodynamic_resistance, boundary_layer_resistance
from GraphTEMPERATURE_NL import average_temperature

# Local parameters to calculate Ra and Rb if function m_RaRbRc.py is used (alternatively via varables_global)
U_z_local = varglob.ust
z0_local = 0.03
d_local = 0.5
z_local = varglob.z
u_star_local = friction_velocity(U_z_local, z_local, d_local, z0_local)  # Friction velocity (m/s) (als ust in variables_global.py)
days_of_year = np.arange(0, 366)  # 0 tot 365 dagen

# Instellen van de constante waarden handmatig via variables_global.py 
#Ra_local = ra  # Aerodynamic resistance (s/m)
#Rb_local = rb  # Boundary layer resistance (s/m)
Ra_local = aerodynamic_resistance(u_star_local, z_local, d_local, z0_local)  # Aerodynamic resistance (s/m)
Rb_local = boundary_layer_resistance(u_star_local)  # Boundary layer resistance (s/m)

print()
print("OUTPUT FROM GraphFLUX_v4.py -----------------------------------")
print(f"The Friction Velocity u*",u_star_local ,"(m/s)")
print(f"The Aerodynamic resistance Ra equals",Ra_local ,"(s/m)")
print(f"The Boundary layer resistance Rb equals", Rb_local, "(s/m)")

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
temperatures = average_temperature(days_of_year)  # Gebruikt de gemiddelde temperatuur van het jaar GraphTEMPERATURE.py

# Definieer de variabele Catm waarden (ug/m3)
Catm_values = np.array([0, 2, 3, 4, 5, 6, 8, 10, 12, 18, 20, 25, 40, 60])

# Dagen in het jaar
days_of_year = [60,90 ,120, 180, 210, 240, 360 ]

# Kleurenlijst voor de verschillende lijnen
colors = ['tab:red', 'tab:blue', 'tab:green', 'tab:orange']

# Creëer de figuur en subplots
fig, (ax1, ax3) = plt.subplots(1, 2, figsize=(10, 6))

# Primaire y-as (Flux_jaar) op de eerste subplot
ax1.set_xlabel('Atmosferische concentratie (ug/m³)')
ax1.set_ylabel('Depositie (Flux_jaar) in kg/ha/jaar', color='tab:red')
ax1.tick_params(axis='y', labelcolor='tab:red')

# Secundaire y-as (ve)
ax2 = ax1.twinx()
ax2.set_ylabel('Exchange velocity (ve) (cm/sec)', color='tab:blue')
ax2.tick_params(axis='y', labelcolor='tab:blue')

# Primaire y-as (rc_tot) op de tweede subplot
ax3.set_xlabel('Atmosferische concentratie (ug/m³)')
ax3.set_ylabel('Totale weerstand (rc_tot) (s/m)', color='tab:green')
ax3.tick_params(axis='y', labelcolor='tab:green')

for i, day_of_year in enumerate(days_of_year):
    # Placeholder voor de berekende waarden van Rc en Ccomp_tot
    Rc_values = []
    Ccomp_tot_values = []

    # Initialiseer rc_tot
    initial_rc_tot = 1000  # Voorbeeld initiële waarde voor rc_tot

    # Bereken Rc en Ccomp_tot voor elke waarde van Catm
    for catm in Catm_values:
        rc_tot, ccomp_tot, rc_eff = depac(
            varglob.compnam, day_of_year=day_of_year, lat=varglob.lat, t=temperatures, ust=varglob.ust, glrad=varglob.glrad,
            sinphi=varglob.sinphi, rh=varglob.rh, nwet=varglob.nwet, lu=varglob.lu, iratns=varglob.iratns,
            rc_tot=initial_rc_tot,
            c_ave_prev_nh3=varglob.c_ave_prev_nh3, c_ave_prev_so2=varglob.c_ave_prev_so2,
            catm=catm, gamma_soil_water_fac=varglob.gamma_soil_water_fac,
            ra=Ra_local, rb=Rb_local, rc_eff=rc_eff
        )
        if flag1==0: RC=rc_tot # uitzoeken of rc_tot of rc_eff gebruik moet worden --> Rc_tot is meest logisch
        else: RC=rc_eff
        Rc_values.append(RC)    
        Ccomp_tot_values.append(ccomp_tot)

    # Zet de berekende waarden om naar numpy arrays
    Rc_values = np.array(Rc_values)
    Ccomp_tot_values = np.array(Ccomp_tot_values)

    # Bereken de stofwisselingsuitwisseling snelheid (exchange velocity (deposition or emission) v_e (m/sec)
    ve_values = 1 / (Ra_local + Rb_local + Rc_values)
    ve_cm_sec_values = ve_values * 100  # Omrekenen naar cm/sec

    # Bereken de Flux F (ug/m²/sec)
    if flag2==0: F_values = -ve_values * (Catm_values - Ccomp_tot_values)
    elif flag2==1: F_values = -ve_values * (Catm_values)
    else: print('flag2 does not have the correct value, possible options are flag2=0 or flag2=1')

    # Omrekenen naar jaarlijkse flux (kg/ha/jaar)
    F_jaar_values = F_values * 1e-9 * 1e4 * 3600 * 24 * 365

    color = colors[i % len(colors)]
    ax1.plot(Catm_values, F_jaar_values, color=color, label=f'Dag {day_of_year}, {round(average_temperature(day_of_year))}°C')
    ax2.plot(Catm_values, ve_cm_sec_values, color=color, linestyle='--', label=f've (Dag {day_of_year}, {round(average_temperature(day_of_year))}°C)')
    ax3.plot(Catm_values, Rc_values, color=color, label=f'Dag {day_of_year}, {round(average_temperature(day_of_year))}°C')

# Legenda toevoegen
ax1.legend(loc='lower left')
ax2.legend(loc='upper right')
ax3.legend(loc='upper left')

fig.tight_layout()
plt.title(f'Flux_jaar, ve (echange velocity), en rc_tot tegen catm voor verschillende dagen en land= {varglob.lu}')
plt.show()

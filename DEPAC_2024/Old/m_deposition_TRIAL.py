import numpy as np
import matplotlib.pyplot as plt
import variables_global as varglob
import m_depac 
import m_RaRbRc
import GraphWINDSPEED
import GraphTEMPERATURE_NL

days_of_year = np.arange(1, 366)  # 1 tot 365 dagen

# Most imput parameters are used via variables_global.py
lu_local = varglob.lu
z_local = varglob.z 
# z_local = 8 
d_local = varglob.get_d_value(lu=lu_local)
z0_local = varglob.get_z0_value(lu=lu_local)

print()
print("INPUT PARAMETERS from m_deposition.py ---------------------------------")
print("land use =", lu_local)
print("z =", z_local)
print("d =", d_local)
print("z0 =", z0_local)

# Calculate u_star, Ra, Rb, Rc, R_total and deposition rate for each day
Ra_values = []
Rb_values = []
Rc_values = []
Rtot_values = []
V_dep_values = []
daily_fluxes = []

print()
print("OUTPUT PARAMETERS from m_deposition.py ---------------------------------")

for DoY in days_of_year:
    if z_local - d_local > 0 and (z_local - d_local) / z0_local > 1:
        wind_speed_local = GraphWINDSPEED.average_wind_speed(DoY)
        temperature_local = GraphTEMPERATURE_NL.average_temperature(DoY)

        # Calculate u* and Ra, Rb
        u_star_local = m_RaRbRc.friction_velocity(U_z=wind_speed_local, z=z_local, d=d_local, z0=z0_local)
        ra_local = m_RaRbRc.aerodynamic_resistance(u_star=u_star_local, z=z_local, d=d_local, z0=z0_local)
        rb_local = m_RaRbRc.boundary_layer_resistance(u_star=u_star_local)
        
        # Calculate Rc
        rc_tot_local, _, _ = m_depac.depac(
            compnam=varglob.compnam, day_of_year=DoY, lat=varglob.lat, t=varglob.t, ust=varglob.ust, glrad=varglob.glrad, sinphi=varglob.sinphi, rh=varglob.rh, nwet=varglob.nwet, lu=varglob.lu, iratns=varglob.iratns, rc_tot=varglob.rc_tot,
            c_ave_prev_nh3=varglob.c_ave_prev_nh3, c_ave_prev_so2=varglob.c_ave_prev_so2,
            catm=varglob.catm, gamma_soil_water_fac=varglob.gamma_soil_water_fac,
            ra=varglob.ra, rb=varglob.rb, rc_eff=varglob.rc_eff
        )

        # Calculate Rtot
        rtot_local = ra_local + rb_local + rc_tot_local

        # Calculate deposition rate in cm/sec
        v_dep_local = 1 / rtot_local * 100 if rtot_local != float('inf') else float('inf')

        # Calculate the daily flux
        C_atm_local = varglob.C_atm[DoY-1]  # assuming varglob.C_atm is an array with daily values
        C_comp_tot_local = varglob.C_comp_tot[DoY-1]  # assuming varglob.C_comp_tot is an array with daily values
        F_local = -v_dep_local * (C_atm_local - C_comp_tot_local)
    else:
        ra_local = rb_local = u_star_local = rc_tot_local = rtot_local = float('inf')
        v_dep_local = float('inf')
        F_local = 0  # No flux if conditions are not met

    Ra_values.append(ra_local)
    Rb_values.append(rb_local)
    Rc_values.append(rc_tot_local)
    Rtot_values.append(rtot_local)
    V_dep_values.append(v_dep_local)
    daily_fluxes.append(F_local)

# Integrate the daily fluxes to get the annual flux
annual_flux = np.sum(daily_fluxes)

# Calculate the cumulative flux for each day
cumulative_flux = np.cumsum(daily_fluxes)

print(f"Annual flux: {annual_flux}")

# Create subplots
fig, axs = plt.subplots(1, 2, figsize=(10, 6))

# Plot for Ra, Rb, Rc, Rtot
axs[0].plot(days_of_year, Ra_values, label='Ra', color='b')
axs[0].plot(days_of_year, Rb_values, label='Rb', color='g')
axs[0].plot(days_of_year, Rc_values, label='Rc', color='r')
axs[0].plot(days_of_year, Rtot_values, label='Rtot', color='c')
axs[0].set_title(f'Ra, Rb, Rc for Land Use = {lu_local}, temperature = {varglob.t}, c_atm = {varglob.catm}')
axs[0].set_xlabel('Dag van het jaar')
axs[0].set_ylabel('Weerstandswaarden')
axs[0].legend()

# Plot for deposition velocity
axs[1].plot(days_of_year, V_dep_values, label='Depositiesnelheid', color='m')
axs[1].set_title('Depositiesnelheid in cm/sec')
axs[1].set_xlabel('Dag van het jaar')
axs[1].set_ylabel('Depositiesnelheid (cm/sec)')
axs[1].legend()

plt.tight_layout()
plt.show()

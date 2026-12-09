import math
import numpy as np
import matplotlib.pyplot as plt
import variables_global as varglob
import m_depac 
import m_RaRbRc
import GraphWINDSPEED
import GraphTEMPERATURE_NL

days_of_year = np.arange(1, 366)  # 1 tot 365 dagen
colors = ['b', 'g', 'r', 'c', 'm', 'y', 'k']

lu_local = varglob.lu
z_local = 10 
d_local =varglob.get_d_value(lu=lu_local)
z0_local = varglob.get_z0_value(lu=lu_local)

print()
print("INPUT PARAMETERS from m_deposition.py ---------------------------------")
print("land use =",lu_local)
print("z =",z_local)
print("d =",d_local)
print("z0 =",z0_local)

# Calculate u_star, Ra, Rb, R_total, V_d for each wind speed
Ra_values = []
Rb_values = []
Rc_values = []
Rtot_values = []

print()
print("OUTPUT PARAMETERS from m_deposition.py ---------------------------------")

for DoY in days_of_year:
    # Ensure the log arguments are positive
    if z_local - d_local > 0 and (z_local - d_local) / z0_local > 1:

        # wind_speed_local = 5  # Voorbeeld waarde, je kunt dit dynamisch maken
        wind_speed_local = GraphWINDSPEED.average_wind_speed(DoY)
        temperature_local = GraphTEMPERATURE_NL.average_temperature(DoY)

        # Bereken u* en Ra, Rb
        u_star_local = m_RaRbRc.friction_velocity(U_z=wind_speed_local, z=z_local, d=d_local, z0=z0_local)
        ra_local = m_RaRbRc.aerodynamic_resistance(u_star=u_star_local, z=z_local, d=d_local, z0=z0_local)
        rb_local = m_RaRbRc.boundary_layer_resistance(u_star=u_star_local)
        
        # Bereken Rc
        rc_tot_local, ccomp_tot_local, rc_eff_local = m_depac.depac(
            compnam=varglob.compnam, day_of_year=DoY, lat=varglob.lat, t=varglob.t, ust=varglob.ust, glrad=varglob.glrad, sinphi=varglob.sinphi, rh=varglob.rh, nwet=varglob.nwet, lu=varglob.lu, iratns=varglob.iratns, rc_tot=varglob.rc_tot,
            c_ave_prev_nh3=varglob.c_ave_prev_nh3, c_ave_prev_so2=varglob.c_ave_prev_so2,
            catm=varglob.catm, gamma_soil_water_fac=varglob.gamma_soil_water_fac,
            ra=varglob.ra, rb=varglob.rb, rc_eff=varglob.rc_eff
        )

        # bereken Rtot
        rtot_local = ra_local+rb_local+rc_tot_local

    else:
        ra_local = rb_local = u_star_local = rc_tot_local = float('inf')
    
    Ra_values.append(ra_local)
    Rb_values.append(rb_local)
    Rc_values.append(rc_tot_local)
    Rtot_values.append(rtot_local)

# Plot de resultaten buiten de for-lus
plt.figure(figsize=(10, 6))
plt.title('Ra, Rb, Rc for land use')
plt.plot(days_of_year, Ra_values, label='Ra', color='b')
plt.plot(days_of_year, Rb_values, label='Rb', color='g')
plt.plot(days_of_year, Rc_values, label='Rc', color='r')
plt.plot(days_of_year, Rtot_values, label='Rc', color='c')
plt.xlabel('Dag van het jaar')
plt.ylabel('Weerstandswaarden')
plt.legend()
plt.tight_layout()
plt.show()

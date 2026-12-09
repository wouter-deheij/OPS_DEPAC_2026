# script is only used to check figure 6 in depac pdf (appendix c)
import numpy as np
import matplotlib.pyplot as plt

import variables_global as varglob
from Functions import par_dir_diff

# Variables to take out of variables_global
QTSI_local = varglob.QTSI  # total solar irradiance = 1320 W/m2. T
P_0 = varglob.pres # = 1013.25  - Standard sea level pressure in hPa - also called pres
P = varglob.pres_0 # = 1013.25  # can be varied to see effect of Pressure - also called pres_0

# Variables that are still locally used in this module.
alfa_vis =0.46
alfa_ni = 1- alfa_vis
K_vis = 0.185
K_ni = 0.06
f_cld = 0.5 # cloud attenuation factor (tussen 0 en 1). 1 is clear sky, 0 is total overcast

# Variables that are still locally used in this module - angles theta and phi
theta_angle_degree = 45 # This is the theta = zenith angle - https://en.wikipedia.org/wiki/Solar_zenith_angle
phi_degree = 90 - theta_angle_degree # To check if this is the phi = solar elevation? 
theta_radians = np.deg2rad(theta_angle_degree)  # Convert angle to radians, example theta = zenith angle of 45 degrees
zenith_angle_radians = np.deg2rad(theta_angle_degree) # Convert angle to radians.
phi_radians = np.pi/180 * 90 - zenith_angle_radians  # phi = solar elevation
print('Theta (Zenith Angle) in degrees =',{theta_angle_degree},'or in radians',{theta_radians})
print('Theta (solar elevation) in degrees =',{phi_degree},'or in radians',{phi_radians})

#Dimensioning Plot 1 and Plot 2 and determine the corresponding grossection
# PLOT 1 
solar_elevation_angle_max = 90 # in degree,  size the graphs to the maximum of angle - Plot 1: PAR vs. Elevation Angle
global_radiations_graph = 200 # angle to plot Plot 1: PAR vs. Elevation Angle

# PLOT 2 
global_rad_max = 1200 # size the graphs to the maximum of global_rad_max
solar_elevation_angle_graph = 45 # in degree To check : is this the solar elevation

# --------------Plotting of Graphs -----------------------------------------------------------------------

fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 5))

# Plot 1: PAR vs. Elevation Angle
elevation_angle = np.linspace(0, solar_elevation_angle_max, 1000)  # Solar Elevation Angle

Q_vis_variable = alfa_vis * global_radiations_graph
R_vis_dir_variable = Q_vis_variable * np.exp(-K_vis * (P / P_0)) * np.cos(np.deg2rad(90)-np.deg2rad(elevation_angle))  # Use fixed angle of 45 degrees
R_vis_diff_variable = 0.4 * (Q_vis_variable - R_vis_dir_variable) * np.cos(np.deg2rad(90)-np.deg2rad(elevation_angle))
R_vis_variable = R_vis_dir_variable + R_vis_diff_variable

# Plotting PAR vs. Elevation Angle
ax1.plot(elevation_angle, R_vis_variable, label='PAR_total')
ax1.plot(elevation_angle, R_vis_dir_variable, label='PAR_direct')
ax1.plot(elevation_angle, R_vis_diff_variable, label='PAR_diffuse')
ax1.set_xlabel('Elevation Angle (degrees)')
ax1.set_ylabel('PAR (W/m²)')
ax1.set_title('Photoactive Radiation as a Function of Elevation Angle')
ax1.grid(True)
ax1.legend()

# Plot 2: PAR vs. Global Radiation
global_radiations = np.linspace(0, global_rad_max, 1000)  # Global radiation from 0 to 1000 W/m²

Q_vis_variable = alfa_vis * global_radiations
R_vis_dir_variable = Q_vis_variable * np.exp(-K_vis * (P / P_0)) * np.cos(np.deg2rad(90)-np.deg2rad(solar_elevation_angle_graph))  # Please do not mix theta en phi! 
R_vis_diff_variable = 0.4 * (Q_vis_variable - R_vis_dir_variable) * np.cos(np.deg2rad(90)-np.deg2rad(solar_elevation_angle_graph))
R_vis_variable = R_vis_dir_variable + R_vis_diff_variable

# Formule gebruiken uit punctions.py, NOG CHECKEN: moet sinpi in radialen of in graden naar die functie toe.
par_dir, par_diff = par_dir_diff(glrad=global_radiations, sinphi=np.sin(np.deg2rad(solar_elevation_angle_graph)), pres=P, pres_0=P_0)
par_tot = par_diff + par_dir
print('sinphi (wordt gebruikt in Functions.py)',np.sin(np.deg2rad(solar_elevation_angle_graph)))
print('phi ',np.deg2rad(solar_elevation_angle_graph),'in radialen of',solar_elevation_angle_graph,'in degrees')
# print(par_tot,par_diff,par_dir)

# Plotting PAR vs. Global Radiation

ax2.plot(global_radiations, par_tot, label='PAR_total_FUNCTIONS')
ax2.plot(global_radiations, par_dir, label='PAR_direct_FUNCTIONS')
ax2.plot(global_radiations, par_diff, label='PAR_diffuse_FUNCTIONS')
ax2.plot(global_radiations, R_vis_variable, label='PAR_total')
ax2.plot(global_radiations, R_vis_dir_variable, label='PAR_direct')
ax2.plot(global_radiations, R_vis_diff_variable, label='PAR_diffuse')
ax2.set_xlabel('Global Radiation (W/m²)')
ax2.set_ylabel('PAR (W/m²)')
ax2.set_title('Photoactive Radiation as a Function of Global Radiation')
ax2.grid(True)
ax2.legend()

plt.tight_layout()
plt.show()


# -------------- BEKIJKEN WAAROM ONDERSTAANDE NODIG IS -----------------------------------------------------------------------

# See Functions.py : Calculate water absorption in the near-infrared for 10 mm of precipitable water
# See Functions.py : ww = variables_global.QTSI * 10 ** (-1.195 + 0.4459 * math.log10(1.0 / sinphi) - 0.0345 * (math.log10(1.0 / sinphi)) ** 2)

# m = 1 / np.cos(theta_radians)
# w = QTSI_local* 10 ** (-1.1950 + 0.4459 * np.log10(m) - 0.0345 * (np.log10(m)) ** 2) #compare with ww in functions.py

# Q_vis = alfa_vis * QTSI_local
# Q_ni = alfa_ni *QTSI_local

# potential radiation on a horizontal surface (W/m2). Only clearsky radiation is considered
# R_vis_dir = Q_vis * np.exp(-K_vis * (P / P_0) * m) * np.cos(theta_radians)
# R_vis_diff = 0.4 * (Q_vis - R_vis_dir) * np.cos(theta_radians)
# R_vis = R_vis_diff + R_vis_dir

# R_ni_dir = Q_ni * np.exp(-K_ni * (P / P_0) * m - w) * np.cos(theta_radians)
# R_ni_diff = 0.6 * (Q_ni - R_ni_dir - w) * np.cos(theta_radians)
# R_ni = R_ni_diff + R_ni_dir

# R_tot = R_ni + R_vis

# empirisch Constants voor S_total
# A, B = 0.9, 0.7
# C, D = 0.88, 0.68
# S_tot = f_cld *R_tot
# RATIO = S_tot / R_tot

# Calculate fraction of PAR in the direct beam
# See Functions.py : fv = min(0.99, (0.9 - ratio) / 0.7)  # Help variable
# See Functions.py : fv = max(0.01, rdu / rv * (1.0 - fv ** 0.6667))  # Fraction of PAR in the direct beam
# f_vis_dir = (R_vis_dir / R_vis) * (1 - ((A - RATIO) / B) ** (2/3))

# f_vis_diff = 1 - f_vis_dir
# f_ni_dir = (R_ni_dir / R_ni) * (1 - ((C - RATIO) / D) ** (2/3))
# S_vis_dir = f_vis_dir * S_vis
# S_vis_diff = (1 - f_vis_dir) * S_vis
# S_vis_dir = f_cld*R_vis_dir
# S_vis_diff = f_cld*R_vis_diff
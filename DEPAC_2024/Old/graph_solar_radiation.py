# script is only used to check figure 6 in depac pdf (appendix c)
import numpy as np
import matplotlib.pyplot as plt

from variables_global import *



QTSI = 1320 #W/m2. QTSI : total solar irradiance = 1320 W/m2. T
alfa_vis =0.46
alfa_ni = 1- alfa_vis
K_vis = 0.185
K_ni = 0.06
P_0 = 1013.25  # Standard sea level pressure in hPa
P = 1013.25  # can be varied to see effect of Pressure
angle = 45 #
theta = np.deg2rad(angle)  # Convert angle to radians, example zenith angle of 45 degrees
m = 1 / np.cos(theta)
w = QTSI * 10 ** (-1.1950 + 0.4459 * np.log10(m) - 0.0345 * (np.log10(m)) ** 2)



f_cld = 1 # cloud attenuation factor (tussen 0 en 1). 1 is clear sky, 0 is total overcast

Q_vis = alfa_vis * QTSI
Q_ni = alfa_ni *QTSI

#potential radiation on a horizontal surface (W/m2). Only clearsky radiation is considered
R_vis_dir = Q_vis * np.exp(-K_vis * (P / P_0) * m) * np.cos(theta)
R_vis_diff = 0.4 * (Q_vis - R_vis_dir) * np.cos(theta)
R_vis = R_vis_diff + R_vis_dir

R_ni_dir = Q_ni * np.exp(-K_ni * (P / P_0) * m - w) * np.cos(theta)
R_ni_diff = 0.6 * (Q_ni - R_ni_dir - w) * np.cos(theta)
R_ni = R_ni_diff + R_ni_dir

R_tot = R_ni + R_vis

# empirisch Constants voor S_total
A, B = 0.9, 0.7
C, D = 0.88, 0.68
S_tot = f_cld *R_tot
RATIO = S_tot / R_tot

f_vis_dir = (R_vis_dir / R_vis) * (1 - ((A - RATIO) / B) ** (2/3))
f_vis_diff = 1 - f_vis_dir
f_ni_dir = (R_ni_dir / R_ni) * (1 - ((C - RATIO) / D) ** (2/3))
# S_vis_dir = f_vis_dir * S_vis
# S_vis_diff = (1 - f_vis_dir) * S_vis
S_vis_dir = f_cld*R_vis_dir
S_vis_diff = f_cld*R_vis_diff

zenith_angle_radians = np.deg2rad(angle)
phi = np.pi/2 - zenith_angle_radians  #solar elevation (degrees)

# Plotting below

# Plot 1: PAR vs. Elevation Angle


# Plot 2: PAR vs. Global Radiation
global_radiations = np.linspace(0, 1000, 200)  # Global radiation from 0 to 1000 W/m²
Q_vis_variable = alfa_vis * global_radiations
R_vis_dir_variable = Q_vis_variable * np.exp(-K_vis * (P / P_0)) * np.cos(np.deg2rad(45))  # Use fixed angle of 45 degrees
R_vis_diff_variable = 0.4 * (Q_vis_variable - R_vis_dir_variable) * np.cos(np.deg2rad(45))
R_vis_variable = R_vis_dir_variable + R_vis_diff_variable

# Plotting PAR vs. Global Radiation
plt.figure(figsize=(10, 5))
plt.plot(global_radiations, R_vis_variable, label='PAR vs. Global Radiation')
plt.xlabel('Global Radiation (W/m²)')
plt.ylabel('PAR (W/m²)')
plt.title('Photoactive Radiation as a Function of Global Radiation')
plt.grid(True)
plt.legend()
plt.show()
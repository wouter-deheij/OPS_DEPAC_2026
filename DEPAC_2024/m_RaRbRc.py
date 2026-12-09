import math
import numpy as np
import matplotlib.pyplot as plt
import variables_global as varglob
from GraphTEMPERATURE_NL import average_temperature
import GraphWINDSPEED as wind

# User can choose the scale: 'linear' or 'log'
scale_type = 'log'  # Change to 'log' if you want a logarithmic scale

# Define a range of wind speeds u in m/sec
wind_speeds = np.linspace(0.1, 10, 150)

# Example average wind speed and standard deviation (in m/s) - only used to make vertical lines in the graphs.
wind_speed_local_average = wind.annual_wind_speed_data_average
wind_speed_local_stdev = wind.annual_wind_speed_data_stdev

# Function for stability correction (psi_h)
def psi_h(z_L):
    if z_L > 0:  # Stable
        return -0.7 * z_L - 0.75 * (z_L - 10.72) * math.exp(-0.35 * z_L) - 10.72
    elif z_L < 0:  # Unstable
        return 2 * math.log((1 + (1 - 16 * z_L) ** 0.25) / 2)
    else:  # Neutral
        return 0

# Functions to calculate relevant parameters to determine Ra and Rb.
def friction_velocity(U_z, z, d, z0):
    return (varglob.k * U_z) / math.log((z - d) / z0)

# Functions to calculate Ra.
def aerodynamic_resistance(u_star, z, d, z0):
    return 1 / (varglob.k * u_star) * (
        math.log((z - d) / z0) - psi_h((z - d) / varglob.L) + psi_h(z0 / varglob.L)
    )
# Functions to calculate Rb (to variants available, with C or without C but based on u_star)
def boundary_layer_resistance(u_star):
    return (varglob.C * varglob.Sc**(2/3)) / u_star     # --> OORSPRONKELIJKE FUNCTIE 
    # return 2 / (varglob.k * u_star) * (varglob.Sc / varglob.N_pr)**(2/3)      # --> FUNCTIE UIT OPS DOCUMENTATIE

def total_resistance(Ra, Rb, Rc):
    return Ra + Rb + Rc

def deposition_velocity(R_total):
    return 1 / R_total * 100  # Deposition Velocity in cm/s

# Prepare the plots
fig, axs = plt.subplots(1, 2, figsize=(12, 5))  # Create a 1x2 grid for the first two plots

# Initialize a dictionary to store V_d_values for each environment
vd_values_all_envs = {}

for env, props in varglob.environments.items():
    d = props['d']
    z0 = props['z0']
    Rc_local = props['Rc']
    
    # Calculate u_star, Ra, Rb, R_total, V_d for each wind speed
    Ra_values = []
    Rb_values = []
    V_d_values = []
    
    for U_z in wind_speeds:
        # Ensure the log arguments are positive
        if varglob.z - d > 0 and (varglob.z - d) / z0 > 1:
            u_star = friction_velocity(U_z, varglob.z, d, z0)
            Ra = aerodynamic_resistance(u_star, varglob.z, d, z0)
            Rb = boundary_layer_resistance(u_star)
            R_total = total_resistance(Ra, Rb, Rc_local)
            V_d = deposition_velocity(R_total)
        else:
            Ra = Rb = V_d = float('inf')
        
        Ra_values.append(Ra)
        Rb_values.append(Rb)
        V_d_values.append(V_d)
    
    # Store V_d_values in the dictionary for later plotting
    vd_values_all_envs[env] = V_d_values

    # Plotting Ra and Rb
    axs[0].plot(wind_speeds, Ra_values, label=f'{env} - Ra')
    axs[1].plot(wind_speeds, Rb_values, label=f'{env} - Rb')

# Add average wind speed and ±1 sigma lines to the first two plots
for ax in axs:
    ax.axvline(wind_speed_local_average, color='black', linestyle='--', label='Average Wind Speed')
    ax.axvline(wind_speed_local_average - wind_speed_local_stdev, color='red', linestyle='--', label='-1 Sigma Wind Speed')
    ax.axvline(wind_speed_local_average + wind_speed_local_stdev, color='red', linestyle='--', label='+1 Sigma Wind Speed')
    ax.legend()
    ax.grid(True)

# Set labels and titles for the first two plots
axs[0].set_title(f'Aerodynamic Resistance (Ra) vs Wind Speed @ Fixed Rc(lu)')
axs[0].set_xlabel('Wind Speed (m/s)')
axs[0].set_ylabel('Ra (s/m)')

axs[1].set_title(f'Boundary Layer Resistance (Rb) vs Wind Speed @ Fixed Rc(lu)')
axs[1].set_xlabel('Wind Speed (m/s)')
axs[1].set_ylabel('Rb (s/m)')

# Apply scale type to the first two plots
if scale_type == 'log':
    axs[0].set_yscale('log')
    axs[1].set_yscale('log')

plt.tight_layout()
plt.show()

# Create a separate figure for the third plot (V_d)
plt.figure(figsize=(8, 5))
for env in vd_values_all_envs:
    plt.plot(wind_speeds, vd_values_all_envs[env], label=f'{env}')
    
# Add average wind speed and ±1 sigma lines to the third plot
plt.axvline(wind_speed_local_average, color='black', linestyle='--', label='Average Wind Speed')
plt.axvline(wind_speed_local_average - wind_speed_local_stdev, color='red', linestyle='--', label='-1 Sigma Wind Speed')
plt.axvline(wind_speed_local_average + wind_speed_local_stdev, color='red', linestyle='--', label='+1 Sigma Wind Speed')

plt.title(f'Deposition Velocity (Vd) vs Wind Speed @ Fixed Rc(lu)')
plt.xlabel('Wind Speed (m/s)')
plt.ylabel('Deposition Velocity (cm/s)')
plt.grid(True)
plt.legend()

plt.show()

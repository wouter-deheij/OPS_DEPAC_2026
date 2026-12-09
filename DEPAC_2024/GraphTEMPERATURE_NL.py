import matplotlib.pyplot as plt
import numpy as np

from Functions import rc_temp_water


# Define the function to calculate average temperature based on day of the year
def average_temperature(day_of_year):
    mean_temp = 10.5  # Annual mean temperature in °C (example value) - default 10.5 voor de Bilt
    amplitude = 7   # Amplitude of the temperature variation (example value)
    phase_shift = 90  # Shift to align with the temperature cycle (days)
    temp = mean_temp + amplitude * np.sin((2 * np.pi / 365) * (day_of_year - phase_shift))
    return temp


# Generate data for the entire year
days_of_year = np.arange(1, 366)
temperatures = average_temperature(days_of_year)
temperatures_land_use_water_K = rc_temp_water(days_of_year)             # Orignal function in Functions.py is in Kelvin.
temperatures_land_use_water_oC = temperatures_land_use_water_K - 273.15     # Convert back to degrees celcisu

# Monthly average temperatures in the Netherlands (example data from KNMI)
monthly_avg_temps = [3.6, 3.6, 6.5, 9.2, 13.5, 16.5, 18.0, 17.8, 15.1, 11.3, 7.2, 4.3]
months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

# Convert monthly data to corresponding day_of_year
days_in_month = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
monthly_avg_temps_days = [sum(days_in_month[:i]) + days_in_month[i] // 2 for i in range(12)]

# Create the main plot for average temperature and monthly averages
fig, (ax1, ax2, ax3) = plt.subplots(1, 3, figsize=(12, 4))

# Plot average temperature as a function of day_of_year
ax1.plot(days_of_year, temperatures, color='blue', label='Average Temperature')
ax1.set_title('Average Temperature in the Netherlands')
ax1.set_xlabel('Day of the Year (DoY)')
ax1.set_ylabel('Temperature (°C)')
ax1.grid(True)
ax1.legend()

# Generate box plot data (simulated as the same average temperature)
box_plot_data = temperatures + np.random.normal(0, 2, len(temperatures))  # Adding some variation

# Create box plot for temperature data
ax2.boxplot(box_plot_data, vert=True, patch_artist=True)
ax2.set_title('Box Plot of Simulated Temperature')
ax2.set_ylabel('Temperature (°C)')
ax2.grid(True)

# Create a bar chart for monthly average temperatures
ax3.bar(months, monthly_avg_temps, color='orange')
ax3.set_title('Monthly Average Temperatures in the Netherlands')
ax3.set_ylabel('Temperature (°C)')
ax3.grid(True)

plt.tight_layout()
plt.show()

# Create the main plot for average temperature and monthly averages from rc_temp_water
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(8, 4))

# Plotting temperature for land use water vs. day of the year both in K and °C
ax1.plot(days_of_year, temperatures_land_use_water_K, label='land use water (K)')
ax1.set_xlabel('Day of the Year (DoY)')
ax1.set_ylabel('Temperature for land use water (K)')
ax1.set_title('Water temperature with rc_temp_water')
ax1.grid(True)

ax2.plot(days_of_year, temperatures_land_use_water_oC, label='land use water (°C)')
ax2.set_xlabel('Day of the Year (DoY)')
ax2.set_ylabel('Temperature for land use water (°C)')
ax2.set_title('Water temperature with rc_temp_water')
ax2.grid(True)

plt.tight_layout()
plt.legend()
plt.show()

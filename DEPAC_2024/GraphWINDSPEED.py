import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns

# Generating synthetic data
days_of_year = np.arange(1, 366)

def average_wind_speed(days_of_year):
    # Simplified model to simulate seasonal wind speed variations
    return 5.63 + 0.69 * np.sin((2 * np.pi / 365) * (days_of_year + 60))

# Generating actual wind speed data with added noise to simulate real-world variability
actual_wind_speed = average_wind_speed(days_of_year) + np.random.normal(0, 0.5, len(days_of_year))

# Creating a DataFrame for analysis
data = pd.DataFrame({
    'Day': days_of_year,
    'Average_Wind_Speed': average_wind_speed(days_of_year),
    'Actual_Wind_Speed': actual_wind_speed
})
data['Month'] = pd.to_datetime(data['Day'], format='%j').dt.month

# 1) Model of the average wind speed
plt.figure(figsize=(18, 5))
plt.subplot(1, 3, 1)
plt.plot(data['Day'], data['Average_Wind_Speed'], label='Model', color='blue')
plt.scatter(data['Day'], data['Actual_Wind_Speed'], label='Actual (with Noise)', color='orange', s=10, alpha=0.6)
plt.title('Model of the Average Wind Speed')
plt.xlabel('Day of the Year (DoY)')
plt.ylabel('Wind Speed (m/s)')
plt.legend()
plt.grid(True)

# 2) Box plot of the wind speed per month
plt.subplot(1, 3, 2)
sns.boxplot(x='Month', y='Actual_Wind_Speed', data=data)
plt.title('Box Plot of Wind Speed per Month')
plt.xlabel('Month')
plt.ylabel('Wind Speed (m/s)')

# 3) Bar chart of actual wind speed per month including standard deviation and additional dataset
monthly_stats = data.groupby('Month')['Actual_Wind_Speed'].agg(['mean', 'std'])
monthly_wind_speed_data_average = [6.4, 6.5, 6.3, 5.7, 5.3, 5.0, 4.7, 4.6, 4.9, 5.6, 6.2, 6.4]
months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

plt.subplot(1, 3, 3)
bar_width = 0.35
index = np.arange(len(months))

# Plotting the first dataset (Actual Wind Speed)
plt.bar(index, monthly_stats['mean'], bar_width, yerr=monthly_stats['std'], capsize=5, label='Actual Wind Speed')
# Plotting the second dataset (Monthly average wind speed data)
plt.bar(index + bar_width, monthly_wind_speed_data_average, bar_width, label='KNMI Data')

plt.title('Average Wind Speed per Month with Standard Deviation')
plt.xlabel('Month')
plt.ylabel('Wind Speed (m/s)')
plt.xticks(index + bar_width / 2, months)
plt.legend()
plt.grid(True)

plt.tight_layout()
plt.show()

# Calculate annual statistics for both datasets
annual_wind_speed_model_average = np.mean(data['Actual_Wind_Speed'])
annual_wind_speed_model_stdev = np.std(data['Actual_Wind_Speed'])
annual_wind_speed_data_average = np.mean(monthly_wind_speed_data_average)
annual_wind_speed_data_stdev = np.std(monthly_wind_speed_data_average)

# Output the calculated average and standard deviation for the annual wind speed
print()
print("OUTPUT FROM GraphWINDSPEED.py -----------------------------------")
print(f'Annual Wind Speed Model Average: {annual_wind_speed_model_average:.2f} m/s')
print(f'Annual Wind Speed Model Standard Deviation: {annual_wind_speed_model_stdev:.2f} m/s')
print(f'Annual Wind Speed Data Average: {annual_wind_speed_data_average:.2f} m/s')
print(f'Annual Wind Speed Data Standard Deviation: {annual_wind_speed_data_stdev:.2f} m/s')

# Calculate the Mean Squared Error (MSE) between the model and the actual wind speed data
mse = np.mean((data['Average_Wind_Speed'] - data['Actual_Wind_Speed'])**2)
print(f"Mean Squared Error (MSE) of the model: {mse:.4f}")

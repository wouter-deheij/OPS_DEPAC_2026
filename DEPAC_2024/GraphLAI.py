import numpy as np
import matplotlib.pyplot as plt

# Dagen in het jaar
days = np.arange(1, 366)

# Parameters voor grasland
LAI_max_grasland = 3
t_peak_grasland = 180
sigma_grasland = 30

def LAI_grasland(t):
    return LAI_max_grasland * np.exp(-((t - t_peak_grasland) / sigma_grasland) ** 2)

# Parameters voor loofbos
LAI_max_loofbos = 6
t_leaf_out_loofbos = 120
t_leaf_fall_loofbos = 300

def LAI_loofbos(t):
    return np.where((t >= t_leaf_out_loofbos) & (t <= t_leaf_fall_loofbos),
                    LAI_max_loofbos * np.sin(np.pi * (t - t_leaf_out_loofbos) / (t_leaf_fall_loofbos - t_leaf_out_loofbos)),
                    0)

# Parameters voor naaldbos
LAI_base_naaldbos = 2
LAI_max_naaldbos = 6
t_peak_naaldbos = 180

def LAI_naaldbos(t):
    return LAI_base_naaldbos + (LAI_max_naaldbos - LAI_base_naaldbos) * (1 + np.cos(2 * np.pi * (t - t_peak_naaldbos) / 365)) / 2

# Parameters voor maïs
LAI_max_mais = 5
t_plant_mais = 120
t_harvest_mais = 270

def LAI_mais(t):
    return np.where((t >= t_plant_mais) & (t <= t_harvest_mais),
                    LAI_max_mais * np.sin(np.pi * (t - t_plant_mais) / (t_harvest_mais - t_plant_mais)),
                    0)

# Parameters voor suikerbieten
LAI_max_suikerbieten = 4
t_plant_suikerbieten = 100
t_harvest_suikerbieten = 280

def LAI_suikerbieten(t):
    return np.where((t >= t_plant_suikerbieten) & (t <= t_harvest_suikerbieten),
                    LAI_max_suikerbieten * np.sin(np.pi * (t - t_plant_suikerbieten) / (t_harvest_suikerbieten - t_plant_suikerbieten)),
                    0)

# Parameters voor aardappelteelt
LAI_max_aardappel = 4
t_plant_aardappel = 110
t_harvest_aardappel = 260

def LAI_aardappel(t):
    return np.where((t >= t_plant_aardappel) & (t <= t_harvest_aardappel),
                    LAI_max_aardappel * np.sin(np.pi * (t - t_plant_aardappel) / (t_harvest_aardappel - t_plant_aardappel)),
                    0)

# Parameters voor graanteelt
LAI_max_graan = 5
t_plant_graan = 80
t_harvest_graan = 240

def LAI_graan(t):
    return np.where((t >= t_plant_graan) & (t <= t_harvest_graan),
                    LAI_max_graan * np.sin(np.pi * (t - t_plant_graan) / (t_harvest_graan - t_plant_graan)),
                    0)

# Parameters voor Engels raaigras
LAI_max_raaigras = 6
t_peak_raaigras = 180
sigma_raaigras = 25

def LAI_raaigras(t):
    return LAI_max_raaigras * np.exp(-((t - t_peak_raaigras) / sigma_raaigras) ** 2)

# Bereken de LAI voor elke dag in het jaar
LAI_grasland_vals = LAI_grasland(days)
LAI_loofbos_vals = LAI_loofbos(days)
LAI_naaldbos_vals = LAI_naaldbos(days)
LAI_mais_vals = LAI_mais(days)
LAI_suikerbieten_vals = LAI_suikerbieten(days)
LAI_aardappel_vals = LAI_aardappel(days)
LAI_graan_vals = LAI_graan(days)
LAI_raaigras_vals = LAI_raaigras(days)

# Plot de resultaten
plt.figure(figsize=(14, 8))
plt.plot(days, LAI_grasland_vals, label='Grasland')
plt.plot(days, LAI_loofbos_vals, label='Loofbos')
plt.plot(days, LAI_naaldbos_vals, label='Naaldbos')
plt.plot(days, LAI_mais_vals, label='Maïs')
plt.plot(days, LAI_suikerbieten_vals, label='Suikerbieten')
plt.plot(days, LAI_aardappel_vals, label='Aardappel')
plt.plot(days, LAI_graan_vals, label='Graan')
plt.plot(days, LAI_raaigras_vals, label='Engels Raaigras')
plt.xlabel('Dag van het jaar')
plt.ylabel('LAI')
plt.title('LAI als functie van de dag in het jaar')
plt.legend()
plt.grid(True)
plt.show()


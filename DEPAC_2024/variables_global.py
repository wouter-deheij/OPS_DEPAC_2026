import numpy as np

dwat = 0.21e-4 #! diffusion coefficient of water vapour (m2/s)
dO3  = 0.13e-4 #! diffusion coefficient of ozon (m2/s)
iopt_debug = 0 #! write output (1) or not (0) for debugging purposes

compnam = 'NH3'  # Component name, e.g., NH3 for ammonia. Other options: NO, NO2, HNO3, O3, SO2
day_of_year = 150  # Day of the year, e.g., 150th day
lat = 52.0  # Latitude in degrees, Northern Hemisphere
t = 15.0  # Temperature in Celsius
lu = 9  # Land use type index -- 1 = grass, 2 = arable land, 3 = permanent crops, 4 = coniferous forest, 5 = deciduous forest, 6 = water, 7 = urban, 8 = other i.e. short grassy area
ust = 0.5  # Friction velocity (m/s)
rh = 70 # Relative humidity (%)
nwet = 0  # Wetness indicator: 0 for dry , 1 for wet, 9 for snow
iratns = 2  # Index for NH3/SO2 ratio: 2 for high NH3/SO2
rc_tot = None  # Initial total canopy resistance, to be 
catm = 4  # Current atmospheric NH3 concentration (ug/m3) - 6.9 is gemiddelde OPS-2022

# Optional parameters for advanced calculations
c_ave_prev_nh3 = 30.0  # Previous period averaged NH3 concentration (ug/m3)
c_ave_prev_so2 = 5.0  # Previous period averaged SO2 concentration (ug/m3)
gamma_soil_water_fac = 1.0  # Gamma soil water factor
rc_eff = None  # Effective total canopy resistance, to be calculated

#LAI/SAI_present is fixed. IT's a boolean that is set based on lai/sai calculation in each function
#LAI_present #! leaves are present for current land use type
#SAI_present #! vegetation is present for current land use type

# --------------------------------------GraphSOLARRADIATTION--------------------------------------------------------------------

# Constants for solar irradiance calculations and to be used in GraphSOLARRADIATION.py
top_of_atmosphere_PAR = 600  # Approximate PAR (400-700 nm) at the top of the atmosphere (W/m^2)
near_infrared_constant = 720  # 720 = solar constant - 600 (for NIR calculation)
glrad = 200.0  # Global radiation (W/m2)
sinphi = 0.5  # Sine of the solar elevation angle
pres = 1013.25  # Standard sea level pressure in hPa
pres_0 = 1013.25  # can be varied to see effect of Pressure
QTSI = 1320 # W/m2. QTSI : total solar irradiance = 1320 W/m2. T


# --------------------------------------GraphXXXXXXX--------------------------------------------------------------------

# parameters to use to make the graphs
Output_DEPAC = 1 # Kies de output die geplot moet worden: 1 = rc_tot, 2 = ccomp_tot, 3 = rc_eff

# --------------------------------------m_RaRbRC--------------------------------------------------------------------

# Parameters to be used in m_RaRbRc.py
z = 10.0  # Height of measurement (m) - deafauld 10 of 8 meter
k = 0.4  # von Kármán constant
# Schmidt number for water vapor: Approximately 0.60, 
# Schmidt Number Ammonia (NH₃): Approximately 0.63 
# Nitric Oxide (NO): Approximately 0.60 
# Nitrogen Dioxide (NO₂): Approximately 0.78
Sc = 0.63  # Schmidt number 
N_pr = 0.72  # Prandtl number for air
Rc_m_RaRbRC = 30  # Canopy Resistance (s/m) - assumed constant for simplicity, in a future version we will use M_depac to calculate Rc
C = 5  # waarde is tussen de 3 en 7, default 5
N_pr = 0.72  # Prandtl number for air
# L = 100 # Waarde gebruikt in de Function for stability correction (psi_h) - Stabiel weer = 100, Monin-Obukhov lengte, is een belangrijke maatstaf die de stabiliteit van de atmosfeer aangeeft. 
# De waarde van L kan positief, negatief of oneindig zijn, afhankelijk van de stabiliteitscondities:

# Adjusted surface properties to avoid log domain errors -- Op termijn aanpassen naar land use parameters.
# the displacement height, typically 2/3 of the vegetation height for fully developed canopy flows.
# Surface roughness length describes the height at which the wind speed theoretically reduces to zero due to surface obstacles like vegetation, buildings, etc.
# z0 is typcal 1/10 of the true height.

environments = {    
    'Lakes': {'d': 0.0, 'z0': 0.001, 'Rc': 100},
    'Open Sea': {'d': 0.0, 'z0': 0.01, 'Rc': 100},
    'Grassland': {'d': 0.0, 'z0': 0.03, 'Rc': 32},
    'Large city': {'d': 6.0, 'z0': 1.8, 'Rc': 100},
    'Small city': {'d': 2.0, 'z0': 1.2, 'Rc': 100},
    'Coniferous': {'d': 4.0, 'z0': 0.4, 'Rc': 50},
    'Deciduous': {'d': 6.0, 'z0': 1.0, 'Rc': 35},
    'Arable (small)': {'d': 0.5, 'z0': 0.07, 'Rc': 80},
    'Arable (large)': {'d': 1.5, 'z0': 0.2, 'Rc': 80},
    'Sand / Beach': {'d': 0.0, 'z0': 0.0003, 'Rc': 80},
    'Dunes': {'d': 0.0, 'z0': 0.05, 'Rc': 30}
}

# Stability-specific parameters (psi_h) and # Select the stability class
stability_classes = {
    'Zeer stabiel': {'L': 200},
    'Stabiel': {'L': 100},
    'Neutraal': {'L': np.inf},
    'Onstabiel': {'L': -100},
    'Zeer onstabiel': {'L': -50}
}
stability = 'Neutraal'  # Can be changed to other classes
L = stability_classes[stability]['L']

# Davenport classification of terrain roughness (Davenport et al., 2000) - z0 value in [m]
# https://www.researchgate.net/profile/Sue-Grimmond/publication/224001525_Estimating_the_roughness_of_cities_and_sheltered_country/links/5455133c0cf2cf51647dd166/Estimating-the-roughness-of-cities-and-sheltered-country.pdf
# Roughly open Rough            0,1     Moderately open country with occasional obstacles (e.g. isolated low buildings or trees) at relative horizontal separations of at least 20 obstacle heights.
# Rought                        0,25    Scattered obstacles (buildings) at relative distances of 8–12 obstacle heights for low solid objects (e.g. buildings)
# Very rough                    0,5     Area moderately covered by low buildings at relative separations of 3–7 obstacle heights and no high trees.
# Skimming                      1.0     Densely built-up area without much building height variation.
# Chaotic                       2.0     City centres with mix of low and high-rise buildings.

# ONDERSTAANDE WORDT NIET MEER GEBRUIKT, DE RA en RB WAARDEN ZIJN OOK NIET CORRECT
# RA EN RB WAARDE ZIJN AFHANKELIJK VAN DE WINDSNELHEID
# SELECT THE CORRECT ra or rb VALUE BASED ON THE ARRAY (INDEX CORRESPOND WITH lu value)
def get_Ra_value(lu):               # Aerodynamic resistance (s/m) 
    # Controleer of lu binnen de geldige range ligt
    if 1 <= lu <= 9:
        Ra_per_lu = [12, 12, 20, 25, 25, 8, 15, 12, 12]  # Voorbeeldwaarden voor Ra
        return Ra_per_lu[lu - 1]  # Omdat lijstindexering start bij 0, moeten we lu-1 gebruiken
    else:
        raise ValueError("Landgebruikstype (lu) moet een waarde zijn tussen 1 en 9.")
ra=get_Ra_value(lu)
print("ra=",get_Ra_value(lu))
def get_Rb_value(lu):               # Boundary layer resistance (s/m) 
    # Controleer of lu binnen de geldige range ligt
    if 1 <= lu <= 9:
        Rb_per_lu = [35, 35, 50, 80, 80, 65, 40, 35, 35]  # Voorbeeldwaarden voor Rb
        return Rb_per_lu[lu - 1]  # Omdat lijstindexering start bij 0, moeten we lu-1 gebruiken
    else:
        raise ValueError("Landgebruikstype (lu) moet een waarde zijn tussen 1 en 9.")
rb=get_Rb_value(lu)
print("rb=",get_Rb_value(lu))

# --------------------------------------m_deposition-------------------------------------------------------------------

# parameters die afhankelijk zijn van land use index worden hier opgezocht.
# the displacement height, typically 2/3 of the vegetation height for fully developed canopy flows.
def get_d_value(lu):
    # Controleer of lu binnen de geldige range ligt
    if 1 <= lu <= 9:
        d_per_lu = [0.02, 0.5, 2, 5, 5, 0.01, 5, 0.5, 0.02]  # Voorbeeldwaarden voor d
        return d_per_lu[lu - 1]  # Omdat lijstindexering start bij 0, moeten we lu-1 gebruiken
    else:
        raise ValueError("Landgebruikstype (lu) moet een waarde zijn tussen 1 en 9.")
d=get_d_value(lu)
print("d=",get_d_value(lu))

# Surface roughness length describes the height at which the wind speed theoretically reduces to zero due to surface obstacles like vegetation, buildings, etc. It's a measure of the "drag" or "roughness" the surface imposes on the flow.
def get_z0_value(lu):
    # Controleer of lu binnen de geldige range ligt
    if 1 <= lu <= 9:
        z0_per_lu = [0.01, 0.1, 0.5, 1, 1, 0.01, 1.0, 0.1, 0.01]  # Voorbeeldwaarden voor z0
        return z0_per_lu[lu - 1]  # Omdat lijstindexering start bij 0, moeten we lu-1 gebruiken
    else:
        raise ValueError("Landgebruikstype (lu) moet een waarde zijn tussen 1 en 9.")
z0=get_z0_value(lu)
print("z0=",get_z0_value(lu))
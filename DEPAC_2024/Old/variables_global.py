
#Example input parameters for the depac function
dwat = 0.21e-4 #! diffusion coefficient of water vapour (m2/s)
dO3  = 0.13e-4 #! diffusion coefficient of ozon (m2/s)
iopt_debug = 0 #! write output (1) or not (0) for debugging purposes


compnam = 'NH3'  # Component name, e.g., NH3 for ammonia. Other options: NO, NO2, HNO3, O3, SO2
day_of_year = 150  # Day of the year, e.g., 150th day
lat = 52.0  # Latitude in degrees, Northern Hemisphere
t = 25.0  # Temperature in Celsius
lu = 1  # Land use type index -- 1 = grass, 2 = arable land, 3 = permanent crops, 4 = coniferous forest, 5 = deciduous forest, 6 = water, 7 = urban, 8 = other i.e. short grassy area

ust = 0.5  # Friction velocity (m/s)
glrad = 200.0  # Global radiation (W/m2)
sinphi = 0.5  # Sine of the solar elevation angle
rh = 70  # Relative humidity (%)
nwet = 1  # Wetness indicator: 0 for dry , 1 for wet, 9 for snow
iratns = 2  # Index for NH3/SO2 ratio: 2 for high NH3/SO2
rc_tot = None  # Initial total canopy resistance, to be calculated

# Optional parameters for advanced calculations
c_ave_prev_nh3 = 30.0  # Previous period averaged NH3 concentration (ug/m3)
c_ave_prev_so2 = 5.0  # Previous period averaged SO2 concentration (ug/m3)
catm = 16.0  # Current atmospheric NH3 concentration (ug/m3)
gamma_soil_water_fac = 1.0  # Gamma soil water factor
ra = 100  # Aerodynamic resistance (s/m)
rb = 50  # Boundary layer resistance (s/m)
rc_eff = None  # Effective total canopy resistance, to be calculated

# Constants for solar irradiance calculations
top_of_atmosphere_PAR = 600  # Approximate PAR (400-700 nm) at the top of the atmosphere (W/m^2)
near_infrared_constant = 720  # 720 = solar constant - 600 (for NIR calculation)


#####
#maybe set to true or false?!?!? FIX / DOUBLECHECK below!!!!!!
#LAI_present #! leaves are present for current land use type
#SAI_present #! vegetation is present for current land use type
# STILL TO BE VALIDATES IS HOW THE FUNCTIONS ARE INTEGRATED IN THE DEPAC MODEL
# WHEN BACKTESTING, ESPECIALLY FOCUS ON HOW lAi/sai_PRESENT ARE CALCULTED AND USED IN VARIOUS FUNCTIONS!

import variables_global as varglob
import numpy as np
import math


# functie is correct! ook even functie betekenis toegevoegd
def par_dir_diff(glrad, sinphi, pres, pres_0):
    #meaning equations:
    #fn              = near-infrared direct beam fraction (dimensionless)
    #fv              = PAR direct beam fraction (dimensionless)
    #ratio           = ratio measured to potential solar radiation (dimensionless)
    #rdm             = potential direct beam near-infrared radiation (W m-2); "potential" means clear-sky
    #rdn             = potential diffuse near-infrared radiation (W m-2)
    #rdu             = visible (PAR) direct beam radiation (W m-2)
    #rdv             = potential visible (PAR) diffuse radiation (W m-2)
    #rn              = near-infrared radiation (W m-2)
    #rv              = visible radiation (W m-2)
    #ww              = water absorption in the near infrared for 10 mm of precipitable water

    # in original top of atmosphere is just hardcoded 600
    # pres is set to be the same as pres_0, also in fortran.
    rdu = varglob.top_of_atmosphere_PAR * np.exp(-0.185 * (pres / pres_0) / sinphi) * sinphi

    # Calculate potential visible diffuse radiation
    rdv = 0.4 * (varglob.top_of_atmosphere_PAR - rdu) * sinphi

    # Calculate water absorption in the near-infrared for 10 mm of precipitable water
    ww = varglob.QTSI * 10 ** (-1.195 + 0.4459 * np.log10(1.0 / sinphi) - 0.0345 * (math.log10(1.0 / sinphi)) ** 2)

    # Calculate potential direct beam near-infrared radiation
    rdm = (varglob.near_infrared_constant * np.exp(-0.06 * (pres / pres_0) / sinphi) - ww) * sinphi

    # Calculate potential diffuse near-infrared radiation
    rdn = 0.6 * (varglob.near_infrared_constant - rdm - ww) * sinphi

    # Compute visible and near-infrared radiation
    rv = np.maximum(0.1, rdu + rdv)
    rn = np.maximum(0.01, rdm + rdn)

    # Compute ratio between input global radiation and total radiation computed here
    ratio = np.minimum(0.9, glrad / (rv + rn))

    # Calculate total visible radiation
    sv = ratio * rv

    # Calculate fraction of PAR in the direct beam
    fv = np.minimum(0.99, (0.9 - ratio) / 0.7)  # Help variable
    fv = np.maximum(0.01, rdu / rv * (1.0 - fv ** 0.6667))  # Fraction of PAR in the direct beam

    # Compute direct and diffuse parts of PAR
    par_dir = fv * sv
    par_diff = sv - par_dir

    return par_dir, par_diff


# functie klopt nu. LAI/SAI_present wordt nu in deze functie berekend (true of false).
def rc_comp_point(compnam, lu, day_of_year, t, catm, c_ave_prev_nh3, c_ave_prev_so2, gamma_soil_water_fac, gw, gstom, gsoil_eff, gc_tot,lat):
    gamma_stom_c_fac = [362, 362, 362, 362, 362, -999, -999, 362, -999]

    lai, sai = rc_lai(day_of_year, lat, lu)
    LAI_present = lai > 0.0
    SAI_present = sai > 0.0

    # Temperature conversion based on land use
    if lu == 6:
        tk = rc_temp_water(day_of_year)  # Assuming rc_temp_water is a function that provides the temperature in Kelvin
    else:
        tk = t + 273.15  # Convert from Celsius to Kelvin

    tfac = (2.75e15 / tk) * math.exp(-1.04e4 / tk)

    if compnam in ['NO', 'NO2', 'O3', 'SO2']:
        ccomp_tot = 0.0
    elif compnam == 'NH3':
        # Calculate stomatal compensation if leaves are present
        if LAI_present and c_ave_prev_nh3 > 0.0:
            gamma_stom = gamma_stom_c_fac[lu] * c_ave_prev_nh3 * 4.7 * math.exp(-0.071 * t)
            cstom = max(0.0, gamma_stom * tfac)
        else:
            cstom = 0.0

        # Calculate external leaf compensation if vegetation is present
        if SAI_present and c_ave_prev_nh3 > 0.0 and c_ave_prev_so2 > 0.0:
            gamma_w = -850.0 + 1840.0 * catm * math.exp(-0.11 * t)
            co_dep_fac = 1.12 - 1.32 * ((c_ave_prev_so2 / 64.0) / (c_ave_prev_nh3 / 17.0))
            co_dep_fac = max(0.0, co_dep_fac)
            gamma_w = co_dep_fac * gamma_w
            cw = max(0.0, gamma_w * tfac)
        elif SAI_present:
            gamma_w = -850.0 + 1840.0 * catm * math.exp(-0.11 * t)
            cw = max(0.0, gamma_w * tfac)
        else:
            cw = 0.0

        # Calculate soil compensation point
        if lu == 6:  # Specific handling for water surfaces or land type 6
            if gamma_soil_water_fac >= 0:
                gamma_soil = gamma_soil_water_fac
            else:
                gamma_soil = abs(gamma_soil_water_fac) * c_ave_prev_nh3
            csoil = gamma_soil * tfac
        else:
            csoil = 0.0

        # Calculate total compensation point
        ccomp_tot = (gw / gc_tot) * cw + (gstom / gc_tot) * cstom + (gsoil_eff / gc_tot) * csoil
    else:
        print('Error in subroutine rc_comp_point')
        print('Component', compnam, 'not supported')
        return None  # Exiting function to align with Fortran's stop

    return ccomp_tot


#gecheckt en is correct!
#rc_comp_point_rc_eff: calculate the effective resistance Rc based on one or more compensation points
def rc_comp_point_rc_eff(ccomp_tot, catm, ra, rb, rc_tot):
    # Check if the atmospheric concentration is equal to the total compensation point
    if catm != ccomp_tot:
        rc_eff = ((ra + rb) * ccomp_tot + rc_tot * catm) / (catm - ccomp_tot)
        print(rc_eff)
    else:
        # No flux, resistance undefined
        rc_eff = -9999.0
        print(rc_eff)
    return rc_eff


# gecheckt en is nu correct
# function: getting component specific parameters
def rc_getpar(compnam):
    # Define component specific parameters:
    diffc = None
    rsoil_wet = None
    rsoil_frozen = None
    ipar_snow = None
    rsoil = [None] * 9

    compnam = compnam.strip()

    if compnam == 'HNO3':
        pass  # No parameters needed for HNO3

    elif compnam == 'NO':
        diffc = 0.16e-4
        ipar_snow = 1
        rsoil_wet = rsoil_frozen = -999
        rsoil = [-999] * 5 + [2000, 1000, -999, 2000]

    elif compnam == 'NO2':
        diffc = 0.13e-4
        ipar_snow = 1
        rsoil_wet = rsoil_frozen = 2000
        rsoil = [1000] * 6 + [2000, 1000, 1000]

    elif compnam == 'O3':
        dO3 = 0.2e-4
        diffc = dO3
        ipar_snow = 1
        rsoil_wet = rsoil_frozen = 2000
        rsoil = [1000, 200, 200, 200, 200, 2000, 400, 400, 2000]

    elif compnam == 'SO2':
        diffc = 0.11e-4
        ipar_snow = 2
        rsoil_wet = 10
        rsoil_frozen = 500
        rsoil = [1000] * 5 + [10, 1000, 1000, 1000]

    elif compnam == 'NH3':
        diffc = 0.21e-4
        ipar_snow = 2
        rsoil_wet = 10
        rsoil_frozen = 1000
        rsoil = [100] * 5 + [10, 100, 100, 100]

    else:
        print(f'error in function rc_getpar')
        print(f'component {compnam} not supported')
        return None, None, None, None, [None] * 9  # Handling unsupported components similarly to Fortran's stop

    return diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil



#gecheckt en is correct
# rc_get_vpd: get vapour pressure deficit (kPa)
def rc_get_vpd(temp, relh):
    # Fit parameters for saturation vapor pressure (kPa) equation from Monteith (1973)
    a1 = 6.113718e-1
    a2 = 4.43839e-2
    a3 = 1.39817e-3
    a4 = 2.9295e-5
    a5 = 2.16e-7
    a6 = 3.0e-9

    # Calculate saturation vapor pressure (esat) in kPa at the given temperature
    esat = a1 + a2 * temp + a3 * temp ** 2 + a4 * temp ** 3 + a5 * temp ** 4 + a6 * temp ** 5

    # Compute the vapor pressure deficit
    vpd = esat * (1 - relh / 100)

    return vpd

#fixed it. now the value -9999.0 is returned if no value is given!
#rc_gsoil_eff: compute effective soil conductance
def rc_gsoil_eff(lu, sai, ust, nwet, t, rsoil, rsoil_wet, rsoil_frozen):
    # Assuming rc_rinc is previously defined function
    rinc = rc_rinc(lu, sai, ust)

    # Check for missing values in rinc, specifically looking for -9999.0
    if rinc is None or rinc == -9999.0:
        rsoil_eff = -9999.0
    else:
        if t < 0.0:
            # Frozen soil
            if rsoil_frozen is None or rsoil_frozen == -9999.0:
                rsoil_eff = -9999.0
            else:
                rsoil_eff = rsoil_frozen + rinc
        else:
            # Non-frozen soil
            if nwet == 0:
                # Dry soil
                if rsoil[lu] is None or rsoil[lu] == -9999.0:
                    rsoil_eff = -9999.0
                else:
                    rsoil_eff = rsoil[lu] + rinc
            elif nwet == 1:
                # Wet soil
                if rsoil_wet is None or rsoil_wet == -9999.0:
                    rsoil_eff = -9999.0
                else:
                    rsoil_eff = rsoil_wet + rinc
            else:
                raise ValueError(f"Programming error in rc_gsoil_eff: nwet can only be 0 or 1, got {nwet}")

    # Compute effective soil conductance
    if rsoil_eff > 0.0:
        gsoil_eff = 1.0 / rsoil_eff
    else:
        gsoil_eff = 0.0

    return gsoil_eff



# rc_gstom: compute stomatal conductance
def rc_gstom(compnam, lu, lai, glrad, sinphi, t, rh, diffc, LAI_present, dO3):
    # Initialize gstom
    gstom = 0.0

    if compnam.strip() == 'NO':
        # For NO, stomatal uptake is neglected:
        gstom = 0.0
    elif compnam.strip() in ['NO2', 'O3', 'SO2', 'NH3']:
        # Check if vegetation is present
        if LAI_present:
            if glrad > 0.0:
                vpd = rc_get_vpd(t, rh)
                gstom = rc_gstom_emb(lu, glrad, t, vpd, lai, sinphi)
                gstom *= diffc / dO3  # Adjusting Gstom which is derived for ozone
            else:
                gstom = 0.0
        else:
            # No vegetation; zero conductance (infinite resistance)
            gstom = 0.0
    else:
        raise ValueError("Error in subroutine rc_gstom: component {compnam} not supported")

    return gstom


#T was hoofdletter! aangepast naar t voor temperatuur! T and t waren in fortran ook anders. Wellicht verklaard dit de problemen rondom temp.
# rc_gstom_emb: stomatal conductance according to Emberson
def rc_gstom_emb(lu, glrad, t, vpd, lai, sinp):

    # original code from Lotos-Euros, TNO, M. Schaap (?)
    # updated and extended Aug 2009, RIVM, M.C. van Zanten
    #
    # code based on Emberson et al, 2000, Env. Poll., 403-413
    # notation conform Unified EMEP Model Description Part 1, ch 8
    #
    # in the calculation of F_light the modification of L. Zhang 2001, AE to the PARshade and PARsun
    # parametrizations of Norman 1982 are applied
    #
    # F_phen and F_SWP are set to 1
    #
    #       Land use types DEPAC versus Emberson (Table 5.1, EMEP model description)
    #       DEPAC                   Emberson
    #       1 = grass				GR = grassland
    #       2 = arable land			TC = temperate crops ( LAI according to RC = rootcrops)
    #       3 = permanent crops		TC = temperate crops ( LAI according to RC = rootcrops)
    #       4 = coniferous forest	CF = tempareate/boreal coniferous forest
    #       5 = deciduous forest	DF = temperate/boreal deciduous forest
    #       6 = water 				W  = water
    #       7 = urban				U  = urban
    #       8 = other				GR = grassland
    #       9 = desert				DE = desert
    #
    # Parameters: values from EMEP DO3SE.csv Jan 31st 2007 inputfile,
    # some values (mainly lu 4,5 and 8) updated compared to Emberson report.

    # Constants and parameters for different land use types (adjusted to zero-indexed Python arrays)
    F_min = np.array([0.01, 0.01, 0.01, 0.1, 0.1, -999., -999., 0.01, -999.])
    alpha = 4.57 * np.array([0.009, 0.009, 0.009, 0.006, 0.006, -999., -999., 0.009, -999.])
    Topt = np.array([26.0, 26.0, 26.0, 18.0, 20.0, -999., -999., 26.0, -999.])
    Tmin = np.array([12.0, 12.0, 12.0, 0.0, 0.0, -999., -999., 12.0, -999.])
    Tmax = np.array([40.0, 40.0, 40.0, 36.0, 35.0, -999., -999., 40.0, -999.])
    g_max = np.array([270., 300., 300., 140., 150., -999., -999., 270., -999.]) / 41000
    vpd_max = np.array([1.3, 0.9, 0.9, 0.5, 1.0, -999., -999., 1.3, -999.])
    vpd_min = np.array([3.0, 2.8, 2.8, 3.0, 3.25, -999., -999., 3.0, -999.])

    # Adjust the land use type index for zero-based indexing
    lu_index = lu - 1

    # Check if vegetation is present
    if lai > 0:
        # Correction factors for stomatal conductance
        sinphi = max(sinp, 0.0001)  # Ensure sinphi is not zero

        # Calculate PAR for sunlit and shaded leaves
        LAIsun = 2 * sinphi * (1 - np.exp(-0.5 * lai / sinphi))
        LAIshade = lai - LAIsun

        par_dir, par_diff = par_dir_diff(glrad, sinphi, varglob.pres, varglob.pres_0)

        if glrad > 200 and lai > 2.5:
            # PARshade = par_diff(par_diff) * np.exp(-0.5 * lai ** 0.8) + 0.07 * par_dir * (1.1 - 0.1 * lai) * np.exp(-sinphi)
            PARshade = par_diff * np.exp(-0.5 * lai ** 0.8) + 0.07 * par_dir * (1.1 - 0.1 * lai) * np.exp(
                -sinphi)
            PARsun = par_dir ** 0.8 * 0.5 / sinphi + PARshade
        else:
            PARshade = par_dir * np.exp(-0.5 * lai ** 0.7) + 0.07 * par_dir * (1.1 - 0.1 * lai) * np.exp(-sinphi)
            PARsun = par_dir * 0.5 / sinphi + PARshade

        # Assuming sinphi and LAI are defined earlier in your Python code
        if sinphi > 0:
            LAIsun = 2 * sinphi * (1 - np.exp(-0.5 * lai / sinphi))
            LAIshade = lai - LAIsun
        else:
            LAIsun = 0
            LAIshade = lai

        # Light influence
        F_light = (LAIsun * (1 - np.exp(-alpha[lu_index] * PARsun)) + LAIshade * (
                    1 - np.exp(-alpha[lu_index] * PARshade))) / lai
        F_light = max(F_light, F_min[lu_index])

        # Temperature influence
        bt = (Tmax[lu_index] - Topt[lu_index]) / (Topt[lu_index] - Tmin[lu_index])
        F_temp = ((t - Tmin[lu_index]) / (Topt[lu_index] - Tmin[lu_index])) * (
                    (Tmax[lu_index] - t) / (Tmax[lu_index] - Topt[lu_index])) ** bt
        F_temp = max(F_temp, F_min[lu_index])

        # Vapour pressure deficit influence
        F_vpd = min(1., ((1. - F_min[lu_index]) * (vpd_min[lu_index] - vpd) / (vpd_min[lu_index] - vpd_max[lu_index]) +
                         F_min[lu_index]))
        F_vpd = max(F_vpd, F_min[lu_index])

        # influence waterpotential PSI > PSI(0).
        F_swp = 1.

        #influence of phenology on stom. conductance
        #ignored for now in DEPAC since influence of F_phen on lu classes in use is negligible.
        #When other EMEP classes (e.g. med. broadleaf) are used f_phen might be too important to ignore
        F_phen = 1.
  
        # Combined environmental factor
        F_env = F_temp * F_vpd *F_swp
        F_env = max(F_env, F_min[lu_index])

        # Calculate stomatal conductance
        gsto = g_max[lu_index] * F_light * F_env *F_phen
        Gsto = lai * gsto  # Convert to conductance per m^2 surface area
    else:
        Gsto = 0.0

    return Gsto, F_swp, F_min, F_phen, F_vpd, F_env, F_light, F_temp

#gecheckt en is correct
#rc_gw: compute external conductance
def rc_gw(compnam, iratns, t, rh, nwet, sai):
    # Initialization
    gw = None  # To ensure that gw is defined before return

    # Calculate SAI_present
    SAI_present = sai > 0.0

    # Determine conductance based on component name
    if compnam.strip() == 'NO2':
        gw = rw_constant(2000)

    elif compnam.strip() == 'NO':
        gw = rw_constant(-999)  # Referencing Erisman et al, 1994 section 3.2.3

    elif compnam.strip() == 'O3':
        gw = rw_constant(1000)

    elif compnam.strip() == 'SO2':
        gw = rw_so2(t, nwet, rh, iratns)


    elif compnam.strip() == 'NH3':

        gw = rw_nh3_sutton(t, rh, SAI_present)

        if gw is not None:
            gw *= sai  # Convert from leaf resistance to canopy resistance by multiplying with SAI

    else:
        raise ValueError("Error in subroutine rc_gw: component {compnam} not supported")

    return gw



#rc_lai: compute one-sided leaf area index based on Simpson et al, EMEP status report 2003 + EMEP code
# even de class geupdate. verder geen aanpassingen tov eerdere versie
from dataclasses import dataclass

@dataclass
class LAIType:
    sgs50: int
    dsgs: float
    egs50: int
    degs: float
    laimin: float
    laimax: float
    s_lai_len: int
    e_lai_len: int


# Define LAI parameters for different land use types based on EMEP class
lai_parameters = [
    LAIType(0, 0.0, 366, 0.0, 2.0, 3.5, 140, 135),  # Grass
    LAIType(130, 0.0, 250, 0.0, 0.0, 4.2, 35, 65),  # Arable land
    LAIType(130, 0.0, 250, 0.0, 0.0, 4.2, 35, 65),  # Permanent crops
    LAIType(0, 0.0, 366, 0.0, 5.0, 5.0, 1, 1),      # Coniferous forest
    LAIType(100, 1.5, 307, -2.0, 0.0, 4.0, 20, 30), # Deciduous forest
    LAIType(-999, -999.0, -999, -999.0, -999.0, -999.0, -999, -999),  # Water
    LAIType(-999, -999.0, -999, -999.0, -999.0, -999.0, -999, -999),  # Urban
    LAIType(0, 0.0, 366, 0.0, 2.0, 3.5, 140, 135),  # Other
    LAIType(-999, -999.0, -999, -999.0, -999.0, -999.0, -999, -999)   # Desert
]

def rc_lai(day_of_year, lat, lu):
    if not (1 <= lu <= len(lai_parameters)):
        raise ValueError(f"Land use type 'lu' must be between 1 and {len(lai_parameters)}")

    lai_par = lai_parameters[lu-1]

    if lai_par.laimax == -999:
        return -999.0, -999.0

    sgs = round(lai_par.sgs50 + lai_par.dsgs * (lat - 50))
    egs = round(lai_par.egs50 + lai_par.degs * (lat - 50))

    if day_of_year < sgs or day_of_year > egs:
        lai = 0.0
    elif day_of_year <= sgs + lai_par.s_lai_len:
        lai = lai_par.laimin + (lai_par.laimax - lai_par.laimin) * (day_of_year - sgs) / lai_par.s_lai_len
    elif day_of_year >= egs - lai_par.e_lai_len:
        lai = lai_par.laimin + (lai_par.laimax - lai_par.laimin) * (egs - day_of_year) / lai_par.e_lai_len
    else:
        lai = lai_par.laimax

    # Calculate SAI based on land use
    if lu in {4, 5}:  # Forest types
        sai = lai + 1.0
    elif lu == 3:  # Permanent crops
        sai = lai + 0.5
    elif lu == 2:  # Arable land
        sai = max(5.0/3.5 * lai, lai + 1.5) if sgs <= day_of_year <= egs else lai
    else:
        sai = lai

    return lai, sai


# rc_rctot: compute total canopy (or surface) resistance Rc
# debugging textlines toegevoegd. Code zelfde gebleven
import logging
def rc_rctot(gstom, gsoil_eff, gw):
    """
    Calculate total canopy conductance and resistance.

    Parameters:
    - gstom (float): stomatal conductance (s/m)
    - gsoil_eff (float): effective soil conductance (s/m)
    - gw (float): external leaf conductance (s/m)

    Returns:
    - gc_tot (float): total canopy conductance (m/s)
    - rc_tot (float): total canopy resistance Rc (s/m)
    """
    # Calculate total canopy conductance
    gc_tot = gstom + gsoil_eff + gw

    # Debug output
    logging.debug(f"{gstom:.4e} {gsoil_eff:.4e} {gw:.4e} {gc_tot:.4e}")

    # Calculate total resistance, ensuring no total emission is allowed (gc_tot must not be <= 0)
    if gc_tot <= 0.0 or gw < 0.0:
        rc_tot = -9999.0
    else:
        rc_tot = 1.0 / gc_tot

    return gc_tot, rc_tot


# gecheckt en is correct
# rc_rinc: compute in canopy (or in crop) resistance
def rc_rinc(lu, sai, ust):
    
    # Empirical constants for the computation of rinc (in-canopy resistance)
    # Input/output variables:
    # lu          : land use class, lu = 1, ..., nlu
    # sai         : surface area index
    # ust         : friction velocity (m/s)
    # rinc        : in canopy resistance (s/m)

    # Local variables:
    # b           : empirical constant for computation of rinc (in canopy resistance)
    #              : (= 14 m-1 or -999 if not applicable)
    # h           : vegetation height (m)

    # Data arrays:
    # b           : empirical constant for computation of rinc (in canopy resistance)
    # h           : vegetation height (m)

    # b: empirical constant, h: vegetation height (m)
    b = [-999, 14, 14, 14, 14, -999, -999, -999, -999]
    h = [-999, 1, 1, 20, 20, -999, -999, -999, -999]

    # Compute Rinc only for arable land, permanent crops, forest; otherwise Rinc = 0:
    if b[lu - 1] > 0:
        # Check for u* > 0 (otherwise denominator = 0):
        if ust > 0.0:
            rinc = b[lu - 1] * h[lu - 1] * sai / ust
        else:
            rinc = 1000.0  # Large resistance value to simulate near-zero conductance
    else:
        if lu in [1, 8]:
            rinc = -999.0  # No deposition path for grass and other
        else:
            rinc = 0.0  # No in-canopy resistance

    return rinc

# gecheckt en is correct
# rc_snow: compute total canopy resistance in case of snow
def rc_snow(ipar_snow, t):
    # Local constant for snow resistance when parameterization is constant
    rssnow = 2000.0  # Constant resistance in case of snow for ipar_snow = 1

    # Choose parameterisation: constant or temperature-dependent
    if ipar_snow == 1:
        rc_tot = rssnow
    elif ipar_snow == 2:
        if t < -1.0:
            rc_tot = 500.0
        elif t > 1.0:
            rc_tot = 70.0
        else:  # Temperature between -1 and 1 inclusive
            rc_tot = 70.0 * (2.0 - t)
    else:
        raise ValueError(f"Programming error in function rc_snow: unknown value of ipar_snow: {ipar_snow}")

    return rc_tot


#rc_special: compute total canopy resistance in special cases
def rc_special(compnam, lu, t, ipar_snow, nwet, rc_snow, iopt_debug=0, ccomp_tot=None):
    # Initialize output values
    rc_tot = None
    ready = False
    # Handle the compensation point (ccomp_tot) if not provided
    if ccomp_tot is None:
        ccomp_tot = 0.0  # Default compensation point in special cases

    # Handle special cases based on component name
    if compnam.strip() == 'HNO3':
        # No separate resistances for HNO3; just one total canopy resistance:
        if t < -5.0 and nwet == 9:  # T < -5 C and snow
            rc_tot = 50.0
        else:  # all other circumstances
            rc_tot = 10.0
        ready = True

    elif compnam.strip() == 'NO':
        if lu == 6:  # water
            rc_tot = 2000.0
            ready = True
        elif nwet == 1:  # wet
            rc_tot = 2000.0
            ready = True
        elif nwet == 9:  # snow
            rc_tot = rc_snow(ipar_snow, t)
            ready = True

    elif compnam.strip() in ['NO2', 'O3', 'SO2', 'NH3']:
        # snow surface:
        if nwet == 9:
            rc_tot = rc_snow(ipar_snow, t)
            ready = True

    else:
        error_message = f"Error in subroutine rc_special: component {compnam} not supported"
        if iopt_debug >= 1:
            print(error_message)
        raise ValueError(error_message)

    # Optional debugging output
    if ready and iopt_debug >= 1:
        if rc_tot < 0:
            print(f"{-9999:.4e} {-9999:.4e} {-9999:.4e} {0.0:.4e}")
        else:
            print(f"{-9999:.4e} {-9999:.4e} {-9999:.4e} {1. / rc_tot:.4e}")

    return rc_tot, ready, ccomp_tot

# gecheckt. correct 
# nu ook grafieken maken via GraphTEMPERATURE 
# nog onbekend waar deze temperatuur voor wordt gebruikt.
# rc_temp_water: compute temperature for land use water
def rc_temp_water(day_of_year):
    # Calculate water temperature (K) using the provided parametrization formula
    tk = 286.2 + 8.34 * np.sin(2 * np.pi * (day_of_year - 115.1) / 365)
    return tk


# gecheckt en nu correct. duidelijkere
# rw_constant: compute constant external leaf conductance
def rw_constant(rw_val, SAI_present):
    # Check for valid input and vegetation presence
    if rw_val is not None:  # Assuming a way to handle "missing" like in Fortran
        if SAI_present:
            gw = 1.0 / rw_val  # Calculate conductance if vegetation is present
        else:
            gw = 0.0  # Set conductance to 0 if no vegetation
    else:
        gw = -999.0  # Return a specific error value if rw_val is missing

    return gw

#gecheckt. correct
#rw_nh3_sutton: compute external leaf conductance for NH3,following Sutton & Fowler, 1993
def rw_nh3_sutton(tsurf, rh, SAI_present):
    # Fixed SAI_grass value for Haarweg data
    sai_grass_haarweg = 3.5

    # Check if vegetation is present:
    if SAI_present:
        # External resistance according to Sutton & Fowler, 1993
        rw = 2.0 * math.exp((100.0 - rh) / 12.0) * sai_grass_haarweg

        # Check for frozen soil condition
        if tsurf < 0:
            rw = 200  # Resistance adjustment for frozen soil

        # Convert resistance to conductance
        gw = 1.0 / rw
    else:
        # No vegetation present
        gw = 0.0

    return gw


#gecheckt. en correct!
#rw_so2: compute external leaf conductance for SO2
def rw_so2(t, nwet, rh, iratns, SAI_present):
    # Check if vegetation is present:
    if SAI_present:
        if nwet == 0:  # Dry surface
            if t > -1.0:  # T > -1 C
                if rh < 81.3:
                    rw = 25000 * math.exp(-0.0693 * rh)
                else:
                    rw = 0.58e12 * math.exp(-0.278 * rh) + 10
            else:  # -5 C < T <= -1 C
                if t > -5.0:
                    rw = 200
                else:  # T <= -5 C
                    rw = 500
        else:  # Wet surface
            rw = 10  # See Table 5, Erisman et al, 1994 Atm. Environment, 0 is implemented as 10

        # Adjustment for very low NH3/SO2 ratio:
        if iratns == 3:
            rw += 50

        # Convert resistance to conductance:
        gw = 1.0 / rw
    else:  # No vegetation
        gw = 0.0

    return gw

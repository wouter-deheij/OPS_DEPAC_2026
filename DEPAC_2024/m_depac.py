
#importeer alle functies
from Functions import *
import variables_global as varglob

#dwat+d03 nu correct verwezen naar vairables. waarde ordegrootte veranderd
#Lai_present en sai_present werden niet gebruikt. weggehaald dus uit depac_func
#rc_eff is now always calculated. Removed the conditional part before.
def depac(compnam, day_of_year, lat, t, ust, glrad, sinphi, rh, nwet, lu, iratns, rc_tot,
          c_ave_prev_nh3=None, c_ave_prev_so2=None, catm=None, gamma_soil_water_fac=None,
          ra=None, rb=None, rc_eff=None, iopt_debug=0):
    """
    Compute total canopy (or surface) resistance Rc for gases, handling different configurations based on optional parameters.
    """
    
    print()
    print("CHECK OUTPUTS OF SUB-ROUTINES INSIDE DEPAC FUNCTION")

    # Compute one-sided leaf area index:
    lai, sai = rc_lai(day_of_year, lat, lu)
    print('LEAF AREA INDEX',lai,sai)

    # Get component specific parameters
    diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil = rc_getpar(compnam)
    print('COMPONENT SPECIFIC PARAMETERS',diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil)

    # Additional parameters needed for gstom
    dO3 = varglob.dO3  # Example value for O3 concentration (needs to be calculated or provided)

    # Set Rc (i.e., rc_tot) in special cases
    rc_tot, ready, ccomp_tot = rc_special(compnam, lu, t, ipar_snow, nwet, rc_snow, iopt_debug)
    print('RC IN SPECIAL CASES', rc_tot, ready, ccomp_tot)

    # If Rc is not set:
    if not ready:
        # External conductance
        gw = rc_gw(compnam, iratns, t, rh, nwet, sai)

        # Stomatal conductance
        LAI_present = lai > 0.0
        print('LAI PRESENT VALUE:',LAI_present)
        gstom = rc_gstom(compnam, lu, lai, glrad, sinphi, t, rh, diffc, LAI_present, dO3)
        print('GSTOM VALUE:',gstom)

        # Effective soil conductance
        gsoil_eff = rc_gsoil_eff(lu, sai, ust, nwet, t, rsoil, rsoil_wet, rsoil_frozen)
        print('EFFECTIVE SOIL CONDUCTANCE:',gsoil_eff)

        # Total canopy conductance (gc_tot) and resistance Rc (rc_tot)
        gc_tot, rc_tot = rc_rctot(gstom, gsoil_eff, gw)
        print('TOTAL CANOPY CONDUCTANCE AND RESISTANCE:',gc_tot, rc_tot)

        # Calculate compensation points and possibly effective Rc
        if c_ave_prev_nh3 is not None and c_ave_prev_so2 is not None and catm is not None and ccomp_tot is not None:
            ccomp_tot = rc_comp_point(compnam, lu, day_of_year, t, catm, c_ave_prev_nh3, c_ave_prev_so2, gamma_soil_water_fac, gw, gstom, gsoil_eff, gc_tot,lat)
            print('COMPENSATION POINT:',ccomp_tot)
            rc_eff = rc_comp_point_rc_eff(ccomp_tot, catm, ra, rb, rc_tot)
            print('EFFECTIVE RESISTANCE:',rc_eff)
            # if rc_eff is not None:
            # rc_eff = rc_comp_point_rc_eff(ccomp_tot, catm, ra, rb, rc_tot)
    print('OUTPUT OF DEPAC FUNCTION: ',rc_tot, ccomp_tot, rc_eff)
    return rc_tot, ccomp_tot, rc_eff


# Running the DEPAC function with the prepared inputs from varibles_global.py to test.
rc_tot, ccomp_tot, rc_eff = depac(
    compnam=varglob.compnam, day_of_year=varglob.day_of_year, lat=varglob.lat, t=varglob.t, ust=varglob.ust, glrad=varglob.glrad, sinphi=varglob.sinphi, rh=varglob.rh, nwet=varglob.nwet, lu=varglob.lu, iratns=varglob.iratns, rc_tot=varglob.rc_tot,
    c_ave_prev_nh3=varglob.c_ave_prev_nh3, c_ave_prev_so2=varglob.c_ave_prev_so2,
    catm=varglob.catm, gamma_soil_water_fac=varglob.gamma_soil_water_fac,
    ra=varglob.ra, rb=varglob.rb, rc_eff=varglob.rc_eff
)


# Print the outputs to understand the results
print()
print("INPUT PARAMETERS for m_depac.py ---------------------------------")
print("Compentnaam",varglob.compnam)
print("Component specifieke parameters", rc_getpar(varglob.compnam))
print("Temperatuur", varglob.t, 'graden celcius')
print("Dag van het jaar", varglob.day_of_year)
print("Land use type index", varglob.lu, '-- (1=grass, 2=arable land, 3=permanent crops, 4=coniferous forest, 5=deciduous forest, 6=water, 7=urban, 8=other)')
print("Previous Ammonia Concentration:", varglob.c_ave_prev_nh3)
print("Current Ammonia Concentration:", varglob.catm)
print("SO2 Concentration:", varglob.c_ave_prev_so2)
print()
print("OUTPUT PARAMETERS from m_depac.py ---------------------------------")
print("LAI & SAI:", rc_lai(varglob.day_of_year, varglob.lat, varglob.lu))
print("Total Canopy Resistance (Rc):", rc_tot)
print("Total Compensation Point (ccomp_tot):", ccomp_tot, '(nog goed controleren)')
print("Effective Total Canopy Resistance (Rc_eff):", rc_eff, '(nog goed controleren)')


#importeer alle functies
from Functions import *
from variables_global import *

def depac(compnam, day_of_year, lat, t, ust, glrad, sinphi, rh, nwet, lu, iratns, rc_tot,
          c_ave_prev_nh3=None, c_ave_prev_so2=None, catm=None, gamma_soil_water_fac=None,
          ra=None, rb=None, rc_eff=None, iopt_debug=0):
    """
    Compute total canopy (or surface) resistance Rc for gases, handling different configurations based on optional parameters.
    """

    # Compute one-sided leaf area index:
    lai, sai = rc_lai(day_of_year, lat, lu)

    # Check whether vegetation is present
    LAI_present = lai > 0.0
    SAI_present = sai > 0.0

    # Get component specific parameters
    diffc, rsoil_wet, rsoil_frozen, ipar_snow, rsoil = rc_getpar(compnam)

    # Additional parameters needed for gstom
    dwat = 0.01  # Example value for water vapor deficit (needs to be calculated or provided)
    dO3 = 0.2  # Example value for O3 concentration (needs to be calculated or provided)

    # Set Rc (i.e., rc_tot) in special cases
    rc_tot, ready, ccomp_tot = rc_special(compnam, lu, t, ipar_snow, nwet, rc_snow, iopt_debug)

    # If Rc is not set:
    if not ready:
        # External conductance
        gw = rc_gw(compnam, iratns, t, rh, nwet, sai)

        # Stomatal conductance
        gstom = rc_gstom(compnam, lu, lai, glrad, sinphi, t, rh, diffc, dwat, dO3)

        # Effective soil conductance
        gsoil_eff = rc_gsoil_eff(lu, sai, ust, nwet, t, rsoil, rsoil_wet, rsoil_frozen)

        # Total canopy conductance (gc_tot) and resistance Rc (rc_tot)
        gc_tot, rc_tot = rc_rctot(gstom, gsoil_eff, gw)

        # Calculate compensation points and possibly effective Rc
        if c_ave_prev_nh3 is not None and c_ave_prev_so2 is not None and catm is not None and ccomp_tot is not None:
            ccomp_tot = rc_comp_point(compnam, lu, day_of_year, t, catm, c_ave_prev_nh3, c_ave_prev_so2, gamma_soil_water_fac, gw, gstom, gsoil_eff, gc_tot, ccomp_tot)

            if rc_eff is not None:
                rc_eff = rc_comp_point_rc_eff(ccomp_tot, catm, ra, rb, rc_tot)
    #print(rc_tot, ccomp_tot, rc_eff)
    return rc_tot, ccomp_tot, rc_eff

#Running the depac function with the prepared inputs
rc_tot, ccomp_tot, rc_eff = depac(
    compnam, day_of_year, lat, t, ust, glrad, sinphi, rh, nwet, lu, iratns, rc_tot,
    c_ave_prev_nh3=c_ave_prev_nh3, c_ave_prev_so2=c_ave_prev_so2,
    catm=catm, gamma_soil_water_fac=gamma_soil_water_fac,
    ra=ra, rb=rb, rc_eff=rc_eff
)

# Print the outputs to understand the results
print()
print("INPUT PARAMETERS")
print("Compentnaam",compnam)
print("Component specifieke parameters", rc_getpar(compnam))
print("Temperatuur", t,'graden celcius')
print("Dag van het jaar", day_of_year)
print("Land use type index", lu,'-- (1=grass, 2=arable land, 3=permanent crops, 4=coniferous forest, 5=deciduous forest, 6=water, 7=urban, 8=other)')
print("Previous Ammonia Concentration:", c_ave_prev_nh3)
print("Current Ammonia Concentration:", catm)
print("SO2 Concentration:", c_ave_prev_so2)
print()
print("OUTPUT PARAMETERS")
print("Total Canopy Resistance (Rc):", rc_tot)
print("Total Compensation Point (ccomp_tot):", ccomp_tot,'(functie werkt nog niet)') 
print("Effective Total Canopy Resistance (Rc_eff):", rc_eff,'(functie werkt nog niet)')
# Below the introduction / model explanation text from the original fortran file


!-------------------------------------------------------------------------------------------------------------------------------
!
! This program is free software: you can redistribute it and/or modify
! it under the terms of the GNU General Public License as published by
! the Free Software Foundation, either version 3 of the License, or
! (at your option) any later version.
!
! This program is distributed in the hope that it will be useful,
! but WITHOUT ANY WARRANTY; without even the implied warranty of
! MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
! GNU General Public License for more details.
!
! You should have received a copy of the GNU General Public License
! along with this program.  If not, see <http://www.gnu.org/licenses/>.
!
!************************************************************************
! 2013-09-17: this version has been derived from the 'hybrid' version
!             depac_GCN2010, which consisted of a shell around version
!             depac311 (for NH3) and depac33 (for other species).
!             In this version, only depac311 has been retained, with some
!             bug fixes,
! 2021-09-06: version 4.3 (see below for details)
!************************************************************************

!************************************************************************
!  DESCRIPTION        : In this subroutine the canopy or surface resistance Rc
!                       is parameterised.
!
! Documentation by Ferd Sauter, Mar 2009.
! Deposition fluxes are computed using one of the following resistance approaches;
! Note that, with the appopriate definitions (see below), B and C are totally equivalent.
!
!           A: classical approach        !     B: with compensation points       ! C: with total
!                                        !                                       !    compensation point
!   zr ---------------------------- Catm !  zr ---------------------------- Catm !  zr --------- Catm
!                 |         |            !                |                      !         |
!                 Ra        |            !                Ra                     !         Ra
!                 |         | F          !                |                      !         |
!                 Rb        |            !                Rb                     !         Rb
!                 |         V            !                |                      !         |
!   z0 ---------------------------- Cc   !  z0 ---------------------------- Cc   !  z0 --------- Cc
!       |      |      |     |            !     |        |           |            !         |
!       |     Rinc    |     |            !     |       Rinc         |            !        Rc
!       |      |      |     | F          !     |        |           |            !         |
!       Rw   Rsoil   Rstom  |            !    Rw       Rsoil       Rstom         !     --------- Ccomp_tot
!       |      |      |     |            !     |        |           |            !
!       |      |      |     V            !--- Cw ---- Csoil ---- Cstom     !
!   zs ---------------------------- C=0  !
!
!   zr       : reference height (m)
!   z0       : roughness length (m)
!   zs       : surface height (m)
!   Catm     : atmospheric concentration (ug/m3)
!   Cc       : concentration at canopy top (ug/m3)
!   Cw       : external leaf surface water concentration (compensation point) (ug/m3)
!   Csoil    : soil concentration (compensation point) (ug/m3)
!   Cstom    : stomatal concentration (compensation point) (ug/m3)
!   Ccomp_tot: total compensation point (weighed average of separate compensation points) (ug/m3)
!   F        : flux (ug/(m2 s))
!   Ra       : aerodynamic resistance (s/m)
!   Rb       : boundary layer resistance (s/m)
!   Rw       : external leaf resistance (s/m)
!   Rinc     : in canopy resistance (s/m)
!   Rsoil    : soil resistance (s/m)
!   Rsoil_eff: effective soil resistance, Rsoil_eff = Rinc + Rsoil (s/m)
!   Rstom    : stomatal resistance (s/m)
!   Rc       : total canopy or surface resistance (s/m) 1/Rc = 1/Rw + 1/Rsoil_eff + 1/Rstom
!   vd       : deposition velocity (m/s)
!   ve       : exchange velocity (deposition or emission) (m/s)
!   H        : layer height of numerical model
!
!    A. classical approach             !  B and C. compensation points
!                                      !
!  1     1         1          1        !  1     1         1          1
! -- = ---- + ----------- + -----      ! -- = ---- + ----------- + -----
! Rc     Rw    Rsoil_eff    Rstom      ! Rc    Rw    Rsoil_eff    Rstom
!                                      !
! deposition velocity:                 ! exchange velocity (deposition or emission):
! vd = 1/(Ra + Rb + Rc)                ! ve = 1/(Ra + Rb + Rc)
!                                      !
!                                      ! Separate fluxes over external leaf, soil and stomata (B) equal total flux
!                                      ! between Cc and Ccomp_tot (C):
!                                      !
!                                      !  (Cc - Cw  )    (Cc - Csoil)    (Cc - Cstom)   (Cc - Ccomp_tot)
!                                      !  ------------ + ------------ +  ------------ = ----------------  <=> (Cc-terms cancel)
!                                      !     Rw         Rsoil_eff         Rstom             Rc
!                                      !
!                                      !  1                1              1              1
!                                      ! --- Ccomp_tot = ---- Cw + --------- Csoil + ----- Cstom.
!                                      !  Rc             Rw        Rsoil_eff         Rstom
!                                      !
! F = -vd*Catm                         ! F = -ve*[Catm - Ccomp_tot]
!                                      !
! Mass balance:                        ! Mass balance:
!                                      !
!   dCatm                              !   dCatm
! H ----- = F = -vd*Catm,              ! H ----- = F = -ve*[Catm - Ccomp_tot],
!    dt                                !    dt
!                                      !
! with solution:                       ! with solution (assuming Ccomp_tot constant):
!                                      !
! Catm(t+dt) = Catm(t)*exp(-(vd/H)*dt) ! Catm(t+dt) = Ccomp_tot + [Catm(t) - Ccomp_tot]*exp(-(ve/H)*dt)
!
! Approach C' uses the same scheme as C (compensation point), but computes a
! effective total resistance Rc', such that the differential equation of approach A can be used
! (see rc_comp_point_rc_eff).
!
! Note that DEPAC is restricted to the computation of the canopy or surface resistance Rc (A)
! and (optionally) a total compensation point (B/C) and/or an effective Rc (C').
! Ra, Rb, deposition fluxes and new concentrations are computed outside DEPAC.
!
!  Different options available for:
!  -  calculating bulk stomatal resistance
!  -  calculating stomatal compensation point for NH3
!  -  parameterisation of external leaf resistance NH3
! see ipar_ variables below
!
!  -  Wetness indicator
!     nwet=0 dry
!     nwet=1 wet
!     nwet=9 snow
!
!  -  NH3/SO2 ratio
!     ratns=1 low ratio NH3/SO2
!     ratns=2 high ratio NH3/SO2
!     ratns=3 very low ratio NH3/SO2
!    see calling routine:
!     [SO2] < 0.5 then
!        iratns = 1 ! low
!     else
!        [NH3]/[SO2] < 0.02         -> iratns = 3 ! very low
!        [NH3]/[SO2] > 2            -> iratns = 2 ! high
!        0.02 <= [NH3]/[SO2] <= 2   -> iratns = 1 ! low
!     endif
!
!  -  DEPAC is used for the following gaseous components:
!     HNO3, NO, NO2, O3, SO2, NH3.
!     In this version of DEPAC, component numbers are not used anymore, only names
!     (only upper case!).
!
! In order to prevent problems with typing errors in the call to DEPAC or
! when new species are introduced into DEPAC,
! the following CASE construct is used throughout this module; this means that
! if a new species is introduced, all these CASE constructs have to be wended.
! select case(trim(compnam))
! case('HNO3')
! case('NO')
! case('NO2')
! case('O3')
! case('SO2')
! case('NH3')
! case default
!    print *, 'error in subroutine ... '
!    print *, 'component ',trim(compnam),' not supported'
!    stop
! end select
!
! For convenience, case entries may be combined, e.g. case('NO','NO2').
! In fact, this type of CASE construct is the only allowed construct where compnam may occur.
!
!****************************************************************************************
!     missing deposition path
!****************************************************************************************
! A missing deposition path (e.g. deposition via stomata for land use "water") is
! represented by parameter values of -999;
! a logical function "missing" is available to check whether a parameter value
! corresponds to a missing deposition path or not.
! The effect of a missing deposition path is that the corresponding conductance is set to 0.
!
! Note that in previous versions of DEPAC, the value -1000 was also (mis)used to
! represent a missing deposition path (probably to avoid rounding error problems
! when checking parameter_value < -999). This use of -1000 has been banned; instead
! the logical function "missing"  uses an EPS (i.e. small value) band to avoid these
! problems with rounding errors.
!
! Missing output data for rc_tot is given a value of -9999; this means that DEPAC was not
! able to calculate a value for the total canopy resistance and that there is no deposition;
! the calling routine should check for this output value of -9999!
!
!****************************************************************************************
!     Land use types
!****************************************************************************************
!     DEPAC is based on RIVM/LBG land use data, 8 classes, plus 1 extra class
!     for special use:
!     1 = grass
!     2 = arable land
!     3 = permanent crops
!     4 = coniferous forest
!     5 = deciduous forest
!     6 = water
!     7 = urban
!     8 = other i.e. short grassy area
!     9 = desert  !used for N-Africa
!
! For the leaf area index LAI and stomatal resistance according to Emberson,
! land uses classes of Emberson are used:
! temp_conif, temp_decid, med_needle, med_broadleaf, temp_crop, med_crop, root_crop, moorland, grass,
! medscrub, wetlands, tundra, desert, water, ice, urban.
!
! Translation tables for leaf area index and for stomatal resistance (Rs) parameters are somewhat different,
! since the Emberson parameterisation of the growing season (needed for the LAI) for temperate crop
! was considered to be too short.
!
!         RIVM/LBG                        LAI Emberson        Rs Emberson
!     1 = grass                           grass               grass
!     2 = arable                          root_crop           temp_crop
!     3 = permanent crops                 root_crop           temp_crop
!     4 = coniferous forest               temp_conif          temp_conif
!     5 = deciduous forest                temp_decid          temp_decid
!     6 = water                           water               water
!     7 = urban                           urban               urban
!     8 = other i.e. short grassy area    grass               grass
!     9 = desert                          desert              desert
!
! Note that in this version of DEPAC all translations have been done already
! and are directly seen in the appropriate values of the parameters used.
!
!  UPDATE HISTORY :
!    1994    , article Erisman & van Pul, Atm. Env.
!    ?       , Franka Loeve (Cap Volmac)
!    Jan 2003, Martien de Haan (ARIS): made single depac module.
!    ?       ,               ? (TNO) : added rc for O3
!    ?       ,               ? (TNO) : separate routines for each species.
!    Nov 2008, Ferd Sauter     (RIVM): v3.0 synthesis of OPS and LOTOS-EUROS versions of DEPAC
!    v3.0      model structure improved; common tasks in separate routines; documentation added
!              names have been changed for readability:
!
!              old name -> new name     : explanation
!              ----------------------------------------
!              rinc     -> rinc         : in canopy resistance (s/m)
!              rso      -> rsoil        : soil resistance, dry soil (s/m)
!              rswet    -> rsoil_wet    : soil resistance, wet soil (s/m)
!              rsfrs    -> rsoil_frozen : soil resistance, frozen soil (s/m)
!              rsoeff   -> rsoil_eff    : effective soil resistance, rsoil_eff = rinc + rsoil (s/m)
!              rext     -> rw           : external leaf resistance (s/m)
!              rs       -> rstom        : stomatal resistance (s/m)
!              rssnow   -> rssnow       : total canopy resistance Rc in case of snow (s/m)
!              rstot    -> rc_tot       : total canopy resistance Rc (s/m)
!              gscu     -> gw           : external leaf (or cuticular) conductance (m/s)
!              gsoeff   -> gsoil_eff    : effective soil conductance (m/s)
!              gs       -> gstom        : stomatal conductance (m/s)
!              gstot    -> gc_tot       : total canopy conductance (m/s)
!
!    10 Dec 2008, Ferd Sauter     (RIVM): v3.1 try-out version with new model structure;
!    v3.1         no calls to separate routines in subroutine depac, but all components
!                 are dealt with in subroutine depac.
!                 This version is NOT developed any further; depacv3.2 is developed from v3.0
!
!    11 Dec 2008, Ferd Sauter     (RIVM): v3.2 new model structure;
!    v3.2         in subroutine depac, calls are made to routines for separate conductances, e.g.
!                 for external, stomatal, soil conductance; the dependence on the components is
!                 placed inside these conductance-routines.
!
!    22 Jan 2009, Ferd Sauter     (RIVM): v3.3 bug fix in season dependency leaf area index;
!    v3.3         see function rc_lai. Older versions of this routine use a wrong numbering of
!                 land use types (no conversion to Olson land use types).
!                 rc_gstom_wes (Wesely) readability improved; routine gives the same results.
!
!    03 Feb 2009, Ferd Sauter     (RIVM): v3.4 Rsoil(NH3,urban) = 100 (was 1000).
!    v3.4
!
!    03 Feb 2009, Ferd Sauter     (RIVM): v3.5 Rinc(grass) = Inf (was 0).
!    v3.5
!
!    03 Feb 2009, Ferd Sauter     (RIVM): v3.6 stomatal compensation point and
!    v3.6         new parameterisation Rw.
!                 New routines:
!                     rc_comp_point (called from depac)
!                     rc_comp_point_rc_eff (called from depac)
!                     rw_nh3_sutton (called from rc_gw)
!                 New option ipar_rw_nh3.    (obsolete in final version MCvZ Nov 2009)
!                 New (optional) arguments of depac: see header of depac.
!
!    02 Mar 2009, Ferd Sauter     (RIVM): v3.7
!    v3.7         - added compensation point for external leaf;
!                   new parameterisation for Rw (routine rw_nh3_sutton replaces rw_nh3_rwk);
!                 - added compensation point for soil; value of compensation point
!                   set to zero, due to lack of data.
!                 - the same parameterisations as in v3.6 for gamma_stom (only new variable name)
!                 - Wesely for Rstom; note that the parameterisation for Rw is deduced using the Baldocchi
!                   parameterisation of Rstom; it was decided to change not everything in this version
!                   but to do it stepwise. See v3.8 for Baldocchi
!
!    10 Mar 2009, Ferd Sauter     (RIVM): v3.8
!    v3.8         - the same as v3.7, but Baldocchi for Rstom
!
!    24 Mar 2009, Ferd Sauter     (RIVM): v3.8.1 LAI in external leaf resistance
!    v3.8.1       gw = (lai/lai(grass)) * gw   (adjusted Oct 2009; lai -> sai and
!                 sai_grass scaling inside rw_nh3_sutton routine)
!
!    9 Apr 2009, Ferd Sauter     (RIVM): v3.8.2 bug fix in temperature
!    v3.8.2      correction factor Baldocchi BT
!
!    6 July 2009, Ferd Sauter    (RIVM): v3.9 call added to calculate Rstom with Emberson
!    v3.9
!
!    13 Aug 2009, Margreet van Zanten (RIVM): Emberson update, PARshade and PARsun added
!                 (Zhang et al., 2001 Ae 4463-4470 which is update of Norman, 1982
!
!    17 Aug 2009, Margreet van Zanten (RIVM): update gamma parametrization according to
!                 submitted version of Wichink Kruit, 2009  (implemented eq 15 and 14a + eq 12)
!
!    9  Sep 2009, Margreet van Zanten (RIVM): calc of PARdir and PARdiff in Emberson
!                 according to Weiss and Norman 1985
!
!    22 Sep 2009, Ferd Sauter (RIVM): gstom of Emberson scaled with diffc/dO3 (instead of
!    v3.10        erroneously with dwat)
!
!    24 Sep 2009, Margreet van Zanten (RIVM): choices made on lu classes, F_phen set to 1
!                  since described effect is negligible for chosen lu's
!
!    29 Sep 2009, Ferd Sauter (RIVM): Emberson parameterisation of leaf area index (rc_lai);
!                  new subroutine arguments for DEPAC: day_of_year and lat (latitude).
!
!    2 Oct  2009, Margreet van Zanten (RIVM): v3.10 Merged version of earlier version of 3.10 and 3.9.2
!                 Contains soil compensation point. Currently csoil = 0 for all lu's except lu = 6
!                 for which a basic parametrization for the calc. of csoil is added.
!                 In this parametrization no disctinction is made between salt and fresh water.
!
!    6 Oct 2009, Margreet van Zanten (RIVM): Distinction made between area index for stom. resistance (LAI)
!                and external resistance Rw (SAI = LAI + area index of stems and branches).
!                rw (external leaf resistance) scaled with fixed sai_grass value (valid for Haarweg data) instead of Gw
!                (external canopy resistance). Only Rw_nh3_sutton is scaled not Rw when it is freezing
!                Old logical vegetetation_present is splitted into LAI_present and SAI_present.
!
!    4 Nov 2009, Margreet van Zanten (RIVM): v3.11, all obsolete code (Wesely, Baldocchi, old LAI parameterisations)
!    v3.11       removed; functionally identical to DEPAC v3.10.
!
!    6 Nov 2009, Margreet van Zanten (RIVM): Differences between LE and OPS version of DEPAC straightened.
!    v3.11       Choice for either LE or OPS version, guided by description of DEPAC in Erisman et al, 1994.
!                Rw for NO set to -9999. instead of either LE or OPS option
!                Rc calculated for lu = 8 (other) is once more identical to the one for grass (rinc is missing instead of 0)
!
!    6 Nov 2009, version v3.11 renamed in depac.f90
!
!    25 Nov 2009, Margreet van Zanten (RIVM): bug fix for LE implementation
!    v3.11       ccomp_tot set to zero in rc_special to avoid use of outdated value of ccomp_tot when
!                calling depac routine for several components in a row (esp. NO after NH3),
!                ccomp_tot added as optional argument to rc_special routine
!
!   18 Dec 2009, Margreet van Zanten (RIVM): SAI for arable land (lu = 2) set to 0.5 outside growing season
!   v3.13        (instead of 0)
!
!   18 Dec 2009, depac.f90 renamed in depac_2010.f90
!
!   22 Dec 2009, Margreet van Zanten (RIVM): v3.14 -> copy of depac_2010.f90. Write statements for test output added
!   v3.14        from depac_313. Frozen version
!
!   22 Dec 2009, Margreet van Zanten (RIVM): v3.15 copy of 3.14, two comments related to Rinc added (see 3.13)
!   v3.15         small bug fixed in rw_constant and rc_rctot so that rw can be set to -9999. correctly
!
!   4 Jan 2010,  Margreet van Zanten (RIVM): depac_f90 and depac_3.11 merged, thus following bug fix dated Nov 25 2009
!   v3.11        in depac.f90 implemented in 3.11
!                bug fix for LE implementation
!                ccomp_tot set to zero in rc_special to avoid use of outdated value of ccomp_tot when
!                calling depac routine for several components in a row (esp. NO after NH3),
!                ccomp_tot added as optional argument to rc_special routine
!
!   04 Jan 2010, Ferd Sauter (RIVM): v3.16 is shell around versions 3.11 ('new' DEPAC for NH3 only)
!   v3.16        and 3.3 (old DEPAC for other species).
!                This file is constructed as follows:
!                module m_depac311
!                module m_depac33
!                module m_depac316
!
!   04 Jan 2010, Ferd Sauter (RIVM): iopt_debug -> optional writing of debug output
!   v3.16        added to m_depac311 and m_depac33 in this file
!
!   04 Jan 2010, Margreet van Zanten(RIVM): frozen version of depac v3.16, renamed in depac_GCN2010
!   depac_GCN2010
!
!   2013-09-17   this version has been derived from the 'hybrid' version
!   v3.18        depac_GCN2010, which consisted of a shell around version
!                depac311 (for NH3) and depac33 (for other species).
!                In this version, only depac311 has been retained, with some
!                bug fixes,
!
!   2021-07-07   Merge DEPAC versions used in ST & LT, move to OPS lib
!   v4.0         Codeposition/compensation point NH3 by Roy Wichink Kruit
!   v4.1         Enhancements from DEPAC OPS ST, small changes:
!                * remove get_version_depac
!                * add debugging info from ST via iopt_debug switch
!                * rename (m_)depac318 to (m_)depac
!   v4.2         Bugfix rc_temp_water
!   v4.3         gamma_soil_c_fac : replace by input parameter gamma_soil_water_fac.
!                If positive or zero, gamma_soil = gamma_soil_water_fac
!                If negative, gamma_soil = abs(gamma_soil_water_fac) * c_ave_prev_nh3
!                This replaces the fix by Marina Sterk for unrealistically high
!                re-emissions in runs with a single source.
!
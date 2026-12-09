/** Uitleg van het model: vergelijkingen, parameters en literatuur */
export function AboutPage() {
  return (
    <div className="results"><div className="about">
      <h2 style={{ marginTop: 0 }}>Over OPS·DEPAC 2026</h2>
      <p>
        Deze app berekent de droge depositie van gassen (NH₃, SO₂, NO₂, NO, O₃, HNO₃) met de module <b>DEPAC</b> (Deposition of Acidifying
        Compounds) zoals die in het RIVM-model <b>OPS</b> wordt gebruikt, plus de aerodynamische weerstand Ra en de grenslaagweerstand Rb uit OPS.
        De rekenkern is een regel-voor-regel vertaling van de Fortran-bron in OPS-LT (<code>m_depac.f90</code>, DEPAC v4.3 en
        <code> m_ops_resist_rek.f90</code>) en is getest tegen alle OPS-unit-tests.
      </p>

      <h2>Weerstandsmodel</h2>
      <pre className="eq">{`F   = −(C_atm − χ_comp) / (Ra + Rb + Rc)           flux (µg/m²/s), positief = depositie
v_d = 1 / (Ra + Rb + Rc)
1/Rc = g_c = g_w + g_stom + g_soil,eff              parallelle paden
χ_comp = (g_w·χ_w + g_stom·χ_stom + g_soil·χ_soil) / g_c
Rc_eff = ((Ra + Rb)·χ_comp + Rc·C_atm) / (C_atm − χ_comp)`}</pre>

      <h2>Aerodynamische en grenslaagweerstand (OPS)</h2>
      <pre className="eq">{`Ra(z) = 1/(κ u*) · [ ln(z/z0) − ψh(z/L) + ψh(z0/L) ]          κ = 0.4
ψh(ζ) = 2 ln((1 + √(1 − 16ζ))/2)                       ζ < 0 (instabiel)
ψh(ζ) = −0.7ζ − (0.75ζ − 10.72) e^(−0.35ζ) − 10.72     ζ ≥ 0 (stabiel)
Rb    = 2/(κ u*) · (Sc/Pr)^(2/3)                         Pr = 0.72; Sc: NH₃ 0.69, O₃ 0.88, overige 1.25 (OPS icnr = 1)
u*    = κ u(z) / [ ln(z/z0) − ψm(z/L) + ψm(z0/L) ]`}</pre>

      <h2>Externe geleiding g_w</h2>
      <pre className="eq">{`NH₃: Rw = 3.5 · 2 · exp((100 − RV)/12)  (Sutton & Fowler 1993; SAI Haarweg = 3.5);  g_w = SAI / Rw;  T < 0: Rw = 200
SO₂: droog RV < 81.3: Rw = 25000 e^(−0.0693 RV); anders 0.58e12 e^(−0.278 RV) + 10; nat 10; vorst 200/500
NO₂: Rw = 2000, O₃: Rw = 1000, NO: geen pad`}</pre>

      <h2>Stomataire geleiding g_stom (Emberson et al. 2000)</h2>
      <pre className="eq">{`g_stom = LAI · g_max · F_light · max(F_temp · F_vpd, F_min) · D_comp/D_O3
F_light uit PAR voor zon- en schaduwbladeren (Weiss & Norman 1985; Norman 1982; Zhang et al. 2001)`}</pre>

      <h2>Bodem</h2>
      <pre className="eq">{`g_soil,eff = 1/(Rsoil + Rinc),  Rinc = b · h · SAI / u*  (Van Pul & Jacobs 1993; b = 14 m⁻¹)
Gras/overig: geen bodempad. Nat: Rsoil_wet; T < 0: Rsoil_frozen. Sneeuw: Rc volgens rc_snow.`}</pre>

      <h2>Compensatiepunten NH₃ (Wichink Kruit et al. 2010)</h2>
      <pre className="eq">{`χ = Γ · (2.75·10¹⁵ / T) · exp(−1.04·10⁴ / T)               T in K
Γ_stom = 362 · C_NH3,prev · 4.7 · exp(−0.071 T)
Γ_w    = (−850 + 1840 · C_atm · exp(−0.11 T)) · max(0, 1.12 − 1.32 · (C_SO2/64)/(C_NH3/17))
Γ_soil = 430 voor water (watertemperatuur met jaarcyclus), anders 0`}</pre>

      <h2>Bladoppervlakte-index</h2>
      <p>LAI volgens EMEP (Simpson et al. 2003): lineaire toename vanaf het begin van het groeiseizoen, plateau en afname aan het eind; SAI = LAI + stengels/takken (bos +1, permanente teelt +0.5, akkerland +1.5).</p>

      <h2>Meteorologie voor de jaarflux</h2>
      <pre className="eq">{`zon:      sin φ = sin δ sin λ + cos δ cos λ cos(15°·(uur − 12))      δ volgens Spencer (1971)
straling: Q = f · max(0, 1041 sin φ − 69)                            helderhemel (Holtslag & Van Ulden 1983)
          f = maandnormaal De Bilt 1991–2020 / daggemiddelde helderhemel
bewolking: f = 1 − 0.75 (N/8)^3.4  →  N
stabiliteit: Pasquill–Turner (wind, straling/bewolking, dag/nacht);  1/L = a + b·log10(z0)  (Golder 1972)
T(uur)   = T_dag + (1.5 + 4f) · cos(2π(uur − 15)/24);  dampdruk constant over de dag → RV(uur)
u(uur)   = max(0.3, u_dag · (1 + 0.25 cos(2π(uur − 14)/24)))`}</pre>
      <p>Daggegevens: KNMI-station 260 De Bilt (2015–2025); 'klimatologie' is het gemiddelde over die jaren, ±7 dagen gladgestreken. Het daggegevensbestand bevat geen globale straling: ook in losse jaren is Q klimatologisch. Een neerslagdag (≥ 1 mm) maakt het oppervlak de hele dag nat (instelbaar), anders nat bij RV ≥ drempel. Jaarsom: F per uur × 3600 s, omgerekend naar kg N (of S) per ha; mol = kg × 1000 / M.</p>

      <h2>KNMI-uurgegevens en dynamisch C_prev</h2>
      <p>In het tabblad <em>Jaarflux</em> kan een KNMI-uurbestand (uurgeg_STN_jaar-jaar.txt) worden ingelezen. Dan worden gemeten wind (FH), temperatuur, globale straling (Q, J/cm² → W/m²), bewolking (N; 9 → 8 octa), vochtigheid en neerslag gebruikt; stabiliteit volgens Pasquill–Turner met de gemeten bewolking. Nat: RV ≥ drempel of neerslag in dit of de twee voorgaande uren; sneeuwdek: sneeuw in de afgelopen 24 uur en T ≤ 0 °C. C_prev,NH₃ (stomataire emissiepotentiaal) kan een lopend gemiddelde van C_atm over N dagen zijn in plaats van het jaargemiddelde.</p>

      <h2>Jaarflux (CAMS): locatie, gemodelleerde en gemeten concentraties</h2>
      <p>Op een gekozen plek worden uurconcentraties van NH₃, NO₂, NO, O₃ en SO₂ uit CAMS Europe (Copernicus-ensemble-analyse, ~0,1°, ~10 m hoogte) gehaald via de Open-Meteo Air Quality API, en KNMI-uurgegevens van het dichtstbijzijnde station met wind, temperatuur, straling en vochtigheid. NH₃ kan ook uit een MAN-meetpunt komen (RIVM, maandgemiddelden): het CAMS-uurverloop binnen elke maand wordt dan geschaald naar het gemeten maandgemiddelde (of constant per maand). Elke component wordt met zijn eigen uurreeks doorgerekend; C_prev,NH₃ volgt uit de NH₃-reeks en C_prev,SO₂ is het jaargemiddelde CAMS-SO₂. HNO₃ ontbreekt in CAMS en wordt geschat uit het NO₃⁻-deel van CAMS-SIA met de OPS-verhouding f(HNO₃) = 0,024·([NH₃]/1000 ppb)^−0,44 (OPS vgl. 7.12); de droge depositie daarvan volgt DEPAC (Rc = 10 s/m). De droge N-depositie is de som van NH₃, NO₂, NO en HNO₃ (kg of mol N/ha/jaar); de zuurdepositie is mol N + 2 × mol S. Aerosol uit CAMS-SIA (NH₄⁺, NO₃⁻, SO₄²⁻) deponeert droog zoals OPS §5.4.3: v_d = 1/(Ra + Rc), met 1/Rc = u*/500 · (1 + (300/−L)^⅔) (instabiel) of u*/500 bij z0 &lt; 0,5 m (Wesely 1985), en 1/Rc = E·u*²/u_h met E = a·u*^b (Ruijgrok 1993, nat oppervlak en RV &gt; 80 % verhogen E) bij bos en stad. NH₄⁺ en NO₃⁻ tellen mee in de droge N, SO₄²⁻ in de zuurdepositie. In 2024 ontbreekt NO in CAMS tot 21 september; dan wordt NO geschat als NO₂ × de mediane NO/NO₂-verhouding per uur van de dag.</p>

      <h2>Natte depositie (OPS-uitwassing)</h2>
      <p>Natte depositie volgt de uitwasbenadering van OPS 5.3.1.0 (hoofdstuk 6). Per regenbui (aaneengesloten uren met neerslag) bevat een kolom met hoogte h de massa h·C; in elk regenuur wordt een fractie 1 − exp(−W·R/h) uitgewassen (R in m/uur), waarna de kolom tot de volgende bui is uitgeput. Voor slecht oplosbare stoffen is dat W·C·R, voor aerosol hooguit één kolom per bui. Uitwasverhoudingen W uit OPS: NH₃ 1,4·10⁶, NO₂ 2·10⁴, NO 0, SO₂ 5·10⁴·[NH₃]/[SO₂] (ppb), NH₄⁺ en NO₃⁻ aerosol 1,4·10⁷, SO₄²⁻ 2·10⁶, HNO₃ 1,4·10⁷ (OPS tabel 6.1). In <em>Jaarflux (CAMS)</em> komt het aerosol uit CAMS-SIA met een instelbare verdeling (standaard 0,50 NO₃⁻, 0,25 NH₄⁺, 0,25 SO₄²⁻). Neerslag uit KNMI-uurgegevens of, bij daggegevens, de dagsom verdeeld over uren rond 14 UTC. Omdat de grondconcentratie voor de hele kolom staat, is h = 1000 m (OPS) voor NH₃ een bovengrens. Getoetst aan de RIVM-regenwatermetingen (LMRe, 9 stations, 2021–2025) past h = 600 m het best bij de gemeten natte NHₓ-depositie; dat is de standaard. NOᵧ komt dan ongeveer 40% te laag uit, vooral omdat HNO₃ in CAMS ontbreekt. Zie docs/07_Natte_depositie.md en docs/08_Toetsing_natte_depositie.md.</p>

      <h2>Analyses op de jaarflux-tabbladen</h2>
      <p>Beide jaarflux-tabbladen tonen een heatmap van de flux per uur en dag (kleurschaal tussen het 1e en 99e percentiel), een verdeling van de depositie over dag/nacht, droog/nat/sneeuw en seizoenen, de gemiddelde flux per klasse van temperatuur, vochtigheid en wind (met het aandeel emissie-uren), maandtabellen en een X-Y-analyse. In de X-Y-analyse kies je twee grootheden (weer, tijd, concentraties, χ, flux, v_d, Rc), de aggregatie (uur, dag of maand) en de kleur (maand, uur, nat/droog, dag/nacht); getoond worden de lineaire regressie (Pearson r, R²), de Spearman-rangcorrelatie en klassengemiddelden. <em>Jaarflux (CAMS)</em> vergelijkt daarnaast de jaardepositie met de uurreeks met die bij per maand en per jaar constante concentratie: het verschil is het effect van de samenhang tussen concentratie en weer.</p>

      <h2>Gevoeligheidsanalyse</h2>
      <pre className="eq">{`factoren: g_w (=1/Rw) · g_max · Rsoil · Rinc (b·h) · Γ_w · Γ_stom · Γ_soil      (×1/f … ×f)
tornado:  y(×1/f), y(×f) per factor, overige factoren 1
Morris:   EE_i = [y(x + Δe_i) − y(x)] / Δ,  x op log₂-schaal;  μ* = gem. |EE|,  σ = sd(EE)`}</pre>

      <h2>RIVM DepAC 5.0.8</h2>
      <p>Naast de OPS-LT-versie (DEPAC v4.3) kan in de tabbladen DEPAC en Jaarflux de nieuwe RIVM-bibliotheek DepAC 5.0.8 (github.com/rivm-syso/DepAC) met RIVM-defaults worden gekozen. Verschillen: O₃ g_w = SAI/2500 (OPS 1/1000), NO bij droog weer via Rsoil (OPS: geen pad), χ_NH₃ met oppervlaktetemperatuur ook boven water (OPS: watertemperatuurcyclus) en Rb volgens Hicks. De variant reproduceert 46 referentiegevallen uit de DepAC-tests. Zie het tabblad <em>OPS ↔ DepAC 5</em> en docs/03_Vergelijking_DepAC_5.md.</p>

      <h2>Validatie</h2>
      <ul>
        <li>Alle unit-tests uit <code>tst_m_depac.f90</code> (OPS) slagen, waaronder 365 dagen × 9 landgebruiken LAI/SAI uit het OPS-referentiebestand.</li>
        <li>De Python-vertaling uit 2024 is vergeleken; tien verschillen zijn vastgelegd (zie <code>docs/01_Evaluatie_Python_2024.md</code>).</li>
      </ul>

      <h2>Literatuur (map docs/literatuur)</h2>
      <ul>
        <li>Van Zanten, M.C., Sauter, F.J., Wichink Kruit, R.J., Van Jaarsveld, J.A., Van Pul, W.A.J. (2010). <i>Description of the DEPAC module. Dry deposition modelling with DEPAC_GCN2010.</i> RIVM-rapport 680180001.</li>
        <li>Sauter, F., Siteur, K., Sterk, M., Van der Swaluw, E., Wichink Kruit, R., De Vries, W. (2025). <i>The OPS-model. Description of OPS 5.3.1.0.</i> RIVM.</li>
        <li>Wichink Kruit, R.J., Schaap, M., Sauter, F.J., Van Zanten, M.C., Van Pul, W.A.J. (2012). Modeling the distribution of ammonia across Europe including bi-directional surface–atmosphere exchange. <i>Biogeosciences</i> 9, 5261–5277.</li>
        <li>Erisman, J.W., Van Pul, A., Wyers, P. (1994). Parametrization of surface resistance for the quantification of atmospheric deposition of acidifying pollutants and ozone. <i>Atmos. Environ.</i> 28, 2595–2607.</li>
        <li>Emberson, L.D. et al. (2000). Modelling stomatal ozone flux across Europe. <i>Environ. Pollut.</i> 109, 403–413.</li>
        <li>Broncode: github.com/rivm-syso/OPS (GPL-3) en github.com/rivm-syso/DepAC (EUPL-1.2).</li>
      </ul>
    </div></div>
  )
}

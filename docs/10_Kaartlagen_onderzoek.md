# Onderzoek: tabblad "Kaart" met landgebruik, z₀ en Natura 2000

*8 december 2026. Diensten getest met verzoeken vanaf deze computer (header `Origin: http://localhost:5174`), zonder sleutel.*

## Conclusie

**Ja, het kan, en grotendeels zonder iets groots op te slaan.** Het voorstel:

1. **Natura 2000:** direct als WMS-laag van PDOK (RVO/LNV). Open data, CORS `*`, werkt in de huidige Plotly-kaart. Klaar in een uur.
2. **Landgebruik (9 DEPAC-klassen) en z₀:** er bestaat **geen open WMS** met DEPAC-klassen of z₀. Twee routes:
   - **A. Eigen 250 m-raster, zoals OPS (aanbevolen voor het overzicht).** Eenmalig afleiden uit LGN (WUR, 5 m, CC BY 4.0): per 250 m-cel de dominante DEPAC-klasse en z₀ uit het gemiddelde van de drag-coëfficiënt (OPS vgl. 5.14). Opslaan als twee kleine PNG's (samen naar schatting < 1 MB) en tonen als beeldlaag. Dit is precies wat OPS doet, alleen met een nieuwere LGN.
   - **B. Live uit PDOK-vectortegels (TOP10NL + BRP), voor ingezoomd detail.** Indeling naar DEPAC zoals in `05_Onderzoek_PDOK_landgebruik.md`. De TOP10NL-tegels bestaan alleen op zoom 14–17 (≈ 2 km per tegel), dus niet voor heel Nederland. Kleuren per attribuut kan Plotly niet; daarvoor is MapLibre GL nodig.
3. **Techniek:** start met Plotly (`layout.map.layers`, raster-WMS en een beeldlaag kunnen al). Stap over op **MapLibre GL** zodra route B (vectortegels met kleur per klasse) of klikken op lagen nodig is.
4. **Locatie delen:** dezelfde `localStorage`-sleutel `opsdepac.jaarfluxcams.v1` lezen, maar `useStored` moet dan een kleine uitbreiding krijgen zodat een al geopend tabblad wijzigingen ziet (zie §3).

## 1. Bronnen per laag

### 1.1 Overzicht

| Laag | Bron | Dienst en URL | Licentie | CORS | DEPAC-indeling |
|---|---|---|---|---|---|
| Natura 2000-grenzen | RVO / LNV via PDOK | WMS `https://service.pdok.nl/rvo/natura2000/wms/v1_0`, laag `natura2000` (EPSG:3857 ondersteund) | Public Domain Mark | `*` | n.v.t. |
| Natura 2000-vlakken | idem | OGC API Features `https://api.pdok.nl/rvo/natura2000/ogc/v1/collections/natura2000/items` (GeoJSON, bbox) | Public Domain Mark | `*` | n.v.t. |
| Landbouwpercelen | RVO via PDOK | WMS `https://service.pdok.nl/rvo/brpgewaspercelen/wms/v1_0`, laag `BrpGewas`; OGC API `https://api.pdok.nl/rvo/gewaspercelen/ogc/v1` (geen tegels) | Public Domain Mark | `*` | zelf afleiden (gras/akker/meerjarig) |
| Topografie (terrein, water, wegen) | Kadaster via PDOK | WMS `https://service.pdok.nl/brt/top10nl/wms/v1_0` (lagen `terrein`, `waterdeel`, `wegdeel`, …); vectortegels `https://api.pdok.nl/kadaster/brt-top10nl/ogc/v1/tiles/WebMercatorQuad/{z}/{y}/{x}?f=mvt`, alleen zoom 14–17, ~0,3 MB per tegel | CC0 | `*` | zelf afleiden (tabel in `05_…`) |
| Ondergrond | Kadaster via PDOK | WMTS BRT-Achtergrondkaart `https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0` | CC-BY 4.0 (Kadaster) | `*` | n.v.t. |
| Landgebruik 5 m | WUR: LGN2018–LGN2025 | WMS/WCS `https://mapserver.lgn.nl/?map=/etc/mapserver/LGN2025.map` (EPSG:28992 en 3857, max. 4096 px; gevonden achter de viewer op lgn.nl/basiskaart). GeoTIFF alleen via een formulier met naam en e-mail op lgn.nl/bestanden | CC BY 4.0 (lgn.nl en 4TU) | `*` | zelf afleiden (50 LGN-klassen → 9) |
| Landgebruik en z₀ 250 m van OPS | RIVM | Geen webdienst. De kaarten (`LUFILE`, `Z0FILE`, ASCII-raster in RD, z₀ in 0,1 mm) zitten in de OPS-omgevingsdata die apart van de broncode (GitHub `rivm-syso/OPS`, GPL-3.0) worden verspreid | niet vermeld; navragen bij RIVM | n.v.t. | **ja, direct** (dominante klasse + percentages per klasse), maar op LGN7 (≈ 2012) |
| Corine Land Cover 2018 | Copernicus / EEA | ArcGIS MapServer `https://copernicus.discomap.eea.europa.eu/arcgis/rest/services/Corine/CLC2018_WM/MapServer` (met WMS-variant) | vrij gebruik met bronvermelding | niet te testen: gaf op 8-12-2026 **503** | zelf afleiden (44 klassen); 100 m, grof |

Bevindingen:
- **Alle PDOK-diensten** gaven `Access-Control-Allow-Origin: *` en antwoorden snel. Een WMS-tegel van 256 × 256 px in EPSG:3857 (Natura 2000) kwam als transparante PNG terug.
- **Natura 2000 als GeoJSON** is in één keer te groot: alle 209 gebieden zijn **21,7 MB** (21 s). Voor omlijningen dus de WMS gebruiken, of eenmalig een vereenvoudigde versie maken (bijv. met mapshaper tot ~200–400 kB). Vlakken rond de locatie kunnen live met een bbox worden opgevraagd, maar grote gebieden zoals de Veluwe komen dan in hun geheel mee.
- **Geen enkele bron geeft DEPAC-klassen of z₀ als webdienst.** Alleen de OPS-kaarten van het RIVM hebben de DEPAC-indeling direct, maar die zijn niet online te bevragen en de licentie staat nergens vermeld.
- **CLC** is overbodig voor Nederland: LGN is veel fijner. OPS gebruikt CLC2006 alleen voor de grensstrook in België en Duitsland. Pas nodig als de kaart buiten Nederland moet kloppen.

### 1.2 Landgebruik in DEPAC-klassen

OPS (§5.1, tabel 5.1) leidt de 9 DEPAC-klassen af uit de 39 klassen van LGN7 (25 m) en slaat per 250 m-cel de dominante klasse en de percentages per klasse op. De vertaaltabel LGN → DEPAC staat niet in de OPS-broncode (die leest alleen de kant-en-klare kaart).

Voorstel: een eigen tabel LGN2024 (51 klassen) → DEPAC, zoals al voor TOP10NL is gedaan in `05_Onderzoek_PDOK_landgebruik.md`:

| LGN-groep | DEPAC |
|---|---|
| grasland (agrarisch, natuurlijk, in stedelijk gebied buiten bebouwing) | 1 grasland |
| akkerbouw (maïs, aardappel, bieten, granen, overige gewassen), bloembollen | 2 akker |
| boomgaard, fruitkwekerij, boomkwekerij | 3 permanente teelten |
| naaldbos (ook in bebouwd gebied) | 4 naaldbos |
| loofbos (ook in bebouwd gebied) | 5 loofbos |
| zoet water, zout water | 6 water |
| bebouwing, wegen, spoor, kassen, bos/gras in dicht bebouwd gebied | 7 stedelijk |
| heide, hoogveen, moeras, riet, natuurlijk grasland op schorren | 8 heide/overig |
| open zand, duinen zonder begroeiing, kwelders zonder begroeiing | 9 kale grond |

De precieze tabel per LGN-code volgt bij de uitvoering (legenda LGN2024). Ter controle kan het resultaat worden vergeleken met de percentages in tabel 5.1 van OPS (37 % gras, 24 % akker, 13 % water, 11 % stedelijk enz.).

### 1.3 z₀ afleiden uit landgebruik (OPS vgl. 5.14)

Er is **geen open z₀-kaart** als webdienst. OPS maakt die zelf: elke LGN-cel krijgt een z₀ (waarden uit het HYDRA-project, Verkaik 2001) en per 250 m-cel wordt het gemiddelde van de **drag-coëfficiënt** genomen:

$$C_d = \left(\frac{\kappa}{\ln(z_{ref}/z_0)}\right)^2,\qquad \kappa = 0{,}4,\; z_{ref} = 10\ \text{m}$$

De z₀ van de cel volgt door terugrekenen:

$$z_{0,\text{cel}} = z_{ref}\,\exp\!\left(-\frac{\kappa}{\sqrt{\overline{C_d}}}\right)$$

Voorbeeld: een cel voor de helft gras (z₀ = 0,03 m) en voor de helft bos (1,0 m). C_d = 0,00474 en 0,0302, gemiddeld 0,0175, dus z₀,cel = 10 · exp(−0,4/0,132) ≈ **0,48 m**. Het rekenkundig gemiddelde zou 0,52 m geven, het meetkundige 0,17 m. Ruwe elementen wegen dus zwaar mee, zoals bedoeld.

Voor z₀ per LGN-klasse zijn er twee keuzes:
- **Eenvoudig:** de vaste z₀ per DEPAC-klasse uit `SURFACE` in `app/src/core/resist.ts` (0,03 / 0,1 / 0,25 / 1,0 / 1,0 / 0,0002 / 1,0 / 0,03 / 0,01 m). Dan is de kaart consistent met de rest van de app.
- **Zoals OPS:** z₀ per LGN-klasse (HYDRA, Verkaik 2001). Fijner (bijv. bebouwing ≠ kassen ≠ wegen), maar de tabel moet uit de literatuur komen. Verkaik (2001) staat nog niet in `docs/literatuur`.

Aanbeveling: begin eenvoudig met `SURFACE` en zet de tabel zo op dat de HYDRA-waarden later per LGN-klasse kunnen worden ingevuld. *(Inmiddels: z₀ per LGN-klasse met voorlopige waarden, zie §4, uitwerking van de drie verbeterpunten.)*

### 1.4 Omvang van een eigen 250 m-raster

Nederland in RD: ongeveer 280 × 325 km = 1120 × 1300 cellen (1,5 miljoen). Als PNG met 9 kleuren (landgebruik) is dat naar schatting 100–300 kB; z₀ als 8-bits PNG op een log-schaal 300–500 kB. De ruwe LGN-GeoTIFF (5 m) is groot (ordegrootte GB) en hoort **niet** in de repo: alleen het eenmalige verwerkingsscript en de twee PNG's (plus een JSON met de kleuren en de klassegrenzen). Het script kan in Python (rasterio/numpy) in `app/scripts/`, zoals de bestaande toetsingsscripts.

Licentie: LGN is CC BY 4.0 (lgn.nl en 4TU; bij het eerste onderzoek leek het CC BY-SA). Een afgeleid raster mag met bronvermelding worden gedeeld.

## 2. Techniek: Plotly of een eigen kaartbibliotheek

De huidige kaart is Plotly `scattermap` (MapLibre onder de motorkap, stijl `carto-darkmatter`). Plotly ondersteunt via `layout.map.layers` vier soorten bronnen: `geojson`, `vector`, `raster` en `image`. In de geïnstalleerde bundel zit ondersteuning voor de WMS-sjabloonvariabele `{bbox-epsg-3857}`.

| Laag | Plotly `scattermap` | MapLibre GL (direct) | Leaflet |
|---|---|---|---|
| WMS (Natura 2000, BRP, TOP10NL) | ja: `sourcetype: 'raster'`, `source: [url met {bbox-epsg-3857}]` | ja | ja (`L.tileLayer.wms`) |
| Eigen PNG-raster (DEPAC, z₀) | ja: `sourcetype: 'image'` met vier hoekcoördinaten | ja | ja (`imageOverlay`) |
| GeoJSON-omlijning | ja (één kleur per laag) of `choroplethmap`-trace met hover | ja, met stijl per attribuut | ja |
| Vectortegels met kleur per attribuut (TOP10NL → DEPAC) | **nee**: één kleur per laag, geen expressies | **ja** (`match`-expressies) | alleen met plug-in |
| Klikken op een laag (bijv. N2K-naam, klasse onder de muis) | nee, alleen op traces | ja (`queryRenderedFeatures`) | ja |
| Lagen aan/uit, transparantie | via `relayout`, werkt maar onhandig | direct | direct |
| Legenda | zelf maken in React | zelf maken | zelf maken |
| Extra afhankelijkheid | geen | `maplibre-gl` (~0,8 MB, BSD-3) | `leaflet` (~150 kB, BSD-2) |
| Past bij de rest van de app | ja, zelfde look, export, `uirevision` | eigen component | eigen component, rastertegels |

Voor- en nadelen:
- **Plotly** – *voor:* geen nieuwe afhankelijkheid, zelfde uiterlijk als *Jaarflux (CAMS)*, locatie en stations als traces met hover werken al. *Tegen:* geen kleur per attribuut in vectortegels, geen klik op lagen.
- **MapLibre GL** – *voor:* alles kan, vectortegels van PDOK met DEPAC-kleuren, klikken, vloeiend. Plotly gebruikt het zelf al. *Tegen:* een tweede kaartcomponent onderhouden, nog een bundel van ~0,8 MB (lui te laden, alleen op dit tabblad).
- **Leaflet** – *voor:* klein en simpel, sterk in WMS en RD (met proj4leaflet ook BRT in EPSG:28992). *Tegen:* geen vectortegels zonder plug-in, ander uiterlijk dan de rest.

**Aanbeveling:** fase 1 in Plotly (WMS Natura 2000 + eigen PNG-rasters + traces). Pas als route B of klikken op lagen echt nodig is, overstappen op MapLibre GL in een eigen `MapView`-component, lui geladen. Leaflet voegt naast die twee weinig toe.

Voorbeeld voor Plotly (Natura 2000):

```ts
layout.map.layers = [{
  sourcetype: 'raster',
  source: ['https://service.pdok.nl/rvo/natura2000/wms/v1_0?service=WMS&request=GetMap&version=1.3.0'
    + '&layers=natura2000&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}'
    + '&width=256&height=256&format=image/png&transparent=true'],
  sourceattribution: 'Natura 2000: RVO/LNV via PDOK',
  below: 'traces', opacity: 0.7,
}]
```

## 3. Locatie en KNMI-station delen met *Jaarflux (CAMS)*

Hoe *Jaarflux (CAMS)* het nu doet (`JaarfluxCamsPage.tsx`):
- Toestand `S` via `useStored('opsdepac.jaarfluxcams.v1', DEF)` in `localStorage`. Relevante velden: `src` (`'cams'` of `'man'`), `lat`, `lon`, `manId`, `stn` (`null` = dichtstbijzijnde volledige station).
- Locatie: bij `src = 'man'` de coördinaten van het MAN-punt uit `data/man_maand.json`, anders `lat`/`lon`.
- Station: `stn`, of anders `nearestStations(lat, lon)[0]` uit `core/cams.ts`. Dat kan zonder ophalen worden berekend.

Het probleem: `useStored` leest `localStorage` **alleen bij het openen** van de component. `App.tsx` houdt bezochte tabbladen verborgen geladen, dus een *Kaart*-tabblad dat al open was, ziet een nieuwe locatie niet. Het `storage`-event helpt niet: dat vuurt alleen in **andere** browservensters.

Opties:
1. **`useStored` uitbreiden (aanbevolen).** Bij elke `set` een eigen event versturen (`window.dispatchEvent(new CustomEvent('opsdepac:stored', { detail: key }))`). Andere instanties met dezelfde sleutel lezen dan opnieuw in. Daarnaast ook naar `storage` luisteren voor andere vensters. Een tiental regels, en alle tabbladen hebben er profijt van.
2. **Toestand naar `App` tillen** (React-context). Netter, maar vraagt een grotere verbouwing van `JaarfluxCamsPage`.
3. **Alleen bij openen lezen.** Werkt pas na herladen; te verwarrend.

Daarnaast de berekening van locatie en station uit `JaarfluxCamsPage` halen naar een functie in `core/cams.ts`, bijvoorbeeld `camsLocation(s, manPunten) → { lat, lon, station, km }`, zodat beide tabbladen dezelfde regel gebruiken. Het *Kaart*-tabblad leest in fase 1 alleen. Later kan klikken op de kaart de locatie ook schrijven (dezelfde sleutel, met `stn: null`), zodat beide tabbladen gelijk lopen.

## 4. Stappenplan

| Stap | Wat | Omvang | Opslag |
|---|---|---|---|
| 1 | `useStored` laten synchroniseren (§3, optie 1) en `camsLocation` in `core/cams.ts`, met een test | klein | – |
| 2 | Tabblad *Kaart* (`features/KaartPage.tsx`, in `App.tsx`): Plotly-kaart met locatie, gekozen KNMI-station (met lijn), alle volledige stations | klein | – |
| 3 | Laag **Natura 2000** als WMS, met aan/uit en transparantie | klein | – |
| 4 | Optionele WMS-lagen **BRP-gewaspercelen** en **TOP10NL terrein** als achtergrond (nog niet in DEPAC-kleuren) | klein | – |
| 5 | Script `app/scripts/kaart/lgn_naar_depac.py`: LGN2024 (5 m) → 250 m-raster met dominante DEPAC-klasse, percentages per klasse en z₀ via C_d (vgl. 5.14); uitvoer PNG + JSON in `app/public/kaart/` | middel | < 1 MB |
| 6 | Lagen **Landgebruik (DEPAC)** en **z₀** als beeldlaag met eigen legenda; waarde onder de locatie tonen (opzoeken in de JSON/PNG) | middel | – |
| 7 | Controle: vergelijken met tabel 5.1 van OPS en, als het RIVM de OPS-kaarten beschikbaar stelt, cel voor cel met de OPS-kaart | middel | – |
| 8 | (Later) MapLibre GL voor ingezoomd detail uit TOP10NL- en BRP-vectortegels in DEPAC-kleuren, en klikken op lagen | groot | – |
| 9 | (Later) landgebruik en z₀ van de kaart doorgeven aan *Jaarflux (CAMS)* als voorstel voor `lu` en `z0` | middel | – |

Stap 1–3 vormen samen een werkend prototype met één laag, zonder nieuwe afhankelijkheden.

**Stand 8 december 2026: stap 1–3 zijn gebouwd.**
- `useStored` (in `components/ui.tsx`) meldt elke echte wijziging met het event `opsdepac:stored` en leest opnieuw in bij dat event of bij `storage` uit een ander venster. Er wordt alleen geschreven als de tekst in `localStorage` verandert, zodat lezers geen lus vormen.
- `useStoredRead` leest de toestand van een ander tabblad zonder te schrijven. Een tweede `useStored` op dezelfde sleutel met andere standaardwaarden zou steeds terugschrijven.
- `camsLocation` in `core/cams.ts` (test `camsLocation.test.ts`) wordt door *Jaarflux (CAMS)* en *Kaart* gebruikt.
- `features/KaartPage.tsx`: tabblad *Kaart* met locatie, gekozen KNMI-station (met lijn), alle volledige stations en de Natura 2000-WMS (aan/uit, dekking). Een nieuwe locatie op *Jaarflux (CAMS)* verschijnt direct.
- Valkuil: werd de kaart al getekend vóór het MAN-punt geladen was, dan bleef het kaartbeeld (midden en punten) op de eerste plek staan, hoewel de Plotly-gegevens wel klopten. Oorzaak niet verder uitgezocht. De kaart wordt daarom pas getekend als het MAN-punt (bij NH₃ uit MAN) geladen is, net als op *Jaarflux (CAMS)*.

**Stand 8 december 2026 (vervolg): stap 5–6 zijn gebouwd.**
- **Bron:** LGN2025 via de WMS van WUR. Het standaardbeeld is gekleurd en sommige klassen delen een kleur (granen en open stuifzand zijn allebei geel; heide en duinheide paars). Daarom vraagt `scripts/kaart/lgn_ophalen.py` de kaart op met een eigen SLD-stijl (`SLD_BODY`), waarin elke LGN-code een eigen kleur `#00HHLL` krijgt. Zo komen de ruwe codes binnen. Heel Nederland op 25 m: 42 tegels van 50 × 50 km, samen 20 MB. Die staan buiten de repo.
- **Verwerking:** `scripts/kaart/lgn_naar_depac.py` vertaalt de 50 LGN-codes naar DEPAC (tabel `LGN_DEPAC` in het script). Per 250 m-cel in RD (100 monsters) bepaalt het de dominante klasse en z₀ via ⟨C_d⟩ (vgl. 5.14), met z₀ per klasse uit `SURFACE`. Cellen met minder dan 50 % gegevens tellen niet mee. Daarna zet het de rasters (naaste buur) om naar Web Mercator, ongeveer 400 m per pixel, en schrijft het PNG's met palet: `app/public/kaart/lgn2025_depac_250m.png` (145 kB), `lgn2025_z0_250m.png` (502 kB) en `lgn2025_kaart.json` (hoeken, kleuren, z₀-stappen).
- **Keuzes in de vertaling:** gras en bos in *primair* bebouwd gebied, kassen en alle wegen → 7 stedelijk. Gras in secundair bebouwd gebied → 1, bos daar → 5. Hoge struiken → 5, lage struiken → 8. Zonneparken en "overig grondgebruik in buitengebied" → 8. Open zand en stuifzand → 9.
- **Uitkomst (aandeel op land, dus zonder water; tussen haakjes OPS tabel 5.1, ook zonder water herrekend):** gras 39,5 % (42,7 %), akker 23,9 % (28,0 %), permanente teelten 1,2 % (1,4 %), naaldbos 4,1 % (4,8 %), loofbos 7,4 % (7,1 %), stedelijk 17,4 % (12,8 %), heide/overig 6,0 % (2,8 %), kale grond 0,5 % (0,3 %). Water is 33 % van het LGN-gebied, omdat de Waddenzee en een strook Noordzee meetellen. Stedelijk valt hoger uit dan in OPS, vooral door de fijne wegenklassen 251–253 van LGN2025.
- **Controle op bekende punten:** Speulderbos → 4 (z₀ 0,96 m), IJsselmeer → 6 (0,0002 m), Utrecht → 7 (1,0 m), Flevoland → 2 (0,17 m), Haarweg Wageningen → 1 (0,23 m). Noordzee en Duitsland vallen buiten het raster.
- **Kaart:** keuze tussen landgebruik, z₀ of geen rasterlaag, met dekking en legenda. Onder de kaart staan de klasse en z₀ in de cel van de locatie, opgezocht uit de pixelkleur (`core/kaartRaster.ts`, test `kaartRaster.test.ts`). Elke z₀-stap (250 stappen, logaritmisch van 0,0001 tot 2 m, ongeveer 4 % per stap) heeft een eigen kleur.
- **Valkuilen in Plotly/MapLibre:** (1) een beeldbron weigert `sourceattribution`; de bron staat daarom onder de kaart. (2) Een laag kan niet van soort wisselen. De lagen staan daarom altijd in dezelfde volgorde en gaan aan en uit met `visible`. De kaart wordt pas getekend als `lgn2025_kaart.json` geladen is.
- **Achtergrond (kiesbaar op de kaart):** Dark, Luchtfoto (PDOK, Beeldmateriaal Nederland), BRT Grijs en BRT Std (PDOK BRT-Achtergrondkaart) en OpenTopo (opentopomap.org). Het zijn allemaal rastertegels in EPSG:3857 met CORS `*`, dezelfde bronnen als in de BRP-viewer. De Plotly-stijl blijft vast op `white-bg` en de achtergrond is de onderste laag. Wissel je de Plotly-stijl zelf, dan raakt Plotly de andere kaartlagen kwijt.
- **Ook op *Jaarflux (CAMS)* (8 december 2026):** de kaart met locatie, KNMI-stations en MAN-meetpunten heeft dezelfde keuze. Die kaart gebruikte de Plotly-stijl `carto-darkmatter` en had dus hetzelfde CARTO-probleem. De achtergronden en de kaartinstellingen staan nu in één module (`app/src/core/kaartAchtergrond.ts`, keuzepaneel `app/src/components/AchtergrondKeuze.tsx`). De keuze op Jaarflux (CAMS) is een weergave-instelling en wordt apart bewaard (`opsdepac.jaarfluxcams.kaart`), niet in het scenario. Buiten Nederland heeft de BRT-kaart geen tegels; bij Dark krijgt dat deel de donkere kleur van de app. Het CAMS-raster (0,1°) staat er als dunne celranden op, in een kleur die per achtergrond goed zichtbaar is maar niet overheerst; de gekozen CAMS-cel krijgt een groene rand.
- **Dark (8 december 2026):** eerst CARTO `dark_all`. Die gaf in december 2026 zonder API-sleutel op elk zoomniveau alleen nog een tegel met de melding "API key required". Dark is nu de BRT-Achtergrondkaart grijs van PDOK met omgekeerde helderheid: de app zet `raster-brightness-min` op 1 en `raster-brightness-max` op 0,15 op de MapLibre-kaart onder Plotly (Plotly geeft die instellingen niet door). Zo blijft er geen externe partij buiten PDOK, en de bron in de kaart is "BRT-Achtergrondkaart © Kadaster (PDOK), donker weergegeven".
- **Natura 2000 als omranding:** de PDOK-WMS accepteert een eigen SLD-stijl (`SLD_BODY`). De gebieden worden daarom niet ingekleurd, maar krijgen alleen een cyaan rand (`#00f0ff`, 2 px) met een zwarte rand van 4 px eromheen. Die is goed te zien op alle achtergronden en over alle kleuren van het landgebruik.
- Opnieuw maken (vanuit `app/`):

  ```bash
  python3 -I scripts/kaart/lgn_ophalen.py --cache <map buiten de repo>
  python3 -I scripts/kaart/lgn_naar_depac.py --cache <dezelfde map>
  ```

### Controle van de z₀-laag (8 december 2026)

Het script `app/scripts/kaart/controle_z0.py` herhaalt de controles A–C hieronder; ze slagen allemaal. De vergelijking met OPS (D) is apart gedaan.

**A. Formule (OPS vgl. 5.14): correct.**
- Een cel met één klasse geeft precies de z₀ van die klasse.
- 50 % gras en 50 % loofbos geeft 0,4845 m. Rekenkundig gemiddeld zou dat 0,515 m zijn, meetkundig 0,173 m.
- Per cel opnieuw uitgerekend met een eenvoudige lus over de 100 LGN-pixels (3000 cellen): de grootste relatieve afwijking is 1,6·10⁻¹⁴.
- De z₀ per klasse is gelijk aan `SURFACE` in `resist.ts`.

**B. Codering: correct.**
- Het palet in de PNG is gelijk aan de JSON en heeft 250 unieke kleuren.
- z₀ terug uit de kleur wijkt hoogstens 2,0 % af (halve stap 2,02 %), met een mediaan van 0,6 %.

**C. Ligging: correct, maar de opgezochte waarde is niet altijd die van de eigen cel.**
- De RD-transformatie ligt op 0,2 m van het RD-punt van de toren in Amersfoort.
- Het pixelmidden ligt gemiddeld 94 m en hoogstens 176 m van het punt.
- Van 5000 willekeurige punten geeft de app in 69 % de z₀ van de eigen 250 m-cel en in 31 % die van een aangrenzende cel. Voor het landgebruik is dat 90 % en 10 %.
- Oorzaak: het raster is van RD (250 m) met de naaste buur omgezet naar Web Mercator (≈ 246 m), en die twee rasters liggen niet precies over elkaar.
- Op de kaart ziet dat er goed uit. Voor een exacte waarde op de locatie moet de app in het RD-raster opzoeken.
- Het RD-raster als beeld op vier hoeken leggen kan niet: MapLibre zou het tot 2,7 km verkeerd neerleggen.

**Weergave:** MapLibre tekent het beeld standaard met lineaire interpolatie. Daardoor lopen de cellen bij inzoomen in elkaar over en ontstaan mengkleuren die bij geen klasse of z₀-stap horen. Met `raster-resampling: nearest` blijven de cellen scherp; Plotly biedt die instelling niet, de MapLibre-kaart onder Plotly wel.

**Naden:** er zijn geen naden tussen de 42 LGN-tegels. Op de tegelgrenzen zijn het aandeel lege pixels en het aantal klassewisselingen gelijk aan dat op naburige lijnen.

**D. Vergelijking met OPS (figuur 5.3; LGN7 met z₀ per LGN-klasse uit HYDRA).**
- **Werkwijze:** de figuur (600 m per pixel, JPEG) is aan het RD-raster gekoppeld door de waterlijnen te laten samenvallen: 95 % overeenkomst bij 601,5 m per pixel. Daarna is elke pixel bij de dichtstbijzijnde legendakleur ingedeeld.
- **Zuivere gebieden** (5 × 5 cellen dezelfde klasse) **komen goed overeen.** Gras: OPS < 0,05 m (wij 0,03). Akker: 0,05–0,25 m (wij 0,1). Naaldbos: 0,5–1 m (wij 1,0). Heide: < 0,05 m (wij 0,03). Stedelijk is bij OPS hoger: 48 % in de klasse 1–2 m, terwijl `SURFACE` stopt bij 1,0 m.
- **Verdeling over alle landcellen:**

| z₀ (m) | < 0,05 | 0,05–0,1 | 0,1–0,25 | 0,25–0,5 | 0,5–1 | 1–2 |
|---|---|---|---|---|---|---|
| OPS (LGN7) | 15 % | 34 % | 26 % | 12 % | 10 % | 2 % |
| deze kaart | 17 % | 24 % | 24 % | 11 % | **24 %** | 0 % |
| idem, LGN 23 (gras in primair bebouwd gebied) en wegen z₀ 0,03 m | 26 % | 32 % | 24 % | 9 % | 9 % | 0 % |

- **Oorzaak van de te ruwe gemengde cellen:** LGN-klasse 23, *gras in primair bebouwd gebied*, beslaat 7,9 % van het land. Die telt nu als stedelijk met z₀ = 1 m. Ook de wegen (251–253, samen 5,2 % van het land) tellen als stedelijk. Doordat C_d van 1 m 6,4 keer zo groot is als die van gras, trekt een klein aandeel al de hele cel omhoog. Met z₀ = 0,03 m voor klasse 23 en de wegen komt het aandeel 0,5–1 m op het niveau van OPS.
- **Per cel** komt 37 % in dezelfde OPS-klasse en 79 % binnen één klasse. Dat is in alle varianten gelijk en wordt vooral beperkt door de grove figuur en het verschil tussen LGN7 en LGN2025.

**Conclusie:** de berekening en de codering zijn correct. Drie verbeterpunten:
1. **z₀ per LGN-klasse** in plaats van per DEPAC-klasse, zoals OPS dat doet. Daarmee krijgen gras in bebouwd gebied en wegen een lage z₀, en dichte bebouwing een hogere (1–2 m). De landgebruikskaart (dominante DEPAC-klasse) blijft dan zoals hij is.
2. **Exacte waarde op de locatie:** opzoeken in een RD-raster, met de omrekening van WGS84 naar RD in de app.
3. **Scherpe cellen op de kaart:** `raster-resampling: nearest` instellen.

### Uitwerking van de drie verbeterpunten (8 december 2026)

**1. z₀ per LGN-klasse.** `lgn_naar_depac.py` geeft elke LGN-klasse een eigen z₀ (`Z0_LGN`) en middelt C_d per cel over de LGN-pixels. Standaard is dat de z₀ van de DEPAC-klasse uit `SURFACE`. De landgebruikskaart (dominante DEPAC-klasse) is niet veranderd. Deze klassen wijken af; het zijn **voorlopige aannamen**, te vervangen door de HYDRA-tabel (Verkaik 2001):

| LGN | omschrijving | z₀ (m) | was (DEPAC-klasse) |
|---|---|---|---|
| 18 | bebouwing in primair bebouwd gebied | 1,5 | 1,0 |
| 19 | bebouwing in secundair bebouwd gebied | 1,0 | 1,0 |
| 26 | bebouwing in buitengebied | 0,5 | 1,0 |
| 8 | glastuinbouw | 0,5 | 1,0 |
| 23 | gras in primair bebouwd gebied | 0,03 | 1,0 |
| 251–253 | hoofdinfrastructuur en spoor, halfverharde en smalle wegen | 0,03 | 1,0 |
| 331–333 | hoge struiken | 0,5 | 1,0 |
| 321–323 | lage struiken | 0,1 | 0,03 |
| 33 | duinen met hoge vegetatie | 0,25 | 0,03 |
| 27, 29 | overig buitengebied, zonneparken | 0,1 | 0,03 |
| 42 | riet | 0,1 | 0,03 |

Verdeling over de landcellen, opnieuw vergeleken met OPS figuur 5.3:

| z₀ (m) | < 0,05 | 0,05–0,1 | 0,1–0,25 | 0,25–0,5 | 0,5–1 | 1–2 |
|---|---|---|---|---|---|---|
| OPS (LGN7) | 14 % | 34 % | 27 % | 12 % | 10 % | 2 % |
| was (z₀ per DEPAC-klasse) | 17 % | 24 % | 24 % | 11 % | 24 % | 0 % |
| **nu (z₀ per LGN-klasse)** | 25 % | 32 % | 20 % | 13 % | **10 %** | 0 % |

Het aandeel 0,5–1 m ligt nu op het niveau van OPS, en cellen met dominant stedelijk vallen net als bij OPS in de klasse 0,25–0,5 m (mediaan 0,28 m). Per cel komt 38 % in dezelfde OPS-klasse en 80 % binnen één klasse. Er blijft verschil: iets te veel gladde cellen (< 0,05 m) en vrijwel niets boven 1 m, omdat 1,5 m alleen in volledig dicht bebouwde cellen wordt bereikt. Bos is bij ons ruwer dan bij OPS (loofbos 0,5–1 m, OPS 0,1–0,25 m); dat volgt uit `SURFACE` (1,0 m) en hoort bij de HYDRA-vraag (open punt 2).

**2. Exacte waarde op de locatie.** Het script schrijft dezelfde cellen ook in het RD-raster (`lgn2025_depac_250m_rd.png`, `lgn2025_z0_250m_rd.png`, zelfde paletten; ligging in `rd` in de JSON). De app rekent de locatie om van WGS84 naar RD met de benaderingsformules van Schreutelkamp & Strang van Hees (`wgs84ToRd` in `kaartRaster.ts`) en zoekt de cel daar op. Controle: de formules liggen binnen 0,3 m van pyproj; van 5000 willekeurige punten krijgt 99,96 % dezelfde z₀-stap en 100 % hetzelfde landgebruik als de exacte cel (de rest ligt op een celgrens). De Mercator-PNG's blijven alleen voor het kaartbeeld.

**3. Scherpe cellen.** `KaartPage` zet na elke tekening `raster-resampling: nearest` op elke laag met een beeldbron, direct op de MapLibre-kaart onder Plotly. In de browser gecontroleerd: de instelling blijft staan na wisselen tussen landgebruik en z₀, en de cellen zijn bij inzoomen scherp.

`controle_z0.py` controleert nu ook de z₀ per LGN-klasse, de RD-PNG's en de opzoekroute van de app; alle controles slagen.

## Open punten

1. **Licentie van de OPS-kaarten** (landgebruik en z₀, 250 m): navragen bij het RIVM. Als die vrij zijn, kan stap 5 vervallen of dienen als controle.
2. **z₀ per LGN-klasse:** de kaart gebruikt nu z₀ per LGN-klasse met voorlopige waarden (zie de uitwerking hierboven). Te vervangen door de HYDRA-tabel (Verkaik 2001, zoals OPS); de bron opnemen in `docs/literatuur` als `2001 - Verkaik - …`. Daarbij ook bos bekijken (nu 1,0 m, bij OPS vaak 0,1–0,5 m per 250 m-cel).
3. **Vertaling LGN → DEPAC:** LGN2025 kent geen gemengd bos. Te bespreken: wegen (251–253) als stedelijk (nu wel; dit verklaart een deel van de 17 % stedelijk), zonneparken als 8, en of heide/overig (6 % tegen 2,8 % in OPS) te ruim is met duinen, kwelders en struiken erin.
4. **Buiten Nederland** (grensstrook): CLC 2018 toevoegen zoals OPS, of de kaart tot Nederland beperken. De CLC-dienst van de EEA was bij dit onderzoek niet bereikbaar (503).
5. **Ondergrond:** opgelost; de gebruiker kiest zelf (Dark = BRT grijs donker, Luchtfoto, BRT Grijs, BRT Std, OpenTopo). CARTO is vervallen.

## Bronnen

- Sauter et al. (2025), *The OPS-model, Description of OPS 5.3.1.0*, §2.1 en §5.1, vgl. 5.14 (`docs/literatuur`).
- OPS-broncode, `ops_lt/src/m_ops_getz0.f90`, `m_ops_landuse.f90`, `m_ops_read_ctr.f90` (github.com/rivm-syso/OPS, gelezen, niet uitgevoerd).
- PDOK: Natura 2000 (RVO), BRP Gewaspercelen (RVO), BRT TOP10NL en BRT-Achtergrondkaart (Kadaster).
- WUR, Landelijk Grondgebruik Nederland (LGN2022–LGN2025), lgn.nl, mapserver.lgn.nl, 4TU.ResearchData en data.overheid.nl.
- EEA, Corine Land Cover 2018 (copernicus.discomap.eea.europa.eu).

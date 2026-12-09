# Onderzoek: landgebruik uit PDOK voor feature 8 (kaart)

*8 december 2026. Getest met verzoeken aan api.pdok.nl en service.pdok.nl (openbaar, geen sleutel).*

## Conclusie

**Ja, het kan.** PDOK heeft geen kant-en-klare "landgebruik"-kaart in DEPAC-klassen, maar twee open diensten geven samen een dekkend beeld dat zich goed laat vertalen naar de 9 DEPAC-klassen:

1. **BRT TOP10NL** (Kadaster): `terrein_vlak` (attribuut `typelandgebruik`), `waterdeel_vlak` (`typewater`) en `wegdeel_vlak`. Landsdekkend, ook bos, heide, bebouwing en water. **Basislaag.**
2. **BRP Gewaspercelen** (RVO): landbouwpercelen met gewas (`gewas`, `gewascode`, `category`, `jaar` = 2025). **Verfijning** voor gras / akker / meerjarige teelt.

Beide zijn **OGC API Features** (GeoJSON, bbox in WGS84 / CRS84), geven `Access-Control-Allow-Origin: *` (dus direct vanuit de browser te bevragen) en antwoorden in ~0,1 s.

## Getest op bekende punten

| Punt | TOP10NL | BRP 2025 | DEPAC-klasse |
|---|---|---|---|
| Speulderbos (5,690 O; 52,252 N) | bos: gemengd bos | – | 4/5 (naald/loof) |
| Haarweg Wageningen (5,640; 51,970) | akkerland, grasland | Mais, snij- (Bouwland); Grasland, tijdelijk | 2 of 1 (perceel bepaalt) |
| Utrecht centrum (5,121; 52,091) | bebouwd gebied, overig; wegdeel: straat | – | 7 |
| IJsselmeer (5,40; 52,75) | waterdeel: meer, plas | – | 6 |
| Flevoland (5,55; 52,53) | akkerland; waterdeel: waterloop | Uien, Tarwe (Bouwland) | 2 |

Een klein bbox rond het punt geeft alle vlakken die het raken; het vlak dat het punt bevat, kiest de app zelf (punt-in-polygoon).

## Gevonden klassen (steekproef van 30 gebieden verspreid over NL)

- TOP10NL `typelandgebruik`: grasland, overig, bos: loofbos, akkerland, bos: gemengd bos, bebouwd gebied, bos: naaldbos, boomkwekerij, heide, spoorbaanlichaam, boomgaard, basaltblokken/steenglooiing, fruitkwekerij, zand, bos: griend, braakliggend, dodenakker, aanlegsteiger.
- TOP10NL `typewater`: waterloop, meer/plas, zee, droogvallend, droogvallend (LAT).
- BRP `category`: Landschapselement, Grasland, Bouwland, Natuurterrein, Overige, Braakland.

## Voorstel vertaling naar DEPAC

| Bron | Waarde | DEPAC |
|---|---|---|
| TOP10NL | grasland | 1 grasland |
| TOP10NL | akkerland | 2 akkerland |
| TOP10NL | boomgaard, fruitkwekerij, boomkwekerij | 3 permanente teelten |
| TOP10NL | bos: naaldbos | 4 naaldbos |
| TOP10NL | bos: loofbos, bos: griend | 5 loofbos |
| TOP10NL | bos: gemengd bos | 50 % 4 + 50 % 5 (keuze, zie open punten) |
| TOP10NL | heide, braakliggend | 8 overig (natuur) |
| TOP10NL | zand, basaltblokken/steenglooiing | 9 kaal |
| TOP10NL | bebouwd gebied, spoorbaanlichaam, dodenakker, aanlegsteiger; wegdeel_vlak | 7 stedelijk |
| TOP10NL | overig | 8, of 7 binnen bebouwing (open punt) |
| TOP10NL | alle `typewater` | 6 water |
| BRP | category Grasland | 1 (overschrijft TOP10NL) |
| BRP | category Bouwland | 2, behalve meerjarige gewassen (fruit, boomkwekerij, asperge e.d. op `gewascode`) → 3 |
| BRP | Natuurterrein, Landschapselement, Braakland, Overige | TOP10NL behouden |

## Andere bronnen bekeken

- **CBS Bestand Bodemgebruik** op PDOK (WMS/WFS): alleen 2015 en 2017, dus verouderd. Bruikbaar als controle, niet als basis.
- **BGT** (api.pdok.nl/kadaster/bgt): zeer gedetailleerd (1:500–1:5000), meer werk om te vertalen en zwaarder; niet nodig voor DEPAC-klassen.
- **LGN** (WUR; de bron achter het OPS-landgebruik): **niet op PDOK**. Rasterbestand van WUR; licentie en download apart uitzoeken als gelijkheid met OPS gewenst is.
- **BRT-Achtergrondkaart** (WMTS): voor de ondergrond van de kaart, zoals in StalEmissies.

## Gevolgen voor de uitvoering

- **Punt aanklikken:** 3 verzoeken (terrein, water, BRP; bij geen resultaat ook wegdeel), samen < 0,5 s; resultaat: DEPAC-klasse + bronwaarde + jaar.
- **Gebied tekenen:** vlakken in het gebied ophalen (maximaal 1000 per pagina, doorbladeren met `next`-links), bijsnijden op het gebied en oppervlakken per DEPAC-klasse optellen. Haalbaar tot enkele km²; voor grotere gebieden een maximum instellen of een raster bemonsteren (bv. 25 m).
- **Privacy:** alleen coördinaten gaan naar PDOK; BRP bevat geen persoons- of bedrijfsgegevens.
- **Bronvermelding:** Kadaster (BRT TOP10NL), RVO (BRP Gewaspercelen), via PDOK, open data (CC-BY / CC0 per dataset nagaan en vermelden).

## Open punten

1. Gemengd bos: 50/50 naald/loof, of één klasse.
2. TOP10NL "overig": altijd 8, of 7 binnen bebouwing.
3. Voor gelijkheid met OPS-LT eventueel LGN (WUR) apart aanvragen.

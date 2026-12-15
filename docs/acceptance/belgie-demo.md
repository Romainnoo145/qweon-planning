# België-demo — acceptatiebewijs

Bijgewerkt op 8 oktober 2026.

## Uitgevoerde controles

- API: **231 tests geslaagd**, inclusief profielen/avatar, wachtwoordwijziging, teambeheer, chauffeurwissels, complete rondes en atomair overzetten van opdrachtparen tussen busjes. Testdatabase gescheiden van de demo.
- Web: **181 tests geslaagd** na de aanpassing voor het zichtbare concept. Productiebuild, lint, E2E-typecheck en `git diff --check` geslaagd. De menucontroles voor Team gebruiken de nieuwe tweede zijbalk bij Instellingen.
- De normale en demo-toegangsmanifesten bevatten respectievelijk 53 en 54 routes. Rol-/tenantgrenzen blijven afgedwongen.
- Licentiecheck: 890 npm- en 30 Python-pakketten gecontroleerd; Pillow gebruikt de vastgelegde permissieve HPND/MIT-CMU-uitzondering.
- Databasemigratie voor profielfoto's toegepast; Alembic-schema gecontroleerd. De gegenereerde fictieve profielfoto is via de avatar-API opgeslagen en opgehaald als WebP.
- De zes oorspronkelijke rondes beginnen en eindigen bij hetzelfde depot Ingelmunster. Iedere ronde bevat tien opdrachten. Zes klantbezoeken plus vertrek en terugkomst zijn acht fysieke stops, omdat afleveren en ophalen op één klantadres kunnen samengaan.

## Desktop-E2E

Op de gepubliceerde demo (deployment 10) slaagden alle opdrachtformulieren op **Chromium 1440×900, Chromium 1366×768 en Firefox 1440×900**: inloggen, toevoegen, adrescontrole/correctie, bewerken, vast busje, annuleren, herladen, uitloggen en opnieuw inloggen. De scenarioflow op Chromium 1366 en Firefox slaagde eveneens. Geen horizontale overflow.

De eerste uitgebreide Chromium-routeflow stopte bij de controle voor laadcapaciteit: Bus 02 heeft 900 kg capaciteit en de gekozen extra levering zou 952 kg betekenen. De server weigerde correct met 422; het voorstel bleef ongewijzigd. De E2E is uitgebreid om dit expliciet te toetsen en vervolgens Bus 03 (1000 kg) te kiezen.

Daarna slaagde de volledige Chromium-keten (39,7 s) met de definitieve lokaal gebouwde frontend tegen de echte gehoste demo-API en eigen testdag 14 oktober:

1. Inloggen, demoscenario's en platformtoegang geweigerd (403).
2. Zestig opdrachten over zes complete rondes, gewicht en volume, nul ongeplande opdrachten; alle depotcoördinaten gelijk.
3. Voorstel sluiten en heropenen: nog geen chauffeursritten aangemaakt.
4. Met echte muisinvoer een klantstop verslepen; routeverzoek slaagt, knoppen blijven actief.
5. Een stop via het compacte menu verplaatsen; wegengeometrie wijzigt.
6. Overzetten naar een te kleine bus afwijzen zonder wijziging van revisie of routes; daarna succesvol naar Bus 03. Beide opdrachtkanten blijven samen, beide geometrieën veranderen, totaal blijft zestig.
7. Gekoppelde chauffeurs wisselen; ontbrekende chauffeur blokkeert vrijgeven.
8. Vrijgeven, intrekken en opnieuw vrijgeven.
9. Voortgang simuleren en herladen: vrijgave en voortgang blijven bewaard.

Er zijn geen wachtwoorden in testtraces opgeslagen; traces staan uit. Eigen testdagen 12–14 oktober voorkomen wijzigingen aan de oefendag van de gebruiker.

## Zichtbare Codex-browsercontrol

Daadwerkelijk doorgeklikt, naast de automatische tests:
- Inloggen, vier scenario's, opdracht toevoegen, aanpassen en op een bus vastzetten (eerdere klikronde).
- Datum kiezen door op het hele veld te klikken; zes volledige rondes berekenen in de voorstelpopup.
- Chauffeur van Bus 01 naar de reeds gekoppelde Lotte Claeys wijzigen: chauffeurs worden uitgewisseld.
- Producten op een kaartpunt: Autoatelier Zilverberk, 12 stuks winterbanden 225/45 R17, afleveren.
- Scrollbeweging midden op de kaart zoomt zichtbaar in, ook in de popup. Dit is bewijs van het wiel-/scrollpad; geen fysieke touchpad-hardwaretest.
- Nieuwe buskiezer, depotfoto, aantallen per ronde en kaartclusters visueel gecontroleerd.
- Instellingen via de avatar: tweede zijbalk, geladen profielfoto, profiel/wachtwoord/team bereikbaar.
- Mila De Clerck via Team bewerkt, opgeslagen en oorspronkelijke naam hersteld. Verwijderbevestiging geopend en geannuleerd. Wachtwoordformulier bekeken; daadwerkelijke wachtwoordmutaties zijn via API-tests bewezen.

De eerste zichtbare sleeptest legde een indexfout bloot nadat vaste depots uit de interne sorteerlijst waren weggelaten. Dit is hersteld door alle posities te registreren en depotgrepen vast en verborgen te houden. De daadwerkelijke muis-E2E is daarna geslaagd. De zichtbare eindcontrole na publicatie staat hieronder.

## Afbakening

- Fictieve namen, opdrachten, kentekens en afbeeldingen; echte publieke adressen uitsluitend voor routeberekening.
- Belgische dataset (6 oktober 2026), geen Duitsland; nog geen volledige Benelux-acceptatie.
- Geschatte rijtijd zonder verkeer, laden, lossen of pauzes; geen garantie op het globale optimum.
- E-mails worden opgevangen, geen klantmail verzonden. Wachtwoordherstel in de demo verloopt via beheer.
- WebKit/Safari is niet getest wegens ontbrekende systeemlibraries. Chromium en Firefox zijn wel uitgevoerd.
- Geen extra back-uptraject, nieuwe betaalde infrastructuur of reset van gebruikerswerk uitgevoerd voor deze afronding.
- De afgewezen ontwerpvarianten zijn verwijderd. De bestaande indeling gebruikt nu witte werkvlakken en 6 px scrollbalken in Chromium, met een dunne standaardscrollbalk als fallback.

Aanvullende zichtbare controle: op 12 oktober is Autoatelier Zilverberk via **Naar ander busje…** overgezet van Bus 01 naar Bus 03. Daarna toonde Bus 03 elf opdrachten, zeven klantstops, 55,1 km en 88 stuks laden. Bus 01 toonde negen opdrachten; de som bleef zestig. Via de nieuwe buskiezer is Bus 01 gekozen en Koen Vermeire opnieuw gekoppeld; Bus 02 kreeg automatisch Lotte Claeys terug.

## Definitieve publicatie en zichtbare eindcontrole

De definitieve deployment is succesvol gekoppeld aan de vaste demo-URL.

Browsercontrol op deze gepubliceerde versie bevestigde:
- Stop 3 Autocenter De Linde met de muis naar plek 4 gesleept. Garage Akkerzicht werd stop 3. De kaartlijn veranderde zichtbaar, afstand 47,0 → 47,8 km. Na opslaan waren alle sleepgrepen en menu's opnieuw actief; depotdetails bleven toegankelijk.
- Kaartpunt Garage De Meander toont **4 retour-winterbanden 205/55 R16 ophalen** én **8 zomerbanden 225/40 R18 afleveren**.
- Ronden expliciet vrijgegeven, vrijgave ingetrokken, concept opnieuw vrijgegeven.
- Eén taak gesimuleerd: **1 van 18 taken afgerond** op de gewijzigde Bus 01. De chauffeurkeuze werd daarna correct vergrendeld voor de gestarte rit.
- Pagina herladen: dezelfde vrijgave en voortgang bleven staan.

Bewijsbeelden in de threadmap:
- `demo-instellingen.png`: tweede zijbalk en daadwerkelijke profielfoto.
- `demo-route-producten.png`: gewijzigde stopvolgorde, kaart en producten van ophalen/afleveren.

## Concept direct in de dagplanning

De routes, stops en goederen zijn direct zichtbaar voor een concept. De knop **Bewerken** opent expliciet de bestaande reviewpopup voor het gekozen busje; laden, herladen en berekenen openen deze niet vanzelf. Vrijgeven blijft een actie in de popup. De berekeningsinstellingen staan ingeklapt onder de conceptroute.

Zichtbare browsercontrol: Bus 05 in het overzicht gekozen, Bewerken geopend, zes sleepgrepen beschikbaar, popup gesloten; Bus 05 en de stops blijven zichtbaar. Automatische regressietests bewaken ook gewijzigde stopvolgorde na sluiten, expliciete vrijgave en herladen zonder automatische popup.

De eerdere witte-vlakkenpublicatie was een aparte deployment. Op de publieke demo zijn zuiver witte panelen, afwezige ontwerpvarianten en 6 px scrollbalken via de DOM bevestigd. Lokaal is een stop met echte muisinvoer heen en terug gesleept: de kaart veranderde mee, afstand 47,8 → 48,6 → 47,8 km, met behoud na herladen.

## Herlancering 8 december 2026

Schone demo na het verwijderen van het oude Vercel-project en de oude Neon-opslag; geen oude voortgang hersteld.

- Bron: de laatst geaccepteerde versie, plus twee hostingfixes: het België-extract opnieuw vastgezet op 2026-12-07 (het extract van 2026-10-06 is bij Geofabrik verdwenen), en VROOM luistert op `$PORT` (Vercel gebruikt nu poort 80; anders faalde elke routeberekening met 503).
- Neon-project in aws-eu-central-1. Database `qweon_demo_belgie`; Alembic head `c583ea4067bf`.
- `demo-init` met de demo-organisatie, ankerdatum 2026-10-08, nieuw wachtwoord uit een 0600-bestand; routes berekend via een tijdelijke lokale planner/OSRM/VROOM op hetzelfde extract.
- Op de vaste URL bevestigd: homepage, `/health` (database ok), 401 zonder sessie, login met Secure/HttpOnly-cookie, platform 403, zes busjes, vier scenario's (60/60/6/0 opdrachten). Voorbeeld onderweg: Bus 03 gekozen, stop 2 aangeklikt met goederen. Routeberekening (VROOM + OSRM) via API en UI uitsluitend op fictieve testdag 14 oktober; scenariodagen ongewijzigd.

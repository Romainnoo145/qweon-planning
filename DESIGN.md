# Qweon werkplek: ontwerp

Geldt voor `apps/web` (plannerwerkplek). De chauffeursapp (`apps/driver`) is een bewuste uitzondering: die volgt **Google Maps** (besluit gebruiker, 28-09-2026), omdat chauffeurs die beeldtaal al kennen. Zie "Chauffeursapp" onderaan.

Basis: **TailAdmin** (TailAdmin/free-nextjs-admin-dashboard, MIT; 25-09-2026 op verzoek van de gebruiker). Componenten, maten, schaduwen, hoeken en de grijsschaal komen uit TailAdmin; de bron staat bovenaan elk bestand en in `NOTICE`. Eigen blijven: de letter (Schibsted Grotesk), lime als merkkleur, de kaart-eerst Dagplanning met genummerde stops (uit de eerdere richting "Dienstregeling") en een vaste kleur per busje.

## Doel en karakter

Een planner bij een transportbedrijf met 6–10 bestelbusjes importeert opdrachten, laat Qweon een voorstel berekenen, stelt bij en geeft vrij; chauffeurs werken de rit af in de app. Rustig, precies, praktisch. De kaart en de stopvolgorde krijgen de ruimte.

## Techniek

React 19 met Vite en React Router als single-page app; de FastAPI-API levert de gegevens. Geen Next.js: alles zit achter een login, dus server-rendering en vindbaarheid in zoekmachines voegen niets toe, terwijl een SPA na het inloggen direct tussen schermen wisselt zonder serververzoek per pagina. De chauffeursapp is native (Expo/React Native).

## Snelheid en gevoel

Het moet aanvoelen als een app, niet als een website. Regels voor ieder scherm:

- **Direct wisselen.** Navigeren gebeurt in de browser. Gegevens komen uit de TanStack Query-cache en worden op de achtergrond ververst; nooit een leeg scherm bij terugkeren.
- **Vooruit laden.** Bij hover of focus op een menu-item of rij alvast de gegevens ophalen.
- **Opslaan voelt direct.** Wijzigingen verschijnen meteen (optimistisch); bij 409/422 terugzetten met een melding.
- **Laden zonder schokken.** Skeletons op de plek van de inhoud, geen spinner over het hele scherm, geen verspringende layout.
- **De kaart blijft staan.** De kaart wordt niet opnieuw opgebouwd als je terugkeert naar Dagplanning; de camera beweegt vloeiend (hooguit 300 ms).
- **Slepen op 60 fps.** Tijdens het slepen alleen verplaatsen (transform); controle door de server pas na loslaten.
- **Budget.** JavaScript voor inloggen en werkplek samen ≤ 150 kB gzip; zware pagina's zoals import en planning laden apart. MapLibre laadt alleen op kaartpagina's; `/_ui` zit niet in de productiebuild. Reactie op een klik < 100 ms.

## Merk

Het originele Qweon-logo staat op de inlogkaart; de tandwielen uit het logo zijn het merkteken in de rail en in mobiele koppen. Lime is de merkkleur en is altijd een vlak met inkt erop, nooit tekst. Tekst is Nederlands, kort en concreet: werkwoorden die zeggen wat er gebeurt ("Voorstel berekenen", "Vrijgeven"), geen marketingtaal in werkschermen.

## Kleur

Tokens in `apps/web/src/styles/index.css`. Geen puur wit of zwart; Tailwinds `white` en `black` zijn overschreven.

- **Grijs** (`gray-25` t/m `gray-950`): de TailAdmin-schaal met dezelfde lichtheid, licht naar het merkgroen getint. Tekst `gray-800`, secundair `gray-500` (5,1:1 op wit, 4,7:1 op `gray-100`), kolomkoppen `gray-500`, randen `gray-200`, scheidingen `gray-100`, paginagrond `gray-50`.
- **Brand** (`brand-25` t/m `brand-800`): lime `#9ac221` als `brand-500`. Lime draagt altijd inkt (8,1:1), nooit witte tekst. `brand-950` `#1d3520` is het donkergroen van het hoofdmenu en de streep onder de actieve tab (wit erop 13,3:1).
- **Veldrand** `qw-line` (3,1:1): hoger dan TailAdmins `gray-300` (1,5:1), anders is een veld niet te zien (WCAG 1.4.11).
- **Stops**: ophalen lime, afleveren oranje `#e8813a`; dezelfde kleuren op de kaart, in de tijdlijn en als stip in de opdrachtenlijst.
- **Busjes**: tien vaste kleuren (`van-petrol` t/m `van-olijf`, `lib/vanColors.ts`, API `fleet/colors.py`). Een nieuw busje krijgt de minst gebruikte kleur; te wijzigen in Beheer. Dezelfde kleur voor de getekende bestelbus in iedere lijst, als routelijn op de kaart en in de chauffeursapp. Elke kleur haalt ≥ 5:1 met een licht icoon en op de kaart, en wijkt duidelijk af van lime, oranje en fout-rood.
- **Kenteken**: als Nederlandse kentekenplaat (`LicensePlate`): geel `plate-yellow` met inkt, links de EU-strook in `plate-blue`. De letters zijn echte tekst.
- **Meldingen**: waarschuwing als TailAdmin Alert (`warning-50` vlak, `warning-500` rand, icoon `warning-700` 5,2:1); fout `qw-danger` `#b42318`.

## Typografie

**Schibsted Grotesk** (variabel, OFL-1.1): een stevige, vriendelijke krantengrotesk met duidelijke cijfers, bewust geen standaardletter. Maten en gewichten van TailAdmin:

| Gebruik                                   | Klasse                       |
| ----------------------------------------- | ---------------------------- |
| Paginatitel                               | `text-xl font-semibold` (20) |
| Titel van dialoog of blad                 | `text-xl`/`text-lg semibold` |
| Kaarttitel                                | `text-base font-medium` (16) |
| Tekst, knoppen, velden, tabelcellen, menu | `text-theme-sm` (14)         |
| Bijzaken, kolomkoppen, badges, meta       | `text-theme-xs` (12)         |

De oudere `text-qw-*`-treden verwijzen naar dezelfde maten. Invoervelden zijn 16 px onder `md` (anders zoomt iOS Safari in). Tabulaire cijfers (`tabular-nums`) alleen op kale cijferreeksen: aantallen, stopnummers en datums met streepjes. Nooit op iets met een punt, komma of dubbele punt: in deze letter worden die dan even breed als een cijfer ("Oudegracht 40 , Utrecht", "142 ,6 km").

## Ruimte en maat

Zoals TailAdmin: paginamarge `p-4 md:p-6`, kaartkop `px-6 py-5`, tabelcellen `px-5 py-4`, kolomkoppen `px-5 py-3`. Knoppen en velden 44 px hoog, kleine knoppen 36 px, aanraakdoelen op mobiel minimaal 44 px. Planpaneel op desktop 384 px breed, 16 px van de randen.

## Vorm

Hoeken van TailAdmin: knoppen, velden, menu-items `rounded-lg` (8), tabellen en meldingen `rounded-xl` (12), kaarten, menu's en planpaneel `rounded-2xl` (16), dialogen `rounded-3xl` (24), badges en personen `rounded-full`. Een busje is een eigen tekening van een bestelbus van opzij in zijn vaste kleur, zonder vlak eromheen; niet gekozen of inactief is hij grijs. Personen zijn rond: foto als die er is (alleen in de demo), anders initialen. Busje met chauffeur (`VanDriver`): de bus links, rechts de busnaam met kentekenplaat en daaronder de naam van de chauffeur, zonder foto. Ontbreekt de chauffeur, dan staat er "Geen chauffeur". In de open rit staat de naam alleen in de chauffeurkeuze.

Kaarten hebben een rand in `gray-200` op wit, zonder schaduw. Schaduw alleen voor wat zweeft: `shadow-theme-lg` (menu, popover, melding) en `shadow-theme-xl` (dialoog, blad, planpaneel); knoppen en velden `shadow-theme-xs`. Focus: 2 px inktrand met ruimte, alleen bij toetsenbordfocus; velden krijgen daarbij een brandrand en zachte ring zoals TailAdmin.

## Beweging

150–200 ms met `ease-qw` (cubic-bezier(0.2, 0, 0, 1)), alleen transform, opacity en kleur. Knoppen krimpen bij indrukken naar 98 %. Bij `prefers-reduced-motion` beweegt niets.

## App-schil en navigatie

- **Rangorde:** donkergroen hoofdmenu, witte bovenbalk per pagina, grijs werkvlak, witte kaarten.
- **Desktop:** de ingeklapte zijbalk van TailAdmin (90 px) in `brand-950`: alleen iconen op één middenlijn. Actief is alleen het icoon: lime (`brand-300`, 8,7:1) en dikker getekend, geen vlak erachter; inactief wit op 70 %, bij hover wit. Focus is daar een witte omlijning. De naam verschijnt als tooltip bij hover of toetsenbordfocus; Escape verbergt hem. Bovenaan het merkteken, onderaan de avatar met het accountmenu (TailAdmin UserDropdown). De uitgeklapte zijbalk (290 px) nemen we niet over: die kost de kaart te veel ruimte.
- **Mobiel:** balk onderin in hetzelfde donkergroen met icoon en label: Dagplanning, Opdrachten, Beheer, Account. Actief: limoen icoon, dikker getekend, label wit en vet; inactief wit op 70 %; geen vlak.
- **Kaartpagina's:** de kaart vult het vlak; het planpaneel zweeft links (desktop) of is een blad onderin (mobiel). De paginatitel staat in het paneel.
- **Gewone pagina's:** `PageHeader` is een witte, meescrollende bovenbalk (TailAdmin AppHeader, rand onder): titel links, acties rechts. Tabs horen bij de kop en staan er onderin als onderstreepte tabs (`TabsList variant="line"`), niet los op het werkvlak. Inhoud in `ComponentCard`-kaarten.
- **Filters** (status bij Opdrachten): chips in één regel die op een smal scherm opzij schuift. Gekozen: donkergroen `brand-950` met witte tekst en limoen aantal; niet gekozen: wit met grijze rand.
- **Platformbeheer** ziet alleen Organisaties.

## Componenten en bronnen

Eerst de corpus, dan pas zelf bouwen (masterprompt §3.3). Alles staat in `apps/web/src/components`; overzicht op `/_ui` (alleen in ontwikkeling).

| Component                                                          | Bron                                                                                |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Button, badges, tabs (ChartTab), velden (InputField, Select)       | TailAdmin (vorm), shadcn/ui met Radix (gedrag, toegankelijkheid)                    |
| Table                                                              | TailAdmin BasicTableOne/RecentOrders (vorm), shadcn/ui; label verplicht             |
| Dialog, Sheet, DropdownMenu, Popover, Switch                       | TailAdmin modal/Dropdown/UserDropdown/Switch (vorm), shadcn/ui met Radix            |
| ComponentCard, PageHeader, Avatars (busje, persoon), Alert-melding | TailAdmin ComponentCard, PageBreadCrumb, AvatarText, Alert                          |
| Calendar, DatePicker, Toaster, EmptyState                          | shadcn/ui; tekeningen eigen werk (`components/empty`)                               |
| AuthLayout (inloggen)                                              | shadcn/ui block `login-02`                                                          |
| AppNav (rail, onderbalk)                                           | TailAdmin AppSidebar (MIT), traccar-web BottomMenu (Apache-2.0)                     |
| Dagplanning, MapCanvas                                             | traccar-web MainPage en `src/map/*`, MapLibre GL, OpenFreeMap; stoplijst eigen werk |

Knoppen: hoofdactie lime met inkt; secundair wit met `gray-300`-ring zoals TailAdmin outline; ghost alleen tekst; verwijderen rood.

## Labels

Status als TailAdmin-badge (light): klein, volledig rond, zacht vlak.

| Soort      | Badge                 | Voorbeelden                           |
| ---------- | --------------------- | ------------------------------------- |
| Positief   | lichtgroen `positive` | Klaar, Actief, Gevonden, Standaard    |
| Afgesloten | grijs `done`          | Ingepland, Geannuleerd, Inactief      |
| Aandacht   | geel `attention`      | Adres controleren, Geen chauffeur     |
| Blokkeert  | rood `danger`         | Adres niet gevonden                   |
| Stopsoort  | lime of oranje        | Ophalen, Afleveren (in detailpanelen) |

In de opdrachtentabel staan ophalen en afleveren als stip in de stopkleur voor het adres. Hooguit één statusbadge per rij. Tekst op een badge minimaal 6:1.

## Stops en planning

Busjes kiezen voor een voorstel gaat met kiesbare rijen (verborgen checkbox over de hele rij): gekozen heeft een rand en een rond vinkje in de kleur van het busje, niet gekozen een grijs busje en een leeg rondje. Per rij alleen busnaam, kentekenplaat en chauffeur; geen laadvermogen. Geen schakelaars.

**Wat er meegaat: inhoud en pakketjes, geen kilo's.** Planner en chauffeur denken in wat het is en hoeveel dozen ("10 pakketjes Horecabenodigdheden"). Elke opdracht heeft een inhoud (aard der goederen, zoals op een CMR-vrachtbrief) en een aantal pakketjes. Kilo's zijn waar Qweon mee rekent en staan alleen klein in details. In de dagplanning staat de inhoud vooraan in de grijze regel onder elk adres; rechts een pakketjes-label (doosje plus aantal). Een klik op dat label opent een pop-up (geen paneel ernaast, niet uitklappen in de lijst, geen stappenbalk): inhoud als titel, aantal, gewicht en opdrachtnummer, dan ophalen en afleveren in dezelfde kleuren als de stops (limoen, oranje, stopnummer in de cirkel), dan de instructie en een link naar de opdracht bij Opdrachten. Op desktop naast de lijst, op mobiel eronder. In de chauffeursapp staat de inhoud op een eigen regel met doosje direct onder het adres, en "In het busje na deze stop" telt in pakketjes. Een instructie (poortcode, achterom) staat onder de tekst van de stop, opgebouwd als de pakketjesregel: oranje info-icoon op de tekstlijn, tekst op dezelfde inspringing, geen vlak eromheen; niet over de volle breedte boven de knoppen. Bovenin staat naast de busnaam de Nederlandse kentekenplaat en rechts de foto (demo) of initialen van de chauffeur als profielrondje, net als in de webapp.

Een rit is een kaart met de getekende bus in zijn vaste kleur: titel (busnaam) met kentekenplaat, daaronder afstand, rijtijd, aantal stops en pakketjes als één zin; de chauffeur staat in de keuzelijst eronder. Na vrijgeven krijgen afgemelde stops een wit vinkje op donkergroen (`brand-950`) in plaats van het nummer en een gedempt adres; geen extra woord in beeld, een schermlezer hoort "gedaan". De stops staan als **dienstregeling**: een rond nummer per stop (lime met inkt voor ophalen, oranje met donkere inkt voor afleveren) op een doorlopende tijdlijn in `qw-timeline`; straat op de body-trede, postcode en plaats op meta; rechts het aantal pakketjes met een doosje, tabulair. Een pil (bijvoorbeeld Adres controleren) staat onder het adres. Ingeklapte ritten zijn één regel: busnaam, chauffeur en aantal stops.

Gedeelde locaties krijgen één kaartanker met alle stopnummers; elk nummer blijft aanklikbaar. Stops zijn binnen hetzelfde busje te verslepen via een greep: muis, touch en pijltoetsen. Een invoeglijn toont de bestemming, de lijst reageert direct en bij weigering door de server wordt het opgeslagen voorstel teruggezet. Vrijgegeven ritten zijn niet versleepbaar. Vrijgeven is altijd een bewuste actie.

## Lege staten

Eigen tekeningen van 96 px in één stijl: omlijning in inkt (1,75 px), zacht groen vlak, lime accent, grondlijn. Ze laten zien wat er straks komt: een stoplijst (ritten), een klembord met opdrachtregels (opdrachten), een busje, een gebouw met tandwiel (organisaties). Daaronder een korte titel, één zin hoe je hem vult en hooguit één actie.

## Datums, taal en gedrag

Datums worden getoond als dd-mm-jjjj, met een Nederlandse kalender waarin de week op maandag begint; naar de API gaat altijd `jjjj-mm-dd`, zonder tijdzoneverschuiving. Nederlands, korte concrete labels, fouten op de plek waar je ze kunt herstellen. Gewicht eerst; volume en laadmeters alleen als ze zijn ingesteld. Geen decoratieve of verzonnen cijfers. Vanaf 320 px geen horizontale paginascroll. WCAG 2.2 AA; axe-scan per scherm op 1440, 1024, 390 en 320 px.

## Verboden

Uit de "De-slop"-lijst van de design-system-gids (RoboNuggets) en de taste-skill:

- Puur wit (#fff) of puur zwart (#000); tint iedere neutrale kleur.
- Gradient-tekst; gradients als versiering.
- Gekleurde linkerstrepen op kaarten of meldingen; gebruik een getint vlak.
- Glassmorphism of blur als standaard.
- Het "heldengetal"-blok: groot getal, klein label, gekleurd accent.
- Rijen identieke kaarten met hetzelfde icoon, dezelfde kop en hetzelfde tekstblok.
- Em-dashes in de tekst; gebruik komma, dubbele punt of punt.
- Standaardletters zonder afweging (Inter, Geist, Plus Jakarta, Figtree, DM Sans).
- Losse pixelwaarden of kleurcodes voor tekstmaat, gewicht, hoek of kleur buiten de tokens.
- Standaard browserbediening (grote zwarte vinkjes): gebruik de TailAdmin-schakelaar, kiesbare rijen of een eigen radiogroep.
- Actieve menu-items of tabs als gekleurd vlak; actief is kleur en dikte van het icoon, of een streep onder de tab.
- Dubbele navigatie; dezelfde titel op meerdere balken; iconen zonder functie; pillen als versiering; marketingtekst in werkschermen; emoji.

Ontwerpwijzigingen mogen geen extra dagelijkse stappen toevoegen.

## Referenties

- Corpus (`steroids`): shadcn-ui/ui, TailAdmin/free-nextjs-admin-dashboard, traccar/traccar-web, radix-ui/colors.
- RoboNuggets-designpakket: Mobbin-schermen (Squarespace Orders), design-system-gids ("De-slop"), design-systems-voorbeelden. Alleen als beeldreferentie, niets gekopieerd.
- Beeldreferentie chauffeursapp: Google Maps (kleuren en vormen) en Spoke (voorheen Circuit, opbouw van kaart met blad).

## Chauffeursapp

Google Maps-stijl, met HeroUI Native als componentbasis. Kleuren in `apps/driver/global.css`, gebruik in `apps/driver/src/lib/van-colors.ts`.

- **Letter:** Roboto, de systeemletter van Android. Niets mee te leveren.
- **Vlakken:** wit, secundair `#f1f3f4`, scheidingen `#e8eaed`, tekst `#202124` (16,1:1) en secundair `#5f6368` (6,3:1).
- **Knoppen:** pilvorm, 56 dp. Hoofdactie Google-blauw `#1a73e8` met witte tekst ("Navigeer"); afmelden tonaal lichtblauw met blauwe tekst.
- **Route:** nog te rijden Google-blauw met donkerdere rand, het gereden deel grijs `#9aa0a6`.
- **Stops:** zoals Google-tussenstops. Wit met nummer en een rand in de soort (ophalen groen `#188038`, afleveren oranje `#e37400`), de stop die nu aan de beurt is gevuld rood `#ea4335`, afgemeld een wit vinkje op donkergroen `#1d3520` zoals in de webapp. Dezelfde marker op de kaart en in de lijst.
- **Kaart:** OpenFreeMap met Google-kleuren (water `#aadaff`, parken `#ceead6`, snelwegen geel) en Nederlandse plaatsnamen.
- **Busje:** dezelfde getekende bestelbus als in de web-app (`VanAvatar`), in zijn vaste kleur, bovenin zonder vlak eromheen.
- **Bovenbalk:** wit en volledig rond met schaduw, zoals de zoekbalk van Google Maps. Account als rond knopje ernaast.
- **Instructies:** lichtgeel vlak `#fef7e0`, geen gekleurde rand.
- Alleen een licht thema: chauffeurs kijken in de cabine vaak tegen fel daglicht in.
- Taste-skill voor ieder scherm.

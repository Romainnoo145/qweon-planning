// Demogegevens: een verzonnen koeriersbedrijf rond Utrecht met 8 busjes. Coördinaten komen uit
// PDOK (opgezocht via de plandienst), zodat kaart en routes kloppen zonder internet bij het starten.
// Bedrijfs- en persoonsnamen zijn verzonnen.

export const ORGANISATION = 'Demo Transport Utrecht';

export const PEOPLE = {
  platform: { name: 'Qweon Platformbeheer', email: 'platform@demo.example.com' },
  admin: { name: 'Sanne de Vries', email: 'sanne@demo.example.com' },
  planner: { name: 'Mark Jansen', email: 'mark@demo.example.com' },
};

// Demofoto's (TailAdmin, MIT; apps/web/public/demo-avatars). Alleen de demo toont foto's.
export const PHOTOS = {
  'Qweon Platformbeheer': 'user-05.jpg',
  'Sanne de Vries': 'user-09.jpg',
  'Mark Jansen': 'user-01.jpg',
  'Henk Bosman': 'user-29.jpg',
  'Ahmed El Amrani': 'user-16.jpg',
  'Joost van Leeuwen': 'user-08.jpg',
  'Priya Ramdin': 'user-26.jpg',
  'Kees Verbeek': 'user-25.jpg',
  'Lisa Hoekstra': 'user-28.jpg',
  'Tom de Graaf': 'user-32.jpg',
  'Yusuf Demir': 'user-17.jpg',
};

export const DEPOT = {
  name: 'Depot Nieuwegein',
  address: 'Ravenswade 54, Nieuwegein',
  lat: 52.05102,
  lng: 5.11664,
};

// email alleen bij chauffeurs met app-toegang.
export const DRIVERS = [
  { name: 'Henk Bosman', phone: '06 1234 5601', email: 'henk@demo.example.com' },
  { name: 'Ahmed El Amrani', phone: '06 1234 5602', email: 'ahmed@demo.example.com' },
  { name: 'Joost van Leeuwen', phone: '06 1234 5603', email: 'joost@demo.example.com' },
  { name: 'Priya Ramdin', phone: '06 1234 5604' },
  { name: 'Kees Verbeek', phone: '06 1234 5605' },
  { name: 'Lisa Hoekstra', phone: '06 1234 5606' },
  { name: 'Tom de Graaf', phone: '06 1234 5607' },
  { name: 'Yusuf Demir', phone: '06 1234 5608' },
];

// Busje i rijdt standaard met chauffeur i.
export const VEHICLES = [
  { name: 'Bus 1', plate: 'V-381-KT', capacityKg: 1200 },
  { name: 'Bus 2', plate: 'V-512-HN', capacityKg: 1200 },
  { name: 'Bus 3', plate: 'V-647-RD', capacityKg: 1200 },
  { name: 'Bus 4', plate: 'V-209-LX', capacityKg: 1200 },
  { name: 'Bus 5', plate: 'V-874-PB', capacityKg: 1000 },
  { name: 'Bus 6', plate: 'V-136-ZG', capacityKg: 1000 },
  { name: 'Bus 7', plate: 'V-958-SF', capacityKg: 800 },
  { name: 'Bus 8', plate: 'V-423-JV', capacityKg: 800 },
];

// Ophaaladressen: bedrijven op bedrijventerreinen.
const PICKUPS = {
  kempen: ['Groothandel De Kempen', 'Atoomweg 50, Utrecht', 52.10732, 5.06499],
  drukkerij: ['Drukkerij Lage Weide', 'Nijverheidsweg 25, Utrecht', 52.10333, 5.08141],
  kantoor: ['Kantoorvakhandel Europalaan', 'Europalaan 40, Utrecht', 52.06595, 5.10833],
  bloemen: ['Bloemengroothandel Houten', 'Meidoornkade 22, Houten', 52.03948, 5.14127],
  bison: ['Magazijn Bisonspoor', 'Bisonspoor 1100, Maarssen', 52.13497, 5.03031],
  elektro: ['Elektrotechniek Planetenbaan', 'Planetenbaan 16, Maarssen', 52.12699, 5.03825],
  meubel: ['Meubelatelier Bunnik', 'Kosterijland 14, Bunnik', 52.0618, 5.20764],
  installatie: ['Installatiebedrijf Einsteinbaan', 'Einsteinbaan 1, Nieuwegein', 52.03812, 5.10329],
  bakkerij: ['Bakkerij Wattbaan', 'Wattbaan 51, Nieuwegein', 52.03441, 5.10331],
  verpakking: ['Verpakkingen Zonnebaan', 'Zonnebaan 12, Utrecht', 52.11895, 5.04288],
  koffie: ['Koffiebranderij Proostwetering', 'Proostwetering 105, Utrecht', 52.11448, 5.03784],
};

// Wat elke afzender meegeeft (aard der goederen, zoals op een vrachtbrief).
const GOODS = {
  kempen: 'Horecabenodigdheden',
  drukkerij: 'Drukwerk',
  kantoor: 'Kantoorartikelen',
  bloemen: 'Snijbloemen',
  bison: 'Webshoppakketten',
  elektro: 'Elektrotechnische onderdelen',
  meubel: 'Meubels, gemonteerd',
  installatie: 'Installatiemateriaal',
  bakkerij: 'Brood en banket',
  verpakking: 'Verpakkingsmateriaal',
  koffie: 'Koffiebonen',
};

// Afleveradressen: winkels, praktijken en een paar particulieren in de regio.
const DELIVERIES = {
  oudegracht: ['Boekhandel Oudegracht', 'Oudegracht 158, Utrecht', 52.09194, 5.11863],
  voorstraat: ['Lunchroom De Voorstraat', 'Voorstraat 38, Utrecht', 52.09482, 5.11992],
  twijnstraat: ['Fietsenmaker Twijnstraat', 'Twijnstraat 25, Utrecht', 52.08306, 5.1233],
  biltstraat: ['Apotheek Biltstraat', 'Biltstraat 120, Utrecht', 52.09551, 5.13254],
  nachtegaal: ['Tandartspraktijk Nachtegaal', 'Nachtegaalstraat 45, Utrecht', 52.09194, 5.13053],
  reiger: ['Kapsalon Reigerstraat', 'Burgemeester Reigerstraat 60, Utrecht', 52.08944, 5.13618],
  zuilen: ['Bouwbedrijf Zuilen', 'Amsterdamsestraatweg 300, Utrecht', 52.10142, 5.09847],
  lombok: ['Fam. de Boer', 'Vleutenseweg 250, Utrecht', 52.09329, 5.09585],
  rijnlaan: ['Sportschool Rijnlaan', 'Rijnlaan 70, Utrecht', 52.07535, 5.11436],
  ostade: ['Huisartsenpraktijk Oost', 'Adriaen van Ostadelaan 120, Utrecht', 52.08036, 5.14141],
  zadelstraat: ['Galerie Zadelstraat', 'Zadelstraat 18, Utrecht', 52.09003, 5.11942],
  oudenoord: ['Architectenbureau Oudenoord', 'Oudenoord 330, Utrecht', 52.099, 5.10916],
  slotlaan: ['Restaurant De Slotlaan', 'Slotlaan 180, Zeist', 52.08591, 5.24478],
  zeist: ['Makelaardij Zeist', 'Utrechtseweg 60, Zeist', 52.08976, 5.22658],
  montauban: ['Bloemist Montauban', 'Montaubanstraat 30, Zeist', 52.08532, 5.23833],
  rond: ['Kinderopvang Het Rond', 'Het Rond 5, Houten', 52.03482, 5.1689],
  julianalaan: ['Opticien Julianalaan', 'Julianalaan 40, Bilthoven', 52.12927, 5.2088],
  rembrandt: ['Fam. Visser', 'Rembrandtlaan 20, Bilthoven', 52.13001, 5.20106],
  benschop: ['Dierenkliniek IJsselstein', 'Benschopperstraat 20, IJsselstein', 52.01879, 5.04235],
  ijsselstein: ['Kaaswinkel IJsselstein', 'Utrechtsestraat 40, IJsselstein', 52.02006, 5.04427],
  rijnstraat: ['Wijnhandel Woerden', 'Rijnstraat 20, Woerden', 52.08687, 4.8842],
  woerden: ['Boekhandel Woerden', 'Voorstraat 50, Woerden', 52.08616, 4.88592],
  amersfoort: ['Brasserie Langestraat', 'Langestraat 60, Amersfoort', 52.1559, 5.38999],
  langedreef: ['Autogarage Vianen', 'Lange Dreef 11, Vianen', 51.98342, 5.10552],
  vianen: ['Slagerij Vianen', 'Voorstraat 70, Vianen', 51.99379, 5.0928],
  bunnik: ['Dorpshuis Bunnik', 'Dorpsstraat 40, Bunnik', 52.06755, 5.20086],
  veenendaal: ['Tuincentrum Veenendaal', 'Nieuweweg 20, Veenendaal', 52.03061, 5.55646],
  vleuten400: ['Schoenmakerij Lombok', 'Vleutenseweg 400, Utrecht', 52.09417, 5.0897],
  neckardreef: ['Basisschool Overvecht', 'Neckardreef 5, Utrecht', 52.11506, 5.12386],
  marnixlaan: ['Fam. Bakker', 'Marnixlaan 60, Utrecht', 52.10606, 5.0931],
  gageldijk: ['Kwekerij Gageldijk', 'Gageldijk 100, Utrecht', 52.12675, 5.10913],
  winthont: ['Fysiotherapie Hoograven', 'Winthontlaan 30, Utrecht', 52.05666, 5.10894],
  jutfaseweg: ['Fotostudio Jutfaseweg', 'Jutfaseweg 150, Utrecht', 52.07093, 5.11735],
  weerdsingel: ['Hotel Weerdsingel', 'Weerdsingel O.Z. 20, Utrecht', 52.09679, 5.11828],
  driebergen: [
    'Drogisterij Driebergen',
    'Hoofdstraat 100, Driebergen-Rijsenburg',
    52.0564,
    5.27446,
  ],
  onderdoor: ['Cadeauwinkel Houten', 'Onderdoor 20-1, Houten', 52.03439, 5.16905],
};

const NOTES = {
  poort: 'Code van de poort is 1684',
  achterom: 'Achterom, bel aan bij de loods',
  receptie: 'Afleveren bij de receptie',
  breekbaar: 'Breekbaar: glaswerk, niet stapelen',
  lift: 'Derde verdieping, lift aanwezig',
  laadperron: 'Laden aan laadperron 3',
};

// Vandaag heeft elke opdracht een vast busje (1-3, per regio), zoals een planner vaste klanten
// op een vaste bus zet; zo rijden er vandaag drie busjes. Zelfde volgorde als TODAY.
const TODAY_VANS = [1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 1, 1];

// [ophaal, aflever, kg, opmerking]
const TODAY = [
  ['kempen', 'oudegracht', 45, null],
  ['kempen', 'twijnstraat', 120, 'achterom'],
  ['drukkerij', 'voorstraat', 30, null],
  ['drukkerij', 'zadelstraat', 25, 'breekbaar'],
  ['kantoor', 'rijnlaan', 60, null],
  ['kantoor', 'jutfaseweg', 40, 'lift'],
  ['bloemen', 'rond', 35, null],
  ['bloemen', 'onderdoor', 20, null],
  ['installatie', 'langedreef', 180, 'laadperron'],
  ['bakkerij', 'winthont', 30, null],
  ['verpakking', 'zuilen', 150, null],
  ['koffie', 'lombok', 15, 'poort'],
];

const TOMORROW = [
  ['kempen', 'biltstraat', 80, null],
  ['kempen', 'nachtegaal', 55, 'receptie'],
  ['kempen', 'reiger', 40, null],
  ['drukkerij', 'oudenoord', 90, 'lift'],
  ['drukkerij', 'weerdsingel', 35, 'receptie'],
  ['drukkerij', 'zadelstraat', 25, 'breekbaar'],
  ['kantoor', 'ostade', 60, null],
  ['kantoor', 'rijnlaan', 45, null],
  ['bloemen', 'montauban', 70, 'achterom'],
  ['bloemen', 'slotlaan', 50, null],
  ['bloemen', 'bunnik', 30, null],
  ['bison', 'woerden', 140, null],
  ['bison', 'rijnstraat', 210, 'laadperron'],
  ['elektro', 'marnixlaan', 65, 'poort'],
  ['elektro', 'gageldijk', 180, null],
  ['meubel', 'zeist', 160, 'lift'],
  ['meubel', 'driebergen', 95, null],
  ['meubel', 'amersfoort', 240, 'achterom'],
  ['installatie', 'benschop', 110, null],
  ['installatie', 'ijsselstein', 75, null],
  ['installatie', 'vianen', 130, 'laadperron'],
  ['bakkerij', 'voorstraat', 40, null],
  ['bakkerij', 'twijnstraat', 30, null],
  ['bakkerij', 'rond', 25, 'receptie'],
  ['verpakking', 'neckardreef', 85, 'receptie'],
  ['verpakking', 'julianalaan', 50, null],
  ['verpakking', 'rembrandt', 20, 'poort'],
  ['koffie', 'vleuten400', 35, null],
  ['koffie', 'veenendaal', 190, null],
  ['koffie', 'oudegracht', 25, null],
];

// Morgen, zonder coördinaten: de planner controleert het adres live (PDOK geeft keuzes).
const TOMORROW_TO_CHECK = [
  ['kempen', ['Café De Kanaalweg', 'Kanaalweg 17, Utrecht'], 60, null],
  ['drukkerij', ['Studio Lange Elisabeth', 'Lange Elisabethstraat 30, Utrecht'], 20, null],
];

// Voor de live import tijdens de demo.
const EXTRA = [
  ['kempen', 'lombok', 30, null],
  ['kantoor', 'winthont', 55, 'receptie'],
  ['bloemen', 'onderdoor', 40, null],
  ['elektro', 'zuilen', 120, 'laadperron'],
  ['koffie', 'jutfaseweg', 20, null],
];

function stop([name, address, lat, lng]) {
  return { name, address, coordinates: { lat, lng } };
}

/** Aantal pakketjes bij een gewicht: dozen van ongeveer 12 kg, minstens 1. Vast, geen toeval. */
function packagesFor(kg) {
  return Math.max(1, Math.round(kg / 12));
}

function order(prefix, number, [pickup, delivery, kg, note]) {
  const target = Array.isArray(delivery) ? { name: delivery[0], address: delivery[1] } : null;
  return {
    id: `${prefix}-${number}`,
    reference: `DT-${number}`,
    ...(note ? { note: NOTES[note] } : {}),
    packages: packagesFor(kg),
    goods: GOODS[pickup],
    weightKg: kg,
    pickup: stop(PICKUPS[pickup]),
    delivery: target ?? stop(DELIVERIES[delivery]),
  };
}

/**
 * Opdrachten per dag; nummers lopen door zodat referenties uniek en herkenbaar zijn.
 * `todayVans[id]` is het busjesnummer (1-3) dat die opdracht van vandaag rijdt.
 */
export function demoOrders() {
  let number = 4800;
  const next = (prefix, rows) => rows.map((row) => order(prefix, ++number, row));
  const today = next('DTU', TODAY);
  return {
    today,
    todayVans: Object.fromEntries(today.map((row, index) => [row.id, TODAY_VANS[index]])),
    tomorrow: [...next('DTU', TOMORROW), ...next('DTU', TOMORROW_TO_CHECK)],
    extra: next('DTU', EXTRA),
  };
}

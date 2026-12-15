// global.css wordt door Uniwind (Metro) verwerkt; voor TypeScript is het een gewone import.
declare module '*.css';

// Afbeeldingen: Metro geeft een asset-verwijzing terug die <Image source> accepteert.
declare module '*.png' {
  const source: number;
  export default source;
}

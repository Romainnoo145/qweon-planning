export type Coordinates = {lat:number; lng:number};
import type { CountryCode } from './geocoding/country.ts';
export type Address = {name?:string; address:string; countryCode?:CountryCode; coordinates?:Coordinates};

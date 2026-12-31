/** Who there is to be: this many species, each in three coats. web/animals.ts draws them. */
export const SPECIES = 24, COATS = 3;
export const LOOKS = SPECIES * COATS;

/** Looks are numbered twelve species at a time, so when more species move in, nobody who's here turns into someone else. */
const TWELVE = 12;
export const speciesOf = (look: number) => (look % TWELVE) + TWELVE * Math.floor(look / (TWELVE * COATS));
export const coatOf = (look: number) => Math.floor(look / TWELVE) % COATS;

import { post } from "./words.ts";

/** Speech to text. In your office the bridge does it. The public site has no bridge, so there demo/ears.ts takes this file's place. */
export const hear = async (sound: Blob) => (await post<{ text: string }>("/hear", sound)).text;

/** Fetches whatever hearing needs, ahead of time. */
export const load = () => {};
/** How much of that is here, from 0 to 1, or null when nothing is on its way. */
export const loading = (): number | null => null;

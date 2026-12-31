/** The public page. It shows each visitor the office on their own computer, in a frame. */
export const SITE = "https://codingcubicle.codyh.xyz";
/** Where it looks for that office. */
export const OFFICE = "http://localhost:4747";

/** What the office says once it's there, and what the public page says back. */
export const HERE = "office here", WELCOME = "welcome";

/**
 * In a frame, the office stays shut unless the public page is around it. Anyone else's page could lay itself over it,
 * and have you press things you can't see. The browser vouches for who a message is from.
 */
export async function framedBySite() {
  if (parent === window) return;
  const welcomed = new Promise<void>((open) => addEventListener("message", ({ source, origin, data }) => source === parent && origin === SITE && data === WELCOME && open()));
  parent.postMessage(HERE, SITE);
  await welcomed;
}

/** What's in a row on someone's desk. Take something away and its place stays empty, so nothing else moves. */
export type Row<T> = (T | null)[];

/** In the first empty place. With none left, the one that has been there longest goes. */
export function add<T>(row: Row<T>, one: T, places: number): Row<T> {
  const free = row.indexOf(null);
  return free < 0 ? [...row, one].slice(-places) : row.with(free, one);
}

/** Nothing at all once the last one is gone. */
export function without<T>(row: Row<T>, n: number): Row<T> | null {
  const left = row.with(n, null);
  return left.some((one) => one !== null) ? left : null;
}

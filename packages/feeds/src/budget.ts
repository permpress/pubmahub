// A small document can repeat a feed's authors or base address into every item, so
// what is returned is bounded as well as what is read.

/** Characters across all items, measured as they would serialise. */
export const RESULT_LIMIT = 16_000_000;

export const RESULT_WARNING = "the items grew larger than a result may be; later items were left out";

export function resultBudget(): (value: unknown) => boolean {
  let used = 0;
  return (value) => (used += JSON.stringify(value).length) <= RESULT_LIMIT;
}

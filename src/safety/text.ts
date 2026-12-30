const isLow = (unit: number) => unit >= 0xdc00 && unit <= 0xdfff;
const isHigh = (unit: number) => unit >= 0xd800 && unit <= 0xdbff;

// Windows are counted in characters: counted in UTF-16 units, emoji would push text out of them.

/** Offset `count` characters before `at`. */
export function back(text: string, at: number, count: number): number {
  while (at > 0 && count-- > 0) at -= at > 1 && isLow(text.charCodeAt(at - 1)) && isHigh(text.charCodeAt(at - 2)) ? 2 : 1;
  return at;
}

/** Offset `count` characters after `at`. */
export function ahead(text: string, at: number, count: number): number {
  while (at < text.length && count-- > 0) at += isHigh(text.charCodeAt(at)) && isLow(text.charCodeAt(at + 1)) ? 2 : 1;
  return at;
}

/** How many of the sorted offsets are not after `at`. */
export function countUpTo(offsets: number[], at: number): number {
  let low = 0;
  let high = offsets.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((offsets[middle] ?? Infinity) <= at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Return a function that gives the line number of an offset. */
export function lineCounter(text: string): (at: number) => number {
  let starts: number[] | undefined;
  return (at) => {
    if (!starts) {
      starts = [0];
      for (let end = text.indexOf("\n"); end >= 0; end = text.indexOf("\n", end + 1)) starts.push(end + 1);
    }
    return countUpTo(starts, at);
  };
}

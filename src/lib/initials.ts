/** The letters a name's first and last words start with: "MR" for Maya Rao, "Z" for Zoë. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  // By character, as half of an emoji is nothing.
  return ends.map((word) => [...word][0].toLocaleUpperCase()).join('');
}

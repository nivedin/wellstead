/** A line of a pasted program as the paste page shows it: its first line as the title, lines without numbers as headings. */
export type PastedLine = { text: string; style: 'title' | 'heading' | 'line' | 'blank' };

export function pastedLines(text: string): PastedLine[] {
  let titled = false;
  return text.split('\n').map((raw) => {
    const line = raw.trimEnd();
    if (!line.trim()) return { text: '', style: 'blank' };
    if (!titled) {
      titled = true;
      return { text: line, style: 'title' };
    }
    return { text: line, style: /\d/.test(line) ? 'line' : 'heading' };
  });
}

/** The exercises a pasted program seems to name, without their numbers, to show while it's read. */
export function pastedNames(text: string): string[] {
  return pastedLines(text)
    .filter((l) => l.style === 'line')
    .map((l) =>
      l.text
        .replace(/[-–•*]\s+/, '')
        .replace(/[:@,]?\s*\d.*$/, '')
        .trim(),
    )
    .filter((name) => name.length > 1);
}

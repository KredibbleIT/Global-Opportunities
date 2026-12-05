// Formatted text for listing descriptions: a small, safe subset of Markdown. The text is stored as plain text with these marks, so an old, unformatted
// description still reads exactly as written. It is NEVER turned into HTML: it is parsed into blocks and shown as text, so nothing typed or pasted
// here can run as code.
//
//   # Heading   ## Smaller heading   ### Smallest heading     (a line that starts with 1 to 3 "#" and a space)
//   **bold**   *italic*   [link text](https://example.com)     (links open only for http, https and mailto)
//   - bullet item                                              (a line that starts with "-", "*" or "•" and a space)
//   1. numbered item                                           (a line that starts with a number, a "." or ")" and a space)
//   A blank line starts a new paragraph; a single line break stays a line break.
//   \* a backslash in front of * _ [ ] ( ) # - ` shows that mark as it is.
//
// This file is the same in kredibble-app and kredibble-admin (src/lib/rich-text.ts). Change both together.

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold' | 'italic'; children: Inline[] }
  | { kind: 'link'; href: string; children: Inline[] };

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; children: Inline[] }
  | { kind: 'paragraph'; children: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] };

/** The address of a link, or null when it is not one that may be opened (only http, https and mailto are). */
export const safeHref = (value: string): string | null => {
  const url = value.trim();
  return /^(https?:\/\/[^\s]+|mailto:[^\s@]+@[^\s@]+)$/i.test(url) ? url : null;
};

// Escapes, **bold**, *italic*, [text](address). A mark has to touch its text ("** x **" is not bold), so a stray "*" or a sum like 2 * 3 * 4 stays as typed.
const INLINE_SOURCE = /\\([\\*\[\]()#\-_`])|\*\*([^\s*](?:[\s\S]*?\S)?)\*\*|\*([^\s*](?:[^*\n]*?[^\s*])?)\*|\[([^\]\n]+)\]\(([^)\s]+)\)/.source;

export const parseInline = (source: string): Inline[] => {
  const nodes: Inline[] = [];
  let last = 0;
  const pushText = (text: string) => {
    if (!text) return;
    const previous = nodes[nodes.length - 1];
    if (previous?.kind === 'text') previous.text += text;
    else nodes.push({ kind: 'text', text });
  };
  // A regex of its own for each call: the children are parsed inside this loop, and a shared global regex would lose its place.
  const inline = new RegExp(INLINE_SOURCE, 'g');
  for (let match = inline.exec(source); match; match = inline.exec(source)) {
    pushText(source.slice(last, match.index));
    last = match.index + match[0].length;
    if (match[1] !== undefined) pushText(match[1]);
    else if (match[2] !== undefined) nodes.push({ kind: 'bold', children: parseInline(match[2]) });
    else if (match[3] !== undefined) nodes.push({ kind: 'italic', children: parseInline(match[3]) });
    else {
      const href = safeHref(match[5]);
      if (/^https?:\/\/$/i.test(match[5])) pushText(match[4]); // a link never given an address: just its words
      else if (href) nodes.push({ kind: 'link', href, children: parseInline(match[4]) });
      else pushText(match[0]); // not an address that may be opened: shown as typed
    }
  }
  pushText(source.slice(last));
  return nodes;
};

const HEADING = /^\s{0,3}(#{1,3})\s+(.*\S)\s*$/;
const BULLET = /^\s*[-*•]\s+(.*\S)\s*$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*\S)\s*$/;

/**
 * Moves spaces left just inside a closing "**" to the outside: "**word **" is meant as bold, but a mark has to touch its text. Text is tidied
 * like this before it is shown and before it is saved (the website reads the saved marks). Pairs are read left to right, so two bold words are
 * never joined.
 */
export const tidyMarks = (source: string): string =>
  tidyLinks(
    source.replace(/\*\*([^\s*][^*\n]*)\*\*/g, (_pair, inner: string) => {
      const words = inner.trimEnd();
      return `**${words}**${inner.slice(words.length)}`;
    }),
  );

/** A whole web address, such as "https://example.org/apply" or "www.example.org". */
const WEB_ADDRESS = /^(?:https?:\/\/|www\.)[^\s[\]<>"]*\.[^\s[\]<>"]+$/i;

/** The address a link to a web address opens: "www." gets "https://", and brackets are encoded so they do not end the link early. */
const hrefFor = (address: string) => (/^www\./i.test(address) ? `https://${address}` : address).replace(/\(/g, '%28').replace(/\)/g, '%29');

/**
 * Makes links that work, before text is shown or saved: a web address on its own becomes a link (the website only links marked ones); an
 * address the Link button took as the words, with "https://" left empty after it, is repaired; and an address typed into a link without
 * "https://", with it twice, or with spaces round it is put right.
 */
const tidyLinks = (source: string): string => {
  let text = source;
  for (let before = ''; before !== text; ) {
    before = text;
    text = text.replace(/\[+\s*((?:https?:\/\/|www\.)[^\s[\]]+)\s*\]\((?:https?:\/\/)?\)(?:\s*\]\((?:https?:\/\/)?\))*/gi, '$1');
  }
  text = text.replace(/\]\(\s*(?:https?:\/\/(?=https?:\/\/))?([^()\s]+)\s*\)/gi, (whole, address: string) => {
    if (/^(?:https?:|mailto:)/i.test(address)) return `](${address})`;
    return /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i.test(address) ? `](https://${address})` : whole;
  });
  // Existing links are matched first, so the address inside one is left alone.
  return text.replace(/(\[[^[\]\n]*\]\([^)\n]*\))|(^|[\s(*"':>-])((?:https?:\/\/|www\.)[^\s[\]<>"]+)/gim, (whole, link: string, lead: string, found: string) => {
    if (link) return link;
    let address = found.replace(/[.,;:!?'*]+$/, '');
    // a closing bracket that belongs to the sentence, not to the address
    while (address.endsWith(')') && address.split(')').length > address.split('(').length) address = address.slice(0, -1).replace(/[.,;:!?'*]+$/, '');
    if (!WEB_ADDRESS.test(address)) return whole;
    return `${lead}[${address}](${hrefFor(address)})${found.slice(address.length)}`;
  });
};

/** True when some words were made a link but no web address was given: the form asks for it before saving. */
export const hasUnfinishedLink = (source: string): boolean => /\[[^[\]]*\]\((?:https?:\/\/)?\)/i.test(tidyMarks(source));

export const parseRichText = (source: string): Block[] => {
  const lines = tidyMarks((source ?? '').replace(/\r\n?/g, '\n')).split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', children: parseInline(paragraph.join('\n')) });
    paragraph = [];
  };
  for (const line of lines) {
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', level: heading[1].length as 1 | 2 | 3, children: parseInline(heading[2]) });
    } else if (bullet || numbered) {
      flush();
      const ordered = Boolean(numbered);
      const text = (bullet ?? numbered)![1];
      const previous = blocks[blocks.length - 1];
      if (previous?.kind === 'list' && previous.ordered === ordered) previous.items.push(parseInline(text));
      else blocks.push({ kind: 'list', ordered, items: [parseInline(text)] });
    } else {
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
};

const inlineText = (nodes: Inline[]): string => nodes.map((node) => (node.kind === 'text' ? node.text : inlineText(node.children))).join('');

/** The text without its marks, for a short preview, a search or a share: "**Apply** by [Friday](https://x.org)" becomes "Apply by Friday". */
export const stripRichText = (source: string): string =>
  parseRichText(source)
    .map((block) => {
      if (block.kind === 'list') return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '•'} ${inlineText(item)}`).join('\n');
      return inlineText(block.children);
    })
    .join('\n');

/** True when the text uses any mark (a heading, a list, bold, italic or a link). Plain text has none and is shown as it always was. */
export const hasRichMarks = (source: string): boolean =>
  parseRichText(source).some((block) => block.kind !== 'paragraph' || block.children.some((node) => node.kind !== 'text'));

/** One line of plain text for a card preview. */
export const previewText = (source: string): string => stripRichText(source).replace(/\s+/g, ' ').trim();

// ─── Formatting from a toolbar ────────────────────────────────────────────────

export type FormatAction = 'bold' | 'italic' | 'heading' | 'bullets' | 'numbers' | 'link';
export type Selection = { start: number; end: number };
export type FormatResult = { value: string; selection: Selection };

/** True when the text is one marked run from end to end, such as "**word**". */
const isMarked = (text: string, mark: string) =>
  text.length > mark.length * 2 && text.startsWith(mark) && text.endsWith(mark) && !text.slice(mark.length, -mark.length).includes(mark);

const wrapRun = (value: string, { start, end }: Selection, mark: string, placeholder: string): FormatResult => {
  const before = value.slice(0, start);
  const chosen = value.slice(start, end);
  const after = value.slice(end);
  // Already wrapped, so the same button takes the marks off again.
  if (chosen && before.endsWith(mark) && after.startsWith(mark)) {
    return { value: before.slice(0, -mark.length) + chosen + after.slice(mark.length), selection: { start: start - mark.length, end: end - mark.length } };
  }
  if (isMarked(chosen, mark)) {
    const inner = chosen.slice(mark.length, -mark.length);
    return { value: before + inner + after, selection: { start, end: start + inner.length } };
  }
  // Words already bold inside a longer selection become part of the one bold run.
  const text = (mark === '**' ? chosen.replace(/\*\*([^*\n]+)\*\*/g, '$1') : chosen) || placeholder;
  return { value: `${before}${mark}${text}${mark}${after}`, selection: { start: start + mark.length, end: start + mark.length + text.length } };
};

/** The heading or list mark at the start of a line. */
const LINE_MARK = /^\s*(?:#{1,3}|[-*•]|\d{1,3}[.)])\s+/;

/** The parts of a selection that can be marked: one for each line, without its list or heading mark and without the spaces at its ends. */
const markable = (value: string, { start, end }: Selection): Selection[] => {
  const parts: Selection[] = [];
  let lineStart = start;
  for (const line of value.slice(start, end).split('\n')) {
    let from = lineStart;
    let to = lineStart + line.length;
    lineStart = to + 1;
    if (from === 0 || value[from - 1] === '\n') from += LINE_MARK.exec(line)?.[0].length ?? 0;
    while (from < to && /\s/.test(value[from])) from += 1;
    while (to > from && /\s/.test(value[to - 1])) to -= 1;
    if (to > from) parts.push({ start: from, end: to });
  }
  return parts;
};

/**
 * Bold and italic. A mark must touch its words and stay on one line, so spaces at the ends of the selection are left outside it (a double-click
 * on Windows also selects the space after a word) and several selected lines are marked one by one.
 */
const wrap = (value: string, selection: Selection, mark: string, placeholder: string): FormatResult => {
  if (selection.start === selection.end) return wrapRun(value, selection, mark, placeholder);
  const parts = markable(value, selection);
  if (parts.length === 0) return { value, selection };
  if (parts.length === 1) return wrapRun(value, parts[0], mark, placeholder);
  const textOf = (part: Selection) => value.slice(part.start, part.end);
  const allMarked = parts.every((part) => isMarked(textOf(part), mark));
  let changed = value;
  let shift = 0;
  for (const part of parts) {
    const text = textOf(part);
    const next = allMarked ? text.slice(mark.length, -mark.length) : isMarked(text, mark) ? text : wrapRun(text, { start: 0, end: text.length }, mark, placeholder).value;
    changed = changed.slice(0, part.start + shift) + next + changed.slice(part.end + shift);
    shift += next.length - text.length;
  }
  return { value: changed, selection: { start: parts[0].start, end: parts[parts.length - 1].end + shift } };
};

/**
 * A heading or a list item is a line of its own. When only part of a plain line is highlighted, those words are first moved onto their own line,
 * so the format leaves the rest of the text alone. The punctuation right after them goes with them, and so does the whole of any bold, italic or
 * link they are part of. With only a cursor, a whole line, several lines or a line that is already a heading or a list item, nothing moves.
 */
const ownLine = (value: string, selection: Selection): { value: string; selection: Selection } => {
  const unchanged = { value, selection };
  let { start: from, end: to } = selection;
  while (from < to && /\s/.test(value[from])) from += 1;
  while (to > from && /\s/.test(value[to - 1])) to -= 1;
  if (from === to || value.slice(from, to).includes('\n')) return unchanged;
  const lineStart = value.lastIndexOf('\n', from) + 1;
  const nextBreak = value.indexOf('\n', to);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const line = value.slice(lineStart, lineEnd);
  if (LINE_MARK.test(line)) return unchanged;
  for (const run of line.matchAll(/\*\*[^*\n]+\*\*|\*[^\s*][^*\n]*\*|\[[^\]\n]+\]\([^)\n]*\)/g)) {
    const runStart = lineStart + (run.index ?? 0);
    const runEnd = runStart + run[0].length;
    if (runStart < to && runEnd > from) {
      from = Math.min(from, runStart);
      to = Math.max(to, runEnd);
    }
  }
  to += /^[.,:;!?]*/.exec(value.slice(to, lineEnd))![0].length;
  const before = value.slice(lineStart, from).trimEnd();
  const after = value.slice(to, lineEnd).trimStart();
  if (!before && !after) return unchanged;
  const head = value.slice(0, lineStart) + (before ? `${before}\n` : '');
  const words = value.slice(from, to);
  return {
    value: head + words + (after ? `\n${after}` : '') + value.slice(lineEnd),
    selection: { start: head.length, end: head.length + words.length },
  };
};

/** Applies the line-based formats (heading, bullets, numbers) to every line the selection touches. */
const lineFormat = (value: string, { start, end }: Selection, action: 'heading' | 'bullets' | 'numbers'): FormatResult => {
  const from = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const nextBreak = value.indexOf('\n', end);
  const to = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(from, to).split('\n');
  const marks: Record<typeof action, RegExp> = { heading: /^#{1,3}\s+/, bullets: /^\s*[-*•]\s+/, numbers: /^\s*\d{1,3}[.)]\s+/ };
  const content = lines.filter((line) => line.trim());
  const allMarked = content.length > 0 && content.every((line) => marks[action].test(line));
  const stripAny = (line: string) => line.replace(/^#{1,3}\s+/, '').replace(/^\s*[-*•]\s+/, '').replace(/^\s*\d{1,3}[.)]\s+/, '');
  let counter = 0;
  const changed = lines.map((line) => {
    if (!line.trim()) return line;
    if (allMarked) return line.replace(marks[action], '');
    const plain = stripAny(line);
    if (action === 'heading') return `## ${plain}`;
    if (action === 'bullets') return `- ${plain}`;
    counter += 1;
    return `${counter}. ${plain}`;
  });
  const text = changed.join('\n');
  const changedValue = value.slice(0, from) + text + value.slice(to);
  // With just a cursor in the line, the cursor stays at the end of it so typing carries on; with a selection, the lines stay selected so the button can undo them.
  const caret = from + text.length;
  return { value: changedValue, selection: start === end ? { start: caret, end: caret } : { start: from, end: caret } };
};

/**
 * The Link button. A highlighted web address becomes a link to itself; highlighted words become a link with "https://" selected, ready for the
 * address to be pasted over it; pressed on a link, it takes the link off.
 */
const toggleLink = (value: string, selection: Selection): FormatResult => {
  let { start, end } = selection;
  while (start < end && /\s/.test(value[start])) start += 1;
  while (end > start && /\s/.test(value[end - 1])) end -= 1;
  for (const link of value.matchAll(/\[([^[\]]*)\]\(([^)\s]*)\)/g)) {
    const from = link.index ?? 0;
    const to = from + link[0].length;
    if (start === end ? start > from && start < to : start < to && end > from) {
      return { value: value.slice(0, from) + link[1] + value.slice(to), selection: { start: from, end: from + link[1].length } };
    }
  }
  const chosen = value.slice(start, end).replace(/\s+/g, ' ') || 'link text';
  const isAddress = WEB_ADDRESS.test(chosen);
  const address = isAddress ? hrefFor(chosen) : 'https://';
  const inserted = value.slice(0, start) + `[${chosen}](${address})` + value.slice(end);
  const at = isAddress ? start + 1 : start + chosen.length + 3;
  return { value: inserted, selection: { start: at, end: at + (isAddress ? chosen.length : address.length) } };
};

/** What a toolbar button does to the text: wraps or unwraps the selection, or marks the lines it touches (highlighted words get their own line). */
export const applyFormat = (value: string, selection: Selection, action: FormatAction): FormatResult => {
  const safe: Selection = { start: Math.max(0, Math.min(selection.start, selection.end)), end: Math.min(value.length, Math.max(selection.start, selection.end)) };
  if (action === 'bold') return wrap(value, safe, '**', 'bold text');
  if (action === 'italic') return wrap(value, safe, '*', 'italic text');
  if (action === 'link') return toggleLink(value, safe);
  const alone = ownLine(value, safe);
  return lineFormat(alone.value, alone.selection, action);
};

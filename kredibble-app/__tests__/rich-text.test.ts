import { applyFormat, hasRichMarks, parseInline, parseRichText, previewText, safeHref, stripRichText, tidyMarks, hasUnfinishedLink } from '../src/lib/rich-text';

// Formatted listing descriptions: a safe subset of Markdown. ALL DATA IS FAKE.

describe('links', () => {
  it('only opens http, https and mailto', () => {
    expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeHref('http://example.com')).toBe('http://example.com');
    expect(safeHref('mailto:jobs@example.com')).toBe('mailto:jobs@example.com');
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html;base64,AAAA', 'file:///etc/passwd', 'intent://x#Intent;end', '//example.com', 'example.com', 'https://', '']) {
      expect(safeHref(bad)).toBeNull();
    }
  });

  it('shows a link that may not be opened as the text it was typed as', () => {
    expect(parseInline('[click](javascript:alert(1))')).toEqual([{ kind: 'text', text: '[click](javascript:alert(1))' }]);
    expect(parseInline('[apply](https://example.com/apply)')).toEqual([{ kind: 'link', href: 'https://example.com/apply', children: [{ kind: 'text', text: 'apply' }] }]);
  });
});

describe('inline marks', () => {
  it('reads bold, italic and nesting', () => {
    expect(parseInline('a **b** c *d* e')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'bold', children: [{ kind: 'text', text: 'b' }] },
      { kind: 'text', text: ' c ' },
      { kind: 'italic', children: [{ kind: 'text', text: 'd' }] },
      { kind: 'text', text: ' e' },
    ]);
    expect(parseInline('**bold and *italic* inside**')).toEqual([
      { kind: 'bold', children: [{ kind: 'text', text: 'bold and ' }, { kind: 'italic', children: [{ kind: 'text', text: 'italic' }] }, { kind: 'text', text: ' inside' }] },
    ]);
  });

  it('leaves stray marks and sums as typed', () => {
    expect(stripRichText('2 * 3 * 4 = 24')).toBe('2 * 3 * 4 = 24');
    expect(stripRichText('** not bold **')).toBe('** not bold **');
    expect(stripRichText('a * b')).toBe('a * b');
  });

  it('shows an escaped mark as itself', () => {
    expect(stripRichText('\\*not italic\\* and \\[no link\\]')).toBe('*not italic* and [no link]');
  });

  it('never produces HTML: tags stay as plain text', () => {
    const [block] = parseRichText('<script>alert(1)</script> <b>x</b>');
    expect(block).toEqual({ kind: 'paragraph', children: [{ kind: 'text', text: '<script>alert(1)</script> <b>x</b>' }] });
  });
});

describe('blocks', () => {
  it('reads headings, paragraphs, bullets and numbered lists', () => {
    const blocks = parseRichText('## Requirements\nA degree in **any** subject.\n\n- Teamwork\n- Writing\n\n1. Apply\n2. Wait\n\nGood luck!');
    expect(blocks.map((block) => block.kind)).toEqual(['heading', 'paragraph', 'list', 'list', 'paragraph']);
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 2 });
    expect(blocks[2]).toMatchObject({ kind: 'list', ordered: false });
    expect((blocks[2] as { items: unknown[] }).items).toHaveLength(2);
    expect(blocks[3]).toMatchObject({ kind: 'list', ordered: true });
  });

  it('keeps a single line break, so a plain description reads as it was written', () => {
    expect(stripRichText('Line one\nLine two\n\nNew paragraph')).toBe('Line one\nLine two\nNew paragraph');
  });

  it('handles empty and Windows line endings', () => {
    expect(parseRichText('')).toEqual([]);
    expect(stripRichText('a\r\nb\r\n\r\nc')).toBe('a\nb\nc');
  });

  it('limits headings to three levels', () => {
    expect(parseRichText('#### too deep')[0].kind).toBe('paragraph');
  });
});

describe('previews', () => {
  it('drops the marks and joins the lines', () => {
    expect(previewText('## Hello\n**Apply** by [Friday](https://example.com)\n- one\n- two')).toBe('Hello Apply by Friday • one • two');
  });
});

describe('toolbar', () => {
  it('wraps the selection in bold, and takes it off again', () => {
    const bold = applyFormat('Join our team', { start: 5, end: 8 }, 'bold');
    expect(bold).toEqual({ value: 'Join **our** team', selection: { start: 7, end: 10 } });
    expect(applyFormat(bold.value, bold.selection, 'bold')).toEqual({ value: 'Join our team', selection: { start: 5, end: 8 } });
  });

  it('leaves the spaces at the ends of a selection outside the marks (a double-click selects the space after a word)', () => {
    expect(applyFormat('Join our team', { start: 5, end: 9 }, 'bold').value).toBe('Join **our** team');
    expect(applyFormat('Join our team', { start: 4, end: 9 }, 'italic').value).toBe('Join *our* team');
    expect(applyFormat('Join our team', { start: 4, end: 5 }, 'bold').value).toBe('Join our team');
  });

  it('marks each selected line on its own, after its list mark, and takes the marks off again', () => {
    const text = 'First line\n\n- Second line';
    const on = applyFormat(text, { start: 0, end: text.length }, 'bold');
    expect(on.value).toBe('**First line**\n\n- **Second line**');
    expect(applyFormat(on.value, on.selection, 'bold').value).toBe(text);
  });

  it('joins words that are already bold into one bold run', () => {
    expect(applyFormat('Join **our** team', { start: 0, end: 17 }, 'bold').value).toBe('**Join our team**');
  });

  it('reads a space left inside the closing marks as bold, without joining two bold words', () => {
    expect(stripRichText('Apply **before **Friday')).toBe('Apply before Friday');
    expect(tidyMarks('Apply **before **Friday')).toBe('Apply **before** Friday');
    expect(tidyMarks('**a**b **c**')).toBe('**a**b **c**');
    expect(tidyMarks('** not bold **')).toBe('** not bold **');
  });

  it('inserts a placeholder when nothing is selected, with the placeholder selected', () => {
    expect(applyFormat('', { start: 0, end: 0 }, 'italic')).toEqual({ value: '*italic text*', selection: { start: 1, end: 12 } });
  });

  it('makes a link and selects the address to be typed', () => {
    const result = applyFormat('Apply here', { start: 6, end: 10 }, 'link');
    expect(result.value).toBe('Apply [here](https://)');
    expect(result.value.slice(result.selection.start, result.selection.end)).toBe('https://');
  });

  it('marks every selected line as bullets, then takes them off', () => {
    const text = 'one\ntwo\nthree';
    const on = applyFormat(text, { start: 0, end: text.length }, 'bullets');
    expect(on.value).toBe('- one\n- two\n- three');
    expect(applyFormat(on.value, on.selection, 'bullets').value).toBe(text);
  });

  it('numbers the selected lines and switches between bullets and numbers', () => {
    const numbered = applyFormat('one\ntwo', { start: 0, end: 7 }, 'numbers');
    expect(numbered.value).toBe('1. one\n2. two');
    expect(applyFormat(numbered.value, numbered.selection, 'bullets').value).toBe('- one\n- two');
  });

  it('turns the line the cursor is on into a heading and back', () => {
    const heading = applyFormat('Intro\nBody', { start: 8, end: 8 }, 'heading');
    expect(heading.value).toBe('Intro\n## Body');
    expect(applyFormat(heading.value, heading.selection, 'heading').value).toBe('Intro\nBody');
  });

  it('moves highlighted words onto their own line for a heading or a list, leaving the rest of the text alone', () => {
    const text = 'We need volunteers. Requirements Good skills.';
    const chosen = { start: 20, end: 33 }; // "Requirements " as a double-click selects it
    const heading = applyFormat(text, chosen, 'heading');
    expect(heading.value).toBe('We need volunteers.\n## Requirements\nGood skills.');
    // pressing it again takes the heading off those words only
    expect(applyFormat(heading.value, heading.selection, 'heading').value).toBe('We need volunteers.\nRequirements\nGood skills.');
    expect(applyFormat(text, chosen, 'bullets').value).toBe('We need volunteers.\n- Requirements\nGood skills.');
    expect(applyFormat(text, chosen, 'numbers').value).toBe('We need volunteers.\n1. Requirements\nGood skills.');
    expect(applyFormat('Intro\nApply today. Then wait\nEnd', { start: 6, end: 17 }, 'heading').value).toBe('Intro\n## Apply today.\nThen wait\nEnd');
  });

  it('moves a bold word or a link whole, so no mark is cut in two', () => {
    expect(applyFormat('Our **main goals** today', { start: 11, end: 16 }, 'heading').value).toBe('Our\n## **main goals**\ntoday');
    expect(applyFormat('Read [the guide](https://x.org) now', { start: 6, end: 15 }, 'bullets').value).toBe('Read\n- [the guide](https://x.org)\nnow');
  });

  it('formats the whole line for a line that is already a heading or a list item', () => {
    expect(applyFormat('## Who can apply', { start: 7, end: 10 }, 'heading').value).toBe('Who can apply');
    expect(applyFormat('- Good writing', { start: 7, end: 14 }, 'numbers').value).toBe('1. Good writing');
  });

  it('keeps the rest of the text and blank lines when formatting a selection', () => {
    expect(applyFormat('a\n\nb', { start: 0, end: 4 }, 'bullets').value).toBe('- a\n\n- b');
  });
});

describe('links', () => {
  const apply = 'https://creion.app/events/m-impact-hub-rhlt9';
  const chat = 'https://chat.whatsapp.com/Je83Bsv5?s=cl&p=i&iam=2';

  it('makes a pasted web address a link, leaving the punctuation round it outside', () => {
    expect(tidyMarks(`Register: ${apply}.`)).toBe(`Register: [${apply}](${apply}).`);
    expect(tidyMarks('(see www.example.org)')).toBe('(see [www.example.org](https://www.example.org))');
    expect(tidyMarks(tidyMarks(chat))).toBe(`[${chat}](${chat})`);
    expect(parseInline(tidyMarks(apply))).toEqual([{ kind: 'link', href: apply, children: [{ kind: 'text', text: apply }] }]);
  });

  it('repairs an address the Link button took as the words, with the address left empty', () => {
    expect(tidyMarks(`[[${apply}\n](https://)`)).toBe(`[${apply}](${apply})`);
    expect(tidyMarks(`[[${chat}](https://)](https://)\nPlease note`)).toBe(`[${chat}](${chat})\nPlease note`);
  });

  it('puts right an address typed into a link, and leaves other links alone', () => {
    expect(tidyMarks('[Apply](example.org/a)')).toBe('[Apply](https://example.org/a)');
    expect(tidyMarks(`[Apply](https://${apply})`)).toBe(`[Apply](${apply})`);
    expect(tidyMarks('[Mail us](mailto:a@example.org) a@www.example.org')).toBe('[Mail us](mailto:a@example.org) a@www.example.org');
    expect(parseInline('[click](javascript:alert(1))')).toEqual([{ kind: 'text', text: '[click](javascript:alert(1))' }]);
  });

  it('notices words made a link with no address, and shows just the words', () => {
    expect(hasUnfinishedLink('[Apply here](https://)')).toBe(true);
    expect(hasUnfinishedLink(`[${apply}](https://)`)).toBe(false);
    expect(stripRichText('[Apply here](https://)')).toBe('Apply here');
  });

  it('links a highlighted address to itself, and takes a link off when pressed again', () => {
    const linked = applyFormat(`${apply}\nnext`, { start: 0, end: apply.length + 1 }, 'link');
    expect(linked.value).toBe(`[${apply}](${apply})\nnext`);
    expect(applyFormat(linked.value, linked.selection, 'link').value).toBe(`${apply}\nnext`);
  });
});

describe('plain text', () => {
  it('has no marks, so an old description is shown as it always was', () => {
    expect(hasRichMarks('Citizens of Ghana\nUnder 30 years old')).toBe(false);
    expect(hasRichMarks('2 * 3 * 4 = 24')).toBe(false);
    expect(hasRichMarks('**bold**')).toBe(true);
    expect(hasRichMarks('- one\n- two')).toBe(true);
    expect(hasRichMarks('## Heading')).toBe(true);
    expect(hasRichMarks('see [this](https://example.com)')).toBe(true);
    expect(hasRichMarks('')).toBe(false);
  });
});

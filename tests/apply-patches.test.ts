import { describe, expect, it } from 'vitest';
import { indexTextNodes } from '../src/apply-patches.js';
import { applyPatches, createPatch, type PatchResult, type TextPatch } from '../src/index.js';
import { render, textNodeOf } from './dom.js';

const HERO = '<div class="hero">Get started in minutes. <a>Learn more</a></div>';
const HERO_CONTEXT = 'Get started in minutes. Learn more';
const PARAGRAPH = 'Pass the value instead of the key.';
const SHARED = 'Hello world and friends today';

function contentOf(selector: string): string | null | undefined {
  return document.body.querySelector(selector)?.textContent;
}

/**
 * Each patch's status, with the reason after an unresolved one.
 */
function outcomes(results: readonly PatchResult[]): string[] {
  return results.map((result) =>
    result.status === 'unresolved' ? `unresolved: ${result.reason}` : result.status,
  );
}

function apply(...patches: TextPatch[]): string[] {
  return outcomes(applyPatches(document.body, patches));
}

function heroPatch(to: string, context = HERO_CONTEXT): TextPatch {
  return { from: 'Learn more', to, selector: 'div.hero > a', context };
}

function deletion(from: string, context: string): TextPatch {
  return { from, to: '', selector: 'div.wrap > p:nth-of-type(1)', context };
}

function shared(from: string, to: string, context = SHARED): TextPatch {
  return { from, to, context };
}

describe('applyPatches results', () => {
  it('applies a patch that went through JSON, with its line breaks and the edge whitespace', () => {
    render('<p>\n  Learn more\n</p>');

    const patch: TextPatch = JSON.parse(
      JSON.stringify(createPatch(textNodeOf('p'), 'Read\nthe docs')),
    );

    expect(applyPatches(document.body, [patch])).toEqual([
      { status: 'applied', patch, node: textNodeOf('p'), originalValue: '\n  Learn more\n' },
    ]);

    expect(contentOf('p')).toBe('\n  Read\nthe docs\n');
  });

  it('returns already-applied on a second run, and applies again after an undo', () => {
    render(HERO);

    const patch = createPatch(textNodeOf('a'), 'Read\nthe docs');
    const [first] = applyPatches(document.body, [patch]);

    expect(applyPatches(document.body, [patch])).toEqual([{ status: 'already-applied', patch }]);

    if (first?.status !== 'applied') {
      throw new Error('The first run did not apply the patch.');
    }

    first.node.nodeValue = first.originalValue;

    expect(apply(patch)).toEqual(['applied']);
  });

  it('returns not-found on a second run when nothing tells the new text apart', () => {
    render('<p>Learn more</p>');

    const patch = createPatch(textNodeOf('p'), 'Read the docs');

    expect(apply(patch)).toEqual(['applied']);
    expect(apply(patch)).toEqual(['unresolved: not-found']);
  });

  it.each([
    ['not-found', '<p>Something else</p>', 1],
    ['ambiguous', '<p>Learn more</p><p>Learn more</p>', 1],
    ['conflict', '<p>Learn more</p>', 2],
  ])('leaves the page alone and says %s', (reason, html, count) => {
    render(html);

    const patch = { from: 'Learn more', to: 'Read the docs' };
    const results = applyPatches(document.body, Array(count).fill(patch));

    expect(results).toEqual(Array(count).fill({ status: 'unresolved', patch, reason }));
    expect(document.body.innerHTML).toBe(html);
  });

  it('leaves a skipped patch off the page', () => {
    render('<p>Learn more</p>');

    const patch = { from: 'Learn more', to: 'Read the docs' };

    expect(applyPatches(document.body, [patch], { skip: () => true })).toEqual([
      { status: 'skipped', patch },
    ]);

    expect(contentOf('p')).toBe('Learn more');
  });

  it("returns the caller's own patches, in order", () => {
    render('<p>One</p><p>Two</p>');

    const patches = [
      { id: 'b', from: 'Two', to: '2' },
      { id: 'missing', from: 'Three', to: '3' },
      { id: 'a', from: 'One', to: '1' },
    ];

    const results = applyPatches(document.body, patches);

    expect(outcomes(results)).toEqual(['applied', 'unresolved: not-found', 'applied']);
    expect(results.every((result, position) => result.patch === patches[position])).toBe(true);
  });

  it('writes markup as text', () => {
    render('<p>Learn more</p>');

    expect(apply({ from: 'Learn more', to: '<img src="x">' })).toEqual(['applied']);
    expect(document.querySelector('img')).toBeNull();
    expect(contentOf('p')).toBe('<img src="x">');
  });

  it('decides every patch before writing, so one never blocks another', () => {
    render('<p id="a">Foo</p><p id="b">Bar</p>');

    expect(apply({ from: 'Foo', to: 'Bar' }, { from: 'Bar', to: 'Baz' })).toEqual([
      'applied',
      'applied',
    ]);

    expect(contentOf('#a')).toBe('Bar');
    expect(contentOf('#b')).toBe('Baz');
  });

  it('looks only under the root', () => {
    render('<main><p>Learn more</p></main><footer>Learn more</footer>');

    const main = document.querySelector('main') as HTMLElement;

    expect(outcomes(applyPatches(main, [{ from: 'Learn more', to: 'Read' }]))).toEqual(['applied']);
    expect(contentOf('footer')).toBe('Learn more');
  });

  it('takes the document as the root', () => {
    render('<p>Learn more</p>');

    expect(outcomes(applyPatches(document, [{ from: 'Learn more', to: 'Read' }]))).toEqual([
      'applied',
    ]);
  });
});

describe('applyPatches text it can reach', () => {
  it('indexes normalized text and ignores form controls', () => {
    render('<p>Save   changes</p><textarea>Save changes</textarea>');

    expect(indexTextNodes(document.body).get('Save changes')).toHaveLength(1);
  });

  it('applies to the text of an SVG', () => {
    render('<svg><text>Revenue</text></svg>');

    expect(apply({ from: 'Revenue', to: 'Sales' })).toEqual(['applied']);
    expect(contentOf('text')).toBe('Sales');
  });

  it('leaves out text inside an editable ancestor', () => {
    render('<div contenteditable="true"><p><b>Learn more</b></p></div>');

    expect(apply({ from: 'Learn more', to: 'Read' })).toEqual(['unresolved: not-found']);
  });

  it('leaves out text inside a shadow root', () => {
    render('<div id="host"></div>');

    const root = document.querySelector('#host')?.attachShadow({ mode: 'open' });

    root?.append('Learn more');

    expect(apply({ from: 'Learn more', to: 'Read' })).toEqual(['unresolved: not-found']);
    expect(root?.textContent).toBe('Learn more');
  });
});

describe('applyPatches by selector', () => {
  it('picks one of several matches', () => {
    render('<nav class="tabs"><a class="tab">Tab</a><a class="tab">Tab</a></nav>');

    expect(
      apply({ from: 'Tab', to: 'Images', selector: 'nav.tabs > a.tab:nth-of-type(2)' }),
    ).toEqual(['applied']);
    expect(document.body.textContent).toBe('TabImages');
  });

  it('picks the match in the selector over a hidden copy', () => {
    render('<div class="hidden"><h3>Good fit?</h3></div><footer><h3>Good fit?</h3></footer>');

    expect(apply({ from: 'Good fit?', to: "Let's talk!", selector: 'footer h3' })).toEqual([
      'applied',
    ]);

    expect(contentOf('footer h3')).toBe("Let's talk!");
    expect(contentOf('.hidden h3')).toBe('Good fit?');
  });

  it('accepts a selector that names an ancestor of the text', () => {
    render('<div id="one"><p>Save</p></div><div id="two"><p>Save</p></div>');

    expect(apply({ from: 'Save', to: 'Store', selector: '#two' })).toEqual(['applied']);
    expect(contentOf('#two')).toBe('Store');
    expect(contentOf('#one')).toBe('Save');
  });

  it('applies two patches that share their text when their selectors tell them apart', () => {
    render('<p id="a">Learn more</p><p id="b">Learn more</p>');

    expect(
      apply(
        { from: 'Learn more', to: 'One', selector: '#a' },
        { from: 'Learn more', to: 'Two', selector: '#b' },
      ),
    ).toEqual(['applied', 'applied']);
    expect(document.body.textContent).toBe('OneTwo');
  });

  it('finds nothing with a selector the browser cannot parse', () => {
    render('<p>Learn more</p><p>Learn more</p>');

    expect(apply({ from: 'Learn more', to: 'Read', selector: '#[' })).toEqual([
      'unresolved: not-found',
    ]);

    expect(document.body.textContent).toBe('Learn moreLearn more');
  });

  it('does not apply to a sole match outside the selector', () => {
    render('<p class="other">Learn more</p>');

    expect(apply({ from: 'Learn more', to: 'Read', selector: 'div.hero > a' })).toEqual([
      'unresolved: not-found',
    ]);

    expect(contentOf('p')).toBe('Learn more');
  });

  it.each([
    ['holds the new text', '<p class="cta">Read the docs</p>', 'already-applied'],
    ['holds other text', '<p class="cta">Something else</p>', 'unresolved: not-found'],
    ['is gone', '<p>Read the docs</p>', 'unresolved: not-found'],
  ])('decides an edit when its element %s', (_, html, expected) => {
    render(html);

    expect(apply({ from: 'Learn more', to: 'Read the docs', selector: 'p.cta' })).toEqual([
      expected,
    ]);
  });

  it('checks every element the selector names', () => {
    render('<table><tr><td>Starter</td><td>Free</td></tr></table>');

    expect(apply({ from: 'N/A', to: 'Free', selector: 'td' })).toEqual(['already-applied']);
  });

  it.each([
    ['is still there', '<p class="a">Something else</p>', 'already-applied'],
    ['is gone', '<div>Something else</div>', 'unresolved: not-found'],
    ['still holds the text', '<p class="a">Gone</p><p class="b">Gone</p>', 'unresolved: ambiguous'],
  ])('decides a deletion when its element %s', (_, html, expected) => {
    render(html);

    expect(apply({ from: 'Gone', to: '', selector: 'p' })).toEqual([expected]);
  });
});

describe('applyPatches without a fingerprint', () => {
  it.each([
    ['an edit', 'Read the docs', '<p>Read the docs</p>'],
    ['a deletion', '', '<p>Something else</p>'],
  ])('never takes %s as already applied', (_, to, html) => {
    render(html);

    expect(apply({ from: 'Learn more', to })).toEqual(['unresolved: not-found']);
  });

  it('stays ambiguous when the new text shows beside the original', () => {
    render('<p>Learn more</p><p>Learn more</p><p>Read the docs</p>');

    expect(apply({ from: 'Learn more', to: 'Read the docs' })).toEqual(['unresolved: ambiguous']);
  });

  it('takes a sole match when the paragraph is too short to tell', () => {
    render('<p>Learn more</p>');

    expect(apply({ from: 'Learn more', to: 'Read', context: 'Learn more now' })).toEqual([
      'applied',
    ]);

    expect(contentOf('p')).toBe('Read');
  });
});

describe('applyPatches by paragraph', () => {
  it('does not apply to text that shows once outside the paragraph and the selector', () => {
    render(
      '<div class="wrap"><p>Escape <code>&amp;</code> in URLs.</p><p>Use to join two filters.</p></div>',
    );

    expect(
      apply({
        ...deletion('&', 'Use & to join two filters.'),
        selector: 'div.wrap code:nth-of-type(3)',
      }),
    ).toEqual(['already-applied']);
    expect(contentOf('code')).toBe('&');
  });

  it('applies to text that moved with its paragraph', () => {
    render('<main><div class="promo">Get started in minutes. <a>Learn more</a></div></main>');

    expect(apply(heroPatch('Read the docs'))).toEqual(['applied']);
    expect(contentOf('a')).toBe('Read the docs');
  });

  it('picks one of several matches without a selector', () => {
    render(`${HERO}<footer>Read our blog. <a>Learn more</a></footer>`);

    expect(apply({ from: 'Learn more', to: 'Read the docs', context: HERO_CONTEXT })).toEqual([
      'applied',
    ]);

    expect(contentOf('div a')).toBe('Read the docs');
    expect(contentOf('footer a')).toBe('Learn more');
  });

  it.each([
    ['shows the new text in place', 'Read the docs', 'Read the docs', 'already-applied'],
    ['shows a longer new text', 'Learn more today', 'Learn more today', 'already-applied'],
    ['shows another text', 'Read docs', 'Read the docs', 'unresolved: not-found'],
  ])('decides an edit when its paragraph %s', (_, shown, to, expected) => {
    render(`<div class="hero">Get started in minutes. <a>${shown}</a></div>`);

    expect(apply(heroPatch(to))).toEqual([expected]);
  });

  it('does not take the new text found elsewhere as already applied', () => {
    render(
      '<div class="hero">Get started in minutes. <a>See pricing</a></div><footer>Read the docs</footer>',
    );

    expect(apply(heroPatch('Read the docs'))).toEqual(['unresolved: not-found']);
  });

  it('recognizes a shortened paragraph', () => {
    render('<div class="hero">Get started in minutes. <a>Read the docs</a></div>');

    expect(apply(heroPatch('Read the docs', '…in minutes. Learn more'))).toEqual([
      'already-applied',
    ]);
  });

  it('falls back to the selector when the edited paragraph is too short to tell', () => {
    render('<div class="hero"><a>Read</a> now</div>');

    expect(apply(heroPatch('Read', 'Learn more now'))).toEqual(['already-applied']);
  });

  it('recognizes an edit that only removes spaces', () => {
    render('<div>Create an account. <a>Signup</a></div>');

    expect(apply({ from: 'Sign up', to: 'Signup', context: 'Create an account. Sign up' })).toEqual(
      ['already-applied'],
    );
  });

  it('needs the original gone when the new text holds it mid-sentence', () => {
    render('<p>Learn about plans here.</p><p>Learn more about plans here.</p>');

    expect(apply({ from: 'about', to: 'more about', context: 'Learn about plans here.' })).toEqual([
      'unresolved: not-found',
    ]);
  });

  it.each([
    ['script', '<script type="application/json">'],
    ['style', '<style>'],
    ['template', '<template>'],
    ['noscript', '<noscript>'],
  ])('ignores %s text when it looks for the paragraph', (tag, opening) => {
    render(
      `<div class="hero">Get started in minutes. <a>Read the docs</a></div>${opening}${HERO_CONTEXT}</${tag}>`,
    );

    expect(apply(heroPatch('Read the docs'))).toEqual(['already-applied']);
  });
});

describe('applyPatches deletions by paragraph', () => {
  it.each([
    ['reads without the text', '<p>Pass the value the key.</p>', 'already-applied'],
    ['reads another way', '<p>Pass the ID the key.</p>', 'unresolved: not-found'],
    ['is gone', '<p>Something else</p>', 'unresolved: not-found'],
    [
      'still shows',
      `<p>${PARAGRAPH}</p><p>${PARAGRAPH}</p><p>Pass the value the key.</p>`,
      'unresolved: not-found',
    ],
  ])('decides a deletion when its paragraph %s', (_, html, expected) => {
    render(`<div class="wrap">${html}</div>`);

    expect(apply(deletion('instead of', PARAGRAPH))).toEqual([expected]);
  });

  it('recognizes a deletion whose text still shows elsewhere', () => {
    render('<p>Use for optional values.</p><p><code>?</code></p><p><code>?</code></p>');

    expect(apply(deletion('?', 'Use ? for optional values.'))).toEqual(['already-applied']);
  });

  it('recognizes a deletion from a shortened paragraph', () => {
    render('<p>Always pass the value the key when you call it.</p>');

    expect(apply(deletion('instead of', '…the value instead of the key…'))).toEqual([
      'already-applied',
    ]);
  });

  it('recognizes a deletion of one of several occurrences in the paragraph', () => {
    render('<p>Pass the value instead of key.</p>');

    expect(apply(deletion('the', PARAGRAPH))).toEqual(['already-applied']);
  });

  it('does not recognize a deletion from a remainder too short to tell', () => {
    render('<p>Click here for the pricing page.</p>');

    expect(apply({ from: 'to learn more.', to: '', context: 'Click here to learn more.' })).toEqual(
      ['unresolved: not-found'],
    );
  });

  it.each([
    ['before', false],
    ['after', true],
  ])('decides a deletion on the untouched page, with a patch %s it', (_, isReversed) => {
    render('<p>Pass the value <em>instead of</em> the key, always.</p>');

    const edit = { from: 'the key, always.', to: 'the key,' };
    const removal = deletion('always.', 'Pass the value instead of the key, always.');
    const results = applyPatches(document.body, isReversed ? [removal, edit] : [edit, removal]);

    expect(contentOf('p')).toBe('Pass the value instead of the key,');
    expect(results.find((result) => result.patch === removal)).toMatchObject({
      status: 'unresolved',
      reason: 'not-found',
    });
  });
});

describe('applyPatches with several patches in one paragraph', () => {
  it('applies both on the original page', () => {
    render('<p>Hello <b>world</b> and <i>friends</i> today</p>');

    expect(apply(shared('world', 'earth'), shared('friends', 'pals'))).toEqual([
      'applied',
      'applied',
    ]);

    expect(contentOf('p')).toBe('Hello earth and pals today');
  });

  it('recognizes both once the page has both', () => {
    render('<p>Hello earth and pals today</p>');

    expect(apply(shared('world', 'earth'), shared('friends', 'pals'))).toEqual([
      'already-applied',
      'already-applied',
    ]);
  });

  it('applies one beside the one the page already has', () => {
    render('<p>Hello earth and <i>friends</i> today</p>');

    expect(apply(shared('world', 'earth'), shared('friends', 'pals'))).toEqual([
      'already-applied',
      'applied',
    ]);

    expect(contentOf('i')).toBe('pals');
  });

  it('reads a paragraph saved with the other edit already in it', () => {
    render('<p>Hello earth and pals today</p>');

    expect(
      apply(shared('world', 'earth'), shared('friends', 'pals', 'Hello earth and friends today')),
    ).toEqual(['already-applied', 'already-applied']);
  });

  it('matches a neighbouring deletion whichever way the page has it', () => {
    render('<p>Hello earth and friends today</p>');

    expect(apply(shared('world', 'earth'), shared('and friends', ''))).toEqual([
      'already-applied',
      'unresolved: not-found',
    ]);
  });

  it('counts a skipped patch the page has as part of the paragraph', () => {
    render('<p>Hello earth and <i>friends</i> today</p>');

    const skipped = shared('world', 'earth');
    const open = shared('friends', 'pals');

    expect(apply(open)).toEqual(['unresolved: not-found']);
    expect(
      outcomes(
        applyPatches(document.body, [skipped, open], { skip: (patch) => patch === skipped }),
      ),
    ).toEqual(['skipped', 'applied']);
    expect(contentOf('i')).toBe('pals');
  });

  it('matches a neighbour whose new text holds its original', () => {
    render('<p><b>Read</b> and Learn with friends today</p>');

    expect(
      apply(
        shared('Learn', 'Learn more', 'Read and Learn with friends today'),
        shared('Read', 'Browse', 'Read and Learn more with friends today'),
      ),
    ).toEqual(['unresolved: not-found', 'applied']);
    expect(contentOf('b')).toBe('Browse');
  });

  it('never takes a short neighbour text from inside another word', () => {
    render('<p>Get started in minutes and pals today</p>');

    const context = 'Get started in minutes and a friend today';

    expect(apply(shared('a', '', context), shared('a friend', 'pals', context))[1]).toBe(
      'already-applied',
    );
  });

  it('escapes pattern characters in a neighbour text', () => {
    render('<p>Pay $10 (monthly) | cancel any time</p>');

    const context = 'Pay $5 (monthly) | cancel anytime';

    expect(
      apply(
        shared('$5 (monthly)', '$10 (monthly)', context),
        shared('anytime', 'any time', context),
      ),
    ).toEqual(['already-applied', 'already-applied']);
  });

  it('recognizes a deletion by its selector beside an edit by its paragraph', () => {
    render(
      '<table class="plans"><tr><td>Starter</td><td></td></tr></table><p>Hello earth and friends today</p>',
    );

    expect(
      apply(
        { from: 'N/A', to: '', selector: 'table.plans td:nth-of-type(2)' },
        shared('world', 'earth'),
      ),
    ).toEqual(['already-applied', 'already-applied']);
  });
});

describe('applyPatches with a patch that keeps its text', () => {
  it('finds the node on every run and leaves its text as it was', () => {
    render('<p> Use 0 to always wait. </p>');

    const patch = createPatch(textNodeOf('p'), 'Use 0 to always wait.');

    expect(applyPatches(document.body, [patch])[0]).toMatchObject({ node: textNodeOf('p') });
    expect(apply(patch)).toEqual(['applied']);
    expect(contentOf('p')).toBe(' Use 0 to always wait. ');
  });

  it('finds its node by the paragraph, beside another match', () => {
    render(`${HERO}<a>Learn more</a>`);

    expect(apply({ from: 'Learn more', to: 'Learn more', context: HERO_CONTEXT })).toEqual([
      'applied',
    ]);
  });

  it.each([
    ['its text is gone', '<p>Something else</p>', undefined],
    ['only its element holds the text', '<table><tr><td>N/A for now</td></tr></table>', 'td'],
  ])('is never already applied when %s', (_, html, selector) => {
    render(html);

    expect(apply({ from: 'N/A', to: 'N/A', selector })).toEqual(['unresolved: not-found']);
  });
});

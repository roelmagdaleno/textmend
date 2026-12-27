import { describe, expect, it } from 'vitest';
import { isStableName, stableSelector } from '../src/selector.js';
import { render } from './dom.js';

function selectorOf(selector: string, index = 0): string | undefined {
  return stableSelector(document.querySelectorAll(selector)[index] ?? null);
}

/**
 * A settings screen: the nearest id is far up, the tabs share their classes.
 */
const TABS = `
  <div id="settings-page">
    <div class="wrap">
      <h1>Settings</h1>
      <nav class="nav-tab-wrapper clearfix">
        <a href="?tab=general" class="nav-tab nav-tab-active">General</a>
        <a href="?tab=images" class="nav-tab">Images</a>
        <a href="?tab=advanced" class="nav-tab">Advanced</a>
      </nav>
    </div>
  </div>
`;

/**
 * A page builder footer: hashed wrapper classes nest the heading deep, and a hidden copy of the
 * same heading sits in the page content.
 */
const PAGE_BUILDER = `
  <div class="entry-content">
    <div class="block-container block-container-a7a182c9 hidden">
      <div class="block-container block-container-c145e662">
        <h3 class="content-heading has-white-color has-text-color">Good fit?</h3>
      </div>
    </div>
    <div class="site-features-container">
      <div class="block-container block-container-2afbcad6">
        <h2 class="block-headline block-headline-00e7004e block-headline-text site-secondary-title"><strong>Concerns</strong></h2>
      </div>
      <div class="block-container block-container-cd644cfb">
        <p class="block-headline block-headline-text"><strong>PageSpeed</strong></p>
      </div>
    </div>
    <h2 class="block-headline site-secondary-title">Plugins</h2>
  </div>
  <footer class="site-info">
    <div class="copyright-bar">
      <div class="block-grid-wrapper block-grid-wrapper-4316a13b">
        <div class="block-grid-column block-grid-column-03229d53">
          <div class="block-container block-container-03229d53">
            <div class="block-grid-wrapper block-grid-wrapper-38fae99b">
              <div class="block-grid-column block-grid-column-f87c5338">
                <div class="block-container block-container-f87c5338">
                  <div class="block-container block-container-c145e662">
                    <h3 class="content-heading has-white-color has-text-color">Good fit?</h3>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </footer>
`;

describe('stableSelector', () => {
  it('uses the element id', () => {
    render('<div id="outer"><p id="foo-description">Text</p></div>');

    expect(selectorOf('p')).toBe('#foo-description');
  });

  it('descends from the closest ancestor id to the element', () => {
    render('<div id="outer"><p>Text</p></div>');

    expect(selectorOf('p')).toBe('#outer p');
  });

  it('anchors a nav tab at its wrapper, not at #settings-page', () => {
    render(TABS);

    const selector = selectorOf('a.nav-tab', 1);

    expect(selector).toBe('nav.nav-tab-wrapper > a.nav-tab:nth-of-type(2)');
    expect(document.querySelectorAll(selector ?? '')).toHaveLength(1);
    expect(document.querySelector(selector ?? '')?.textContent).toBe('Images');
  });

  it('skips state classes, so the selector survives a tab switch', () => {
    render(TABS);

    expect(selectorOf('a.nav-tab', 0)).toBe('nav.nav-tab-wrapper > a.nav-tab:nth-of-type(1)');
  });

  it('matches only its element for every tab', () => {
    render(TABS);

    for (const tab of document.querySelectorAll('a.nav-tab')) {
      const selector = stableSelector(tab) ?? '';

      expect(Array.from(document.querySelectorAll(selector))).toEqual([tab]);
    }
  });

  it('reaches a hook above deeply nested page-builder wrappers', () => {
    render(PAGE_BUILDER);

    const heading = document.querySelectorAll('h3')[1] ?? null;
    const selector = stableSelector(heading) ?? '';

    expect(selector).toBe('div.copyright-bar h3.content-heading');
    expect(Array.from(document.querySelectorAll(selector))).toEqual([heading]);
  });

  it('prefers the rarest classes, keeping the selector short', () => {
    render(PAGE_BUILDER);

    expect(selectorOf('strong')).toBe(
      'div.site-features-container h2.block-headline-text.site-secondary-title strong',
    );
  });

  it('lengthens the selector through the parents when the tag alone is not enough', () => {
    render('<ul id="menu"><li><b>One</b></li><li><b>Two</b></li></ul>');

    expect(selectorOf('b', 1)).toBe('#menu > li:nth-of-type(2) > b');
  });

  it('drops the wrappers and positions a tie-break does not need', () => {
    render(
      `<section id="list">${'<div class="row"><div class="cell"><p>Text</p></div></div>'.repeat(3)}</section>`,
    );

    expect(selectorOf('p', 1)).toBe('#list > div.row:nth-of-type(2) p');
  });

  it('climbs to a farther hook when a closer one repeats', () => {
    render(
      '<section id="list"><div data-role="row"><p>A</p></div><div data-role="row"><p>B</p></div></section>',
    );

    expect(selectorOf('p', 1)).toBe('#list > div:nth-of-type(2) > p');
  });

  it('falls back to a name attribute', () => {
    render('<form><label name="eager_count"><span>Text</span></label></form>');

    expect(selectorOf('span')).toBe('label[name="eager_count"] span');
  });

  it('falls back to a data attribute, preferring test ids', () => {
    render('<div data-role="x" data-testid="card"><p>Text</p></div>');

    expect(selectorOf('p')).toBe('[data-testid="card"] p');
  });

  it('skips generated ids and classes and keeps climbing', () => {
    render(
      '<section id="settings"><p id=":r1:" class="css-1x2y3z"><span class="sc-a1b2c3">Text</span></p></section>',
    );

    expect(selectorOf('span')).toBe('#settings span');
  });

  it('returns undefined when nothing stable is close enough', () => {
    render(`<div id="far">${'<div>'.repeat(12)}<p>Text</p>${'</div>'.repeat(12)}</div>`);

    expect(selectorOf('p')).toBeUndefined();
  });

  it('never uses body or html', ({ onTestFinished }) => {
    onTestFinished(() => document.body.removeAttribute('id'));
    document.body.id = 'page-body';
    render('<p>Text</p>');

    expect(selectorOf('p')).toBeUndefined();
  });

  it('keeps record ids in test ids but skips them in other data attributes', () => {
    render('<div data-id="12345"><p>A</p></div><div data-row="12345"><p>B</p></div>');

    expect(selectorOf('p', 0)).toBe('[data-id="12345"] p');
    expect(selectorOf('p', 1)).toBeUndefined();
  });

  it('skips a generated name attribute', () => {
    render('<section id="form"><label name="field_1700000000"><span>Text</span></label></section>');

    expect(selectorOf('span')).toBe('#form span');
  });

  it('ignores JSON data attributes', () => {
    render('<div data-config=\'{"a":1}\'><p>Text</p></div>');

    expect(selectorOf('p')).toBeUndefined();
  });

  it.each(['1st', 'price:total', 'a.b', 'café', 'two words', 'say"hi"'])(
    'escapes the hook %s',
    (name) => {
      for (const attribute of ['id', 'name', 'data-testid']) {
        const section = document.createElement('section');
        const paragraph = document.createElement('p');

        section.setAttribute(attribute, name);
        section.append(paragraph);
        document.body.replaceChildren(section, document.createElement('p'));

        const selector = stableSelector(paragraph) ?? '';

        expect(Array.from(document.querySelectorAll(selector))).toEqual([paragraph]);
      }
    },
  );

  it('names an SVG element', () => {
    render('<svg id="chart"><g><text>One</text></g><g><text>Two</text></g></svg>');

    const text = document.querySelectorAll('text')[1] ?? null;
    const selector = stableSelector(text) ?? '';

    expect(Array.from(document.querySelectorAll(selector))).toEqual([text]);
  });

  it('checks an element in a shadow root against that root only', () => {
    render('<div id="host"></div><div id="card"><p>Outside</p></div>');

    const root = document.querySelector('#host')?.attachShadow({ mode: 'open' }) as ShadowRoot;

    root.innerHTML = '<div id="card"><p>Inside</p></div>';

    expect(stableSelector(root.querySelector('p'))).toBe('#card p');
  });

  it('returns undefined without an element', () => {
    expect(stableSelector(null)).toBeUndefined();
  });
});

describe('isStableName', () => {
  it.each([
    ['foo-description', true],
    ['eager-count', true],
    ['nav-tab-wrapper', true],
    ['h2', true],
    [':r1:', false],
    ['«r0»', false],
    ['yui_3_18_1_1_1700000000000_42', false],
    ['ember123', false],
    ['post-123456', false],
    ['css-1x2y3z', false],
    ['Button_root__3xK9a', false],
    ['', false],
  ])('%s → %s', (name, expected) => {
    expect(isStableName(name)).toBe(expected);
  });
});

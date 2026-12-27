import { describe, expect, it } from 'vitest';
import { isEditableTextNode, normalizeText } from '../src/index.js';
import { truncateAround, withEdgeWhitespace } from '../src/text.js';

function firstNodeIn(html: string, selector: string): Node {
  document.body.innerHTML = html;

  return document.body.querySelector(selector)?.firstChild as Node;
}

describe('normalizeText', () => {
  it('trims and collapses whitespace, line breaks and non-breaking spaces', () => {
    expect(normalizeText('  How\u00a0many\n\t images load  ')).toBe('How many images load');
  });

  it('returns an empty string for whitespace only', () => {
    expect(normalizeText(' \n ')).toBe('');
  });
});

describe('withEdgeWhitespace', () => {
  it('replaces the content and keeps the edges', () => {
    expect(withEdgeWhitespace('\n  Load the first\u00a0', ' Load\nup to ')).toBe(
      '\n  Load\nup to\u00a0',
    );
  });

  it('keeps the edges of a deleted text', () => {
    expect(withEdgeWhitespace(' Hello\n', '')).toBe(' \n');
  });

  it('handles text without edges', () => {
    expect(withEdgeWhitespace('Hello', 'Bye')).toBe('Bye');
  });
});

describe('isEditableTextNode', () => {
  it.each([
    ['visible text', '<p>Visible</p>', 'p'],
    ['SVG text', '<svg><text>Revenue</text></svg>', 'text'],
    [
      'text in a non-editable part of an editor',
      '<div contenteditable="true"><p contenteditable="false">Label</p></div>',
      'p',
    ],
  ])('accepts %s', (_, html, selector) => {
    expect(isEditableTextNode(firstNodeIn(html, selector))).toBe(true);
  });

  it.each([
    ['whitespace', '<p>   </p>', 'p'],
    ['an element', '<p><b>Visible</b></p>', 'p'],
    ['a comment', '<p><!-- Note --></p>', 'p'],
    ['a textarea', '<textarea>Typed</textarea>', 'textarea'],
    ['an option', '<select><option>Choice</option></select>', 'option'],
    ['a script', '<script>const code = 1;</script>', 'script'],
    ['an editor', '<div contenteditable="true">Draft</div>', 'div'],
    ['text deep in an editor', '<div contenteditable="true"><p><b>Draft</b></p></div>', 'b'],
  ])('rejects %s', (_, html, selector) => {
    expect(isEditableTextNode(firstNodeIn(html, selector))).toBe(false);
  });

  it('rejects text inside a shadow root', () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });

    root.innerHTML = '<p>Inside</p>';
    document.body.replaceChildren(host);

    expect(isEditableTextNode(root.querySelector('p')?.firstChild as Node)).toBe(false);
  });

  it('rejects detached text', () => {
    expect(isEditableTextNode(document.createTextNode('Loose'))).toBe(false);
  });
});

describe('truncateAround', () => {
  it('keeps short text as is', () => {
    expect(truncateAround('Hello world', 'world', 200)).toBe('Hello world');
  });

  it('keeps the focus string inside the window and stays within the limit', () => {
    const text = `${'a '.repeat(150)}needle${' b'.repeat(150)}`;
    const result = truncateAround(text, 'needle', 60);

    expect(result.length).toBeLessThanOrEqual(60);
    expect(result).toMatch(/^….*needle.*…$/);
  });
});

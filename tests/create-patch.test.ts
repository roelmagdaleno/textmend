import { describe, expect, it } from 'vitest';
import { createPatch } from '../src/index.js';
import { render, textNodeOf } from './dom.js';

const HERO = '<div id="hero">Get started in minutes. <a>Learn more</a></div>';

const NOT_EDITABLE = new TypeError(
  'createPatch needs an editable text node. Check it with isEditableTextNode.',
);

describe('createPatch', () => {
  it('describes the edit without changing the page', () => {
    render(HERO);

    expect(createPatch(textNodeOf('a'), 'Read\nthe docs')).toEqual({
      from: 'Learn more',
      to: 'Read\nthe docs',
      selector: '#hero a',
      context: 'Get started in minutes. Learn more',
    });

    expect(document.body.innerHTML).toBe(HERO);
  });

  it('leaves out the selector and the context when they add nothing', () => {
    render('<p>Learn more</p>');

    expect(createPatch(textNodeOf('p'), 'Read')).toEqual({ from: 'Learn more', to: 'Read' });
  });

  it('climbs out of the inline elements that only wrap the text', () => {
    render('<p>Hello <strong><em>world</em></strong> and friends</p>');

    expect(createPatch(textNodeOf('em'), 'earth').context).toBe('Hello world and friends');
  });

  it('keeps up to 200 characters around the text', () => {
    render(`<p>${'before '.repeat(50)}<b>Learn more</b>${' after'.repeat(50)}</p>`);

    const { context = '' } = createPatch(textNodeOf('b'), 'Read');

    expect(context.length).toBeLessThanOrEqual(200);
    expect(context).toMatch(/^….*Learn more.*…$/);
  });

  it('describes the original page when originalTextOf undoes the other edits', () => {
    render('<p>Get started in seconds. <a>Read the docs</a></p>');

    const originals = new Map([
      [textNodeOf('p'), 'Get started in minutes. '],
      [textNodeOf('a'), 'Learn more'],
    ]);

    const patch = createPatch(textNodeOf('a'), 'See pricing', {
      originalTextOf: (node) => originals.get(node) ?? node.data,
    });

    expect(patch).toMatchObject({
      from: 'Learn more',
      context: 'Get started in minutes. Learn more',
    });
  });

  it('describes a node that an earlier edit emptied', () => {
    render('<p id="intro">Learn more</p>');

    const node = textNodeOf('#intro');

    node.data = '';

    expect(createPatch(node, 'Read', { originalTextOf: () => 'Learn more' })).toMatchObject({
      from: 'Learn more',
      selector: '#intro',
    });
  });

  it.each([
    ['blank text', '<p>  </p>', 'p'],
    ['a form control', '<textarea>Notes</textarea>', 'textarea'],
    ['a script', '<script type="text/plain">Code</script>', 'script'],
    ['an editable element', '<p contenteditable="true">Draft</p>', 'p'],
    ['text inside an editable ancestor', '<div contenteditable="true"><p>Draft</p></div>', 'p'],
  ])('throws a TypeError on %s', (_, html, selector) => {
    render(html);

    expect(() => createPatch(textNodeOf(selector), 'New')).toThrow(NOT_EDITABLE);
  });

  it('throws a TypeError on a detached node and on an element', () => {
    render(HERO);

    const element = document.querySelector('a') as unknown as Text;

    expect(() => createPatch(document.createTextNode('Loose'), 'New')).toThrow(NOT_EDITABLE);
    expect(() => createPatch(element, 'New')).toThrow(NOT_EDITABLE);
  });
});

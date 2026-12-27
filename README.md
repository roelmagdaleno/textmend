# textmend

Save a text edit on a web page as JSON, and put it back on the right text node after a reload.

**[Try the demo](https://roelmagdaleno.github.io/textmend/)**: edit a text, change the page under it, and see what happens to the edit.

![The demo: a sample page with an edited link, and the controls that change the page's source](docs/demo.png)

Tools that let people edit text on a live page (visual editors, A/B tests, QA and translation tools) lose those edits on reload. Saving a CSS selector is not enough: the markup moves, the text repeats, or the site's source already has the new text.

textmend saves the original text, a selector and the paragraph around it. When it can't tell which node an edit belongs to, it changes nothing and says why.

- No runtime dependencies.
- Writes only `Text.nodeValue`, so an edit can't inject HTML.
- Tested in Chromium, Firefox and WebKit.

## Install

```bash
npm install @roelmagdaleno/textmend
```

It is ESM only and needs a browser with ES2023: current Chrome, Firefox or Safari.

## Use

```js
import { applyPatches, createPatch } from '@roelmagdaleno/textmend';

// Describe the edit. This doesn't change the page.
const textNode = document.querySelector('#hero a').firstChild;
const patch = createPatch(textNode, 'Read the docs');

localStorage.setItem('patches', JSON.stringify([patch]));
```

After a reload:

```js
const patches = JSON.parse(localStorage.getItem('patches') ?? '[]');

for (const result of applyPatches(document.body, patches)) {
  console.log(result.status, result.patch.from);
}
```

A patch is plain data:

```json
{
  "from": "Learn more",
  "to": "Read the docs",
  "selector": "#hero a",
  "context": "Get started in minutes. Learn more"
}
```

You can add your own fields, such as an id or a note. Results return the same object you passed.

## API

### `createPatch(node, to, options?)`

Returns a `TextPatch` for changing the node's text to `to`. An empty `to` deletes the text.

It throws a `TypeError` when the node can't be edited. Check it first with `isEditableTextNode(node)`.

| Option                 | What it does                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `originalTextOf(node)` | Returns a node's text before any edit. Pass it when the page already shows other edits, so the patch describes the original page |

### `applyPatches(root, patches, options?)`

Applies the patches it can under `root`, usually `document.body`. Returns one result per patch, in the same order.

| `status`          | Meaning                              | Also has                |
| ----------------- | ------------------------------------ | ----------------------- |
| `applied`         | The new text is on the page now      | `node`, `originalValue` |
| `already-applied` | The page already showed the new text |                         |
| `unresolved`      | The page was left alone              | `reason`                |
| `skipped`         | Your `skip` option left it out       |                         |

| `reason`    | Meaning                                                        |
| ----------- | -------------------------------------------------------------- |
| `not-found` | No node has the original text in the place the patch describes |
| `ambiguous` | Several nodes fit                                              |
| `conflict`  | Another patch in the same call wants the same node             |

| Option        | What it does                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| `skip(patch)` | Return `true` to leave a patch off the page. It still helps to recognize other patches in its paragraph |

Good to know:

- **Every patch is decided before any text is written**, so one patch never decides another.
- **`already-applied` describes the page, not its source.** A second call returns it for most patches the first one applied. A patch with neither a usable paragraph nor a selector returns `not-found` instead, because nothing tells its new text apart. To run the patches again, undo them first:

  ```ts
  result.node.nodeValue = result.originalValue;
  ```

- **`to` can equal `from`.** The patch then finds its node and keeps its words, which works as an anchor for comments. It returns `applied` on every call.

### Helpers

| Export                     | What it does                                                  |
| -------------------------- | ------------------------------------------------------------- |
| `isEditableTextNode(node)` | Tells whether a node can be patched. Useful for a text picker |
| `stableSelector(element)`  | A selector that matches only that element, or `undefined`     |
| `normalizeText(text)`      | Trims and collapses whitespace, as `from` is stored           |

The types `TextPatch`, `PatchResult`, `UnresolvedReason`, `CreateOptions` and `ApplyOptions` are exported too.

## How it decides

A node fits a patch when it has the original text and is inside the saved selector or in the saved paragraph. To tell whether the new text is already there, textmend looks for the paragraph with the edit made in it. When that paragraph has too few words, it looks inside the selector.

```mermaid
flowchart TD
  start[For each patch] --> skip{Skipped?}
  skip -- yes --> rSkipped([skipped])
  skip -- no --> find["Find the nodes with the original text<br/>in the saved paragraph or inside the selector"]
  find --> one{Exactly one?}
  one -- yes --> claim{Does another patch want it?}
  claim -- no --> rApplied([applied])
  claim -- yes --> shows
  one -- no --> shows{"Does the page show the new text there,<br/>without the original?"}
  shows -- yes --> rAlready([already-applied])
  shows -- no --> rUnresolved([unresolved])
```

A patch saved with neither a usable paragraph nor a selector is applied only when its text shows once.

## Limits

- **One text node per patch.** An edit can't span a sentence with a link inside.
- **No shadow DOM, detached nodes, form controls or `contenteditable`**, and no text that never renders, such as `script` and `template`.
- **It doesn't watch the page.** A framework that re-renders can overwrite a patched node. Call `applyPatches` again when that happens.
- **No fuzzy matching.** The original text must match, apart from whitespace.
- **Languages written without spaces**, such as Japanese, rely on the selector. A paragraph needs three space-separated words to identify an edit.

## Development

You need Node.js 22.12+ or 24+, and pnpm.

```bash
pnpm install
pnpm exec playwright install chromium firefox webkit
pnpm test
```

`pnpm test` runs every test in Chromium, Firefox and WebKit. CI runs only `pnpm test:essential`: the tests of `createPatch` and `applyPatches`, in a simulated DOM. Run `pnpm test` before a release.

`pnpm demo` serves the demo page.

## License

[MIT](LICENSE)

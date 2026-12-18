# Editor.js Color Palette

**[Try the live demo →](https://lencys.github.io/editorjs-color-palette/)** · [Local setup](#try-it-locally)

One inline tool for text color and highlighting. Use the built-in Editor.js menu or mount the same panel in an external dropdown. The plugin has no runtime dependency on a UI framework.

- 30 text choices including the default color, plus 10 highlights
- One-click changes and independent resets for the two layers
- Contrast preview on hover and keyboard focus, using the lowest ratio in a mixed selection
- Arrow keys, Home, End, Enter, Space and Escape
- Optional host callback for cross-block commands and application history

## Try it locally

Run the following commands in the cloned repository.

```sh
npm ci
npx playwright install chromium
npm test
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [the native example](http://127.0.0.1:8080/example.html) or [the external example](http://127.0.0.1:8080/example.html?external). Select a word and click **A**. Try several text colors and highlights without reopening the palette. Each click applies immediately. Press **Escape** or click outside to dismiss it. See [example.html](./example.html) for the full setup. Tests use Editor.js 2.30.8 and Chromium. [WJ Elements](https://elements.webjet.sk/) is a development dependency for the external example.

## Install from GitHub

```sh
npm install @editorjs/editorjs@2.30.8 github:lencys/editorjs-color-palette
```

Import the CSS once in your application. For a build without CSS imports, link the stylesheet in your page.

### Native Editor.js menu

```js
import EditorJS from '@editorjs/editorjs';
import ColorPalette from 'editorjs-color-palette';
import 'editorjs-color-palette/palette.css';

const editor = new EditorJS({
  holder: 'editor',
  tools: { colors: ColorPalette }
});
```

### External dropdown

Set `nativeDropdown: false` on this tool. It returns no native menu items and keeps its sanitizer registered. Other Editor.js inline tools retain their own settings. The host decides whether to hide the whole toolbar.

The following example assumes that [WJ Elements](https://elements.webjet.sk/) has registered `wje-dropdown`, `wje-popup` and `wje-button`.

```html
<wje-dropdown id="colors" placement="bottom-start" portaled>
  <wje-button slot="trigger" label="Text color">A</wje-button>
</wje-dropdown>
<div id="editor"></div>
```

```js
import EditorJS from '@editorjs/editorjs';
import ColorPalette, { createPalette } from 'editorjs-color-palette';
import 'editorjs-color-palette/palette.css';

const root = document.querySelector('#editor');
const editor = new EditorJS({
  holder: root,
  tools: {
    colors: { class: ColorPalette, config: { nativeDropdown: false } }
  }
});
const dropdown = document.querySelector('#colors');
const panel = createPalette({ root, onClose: () => dropdown.onClose() });
dropdown.querySelector('[slot=trigger]').addEventListener('mousedown', e => e.preventDefault());
dropdown.beforeShow = () => { panel.capture(); };
dropdown.afterShow = () => panel.focus();
dropdown.afterClose = () => panel.clear();
dropdown.append(panel.element);
```

Swatch clicks keep the panel open. `onClose` handles Escape. Call `capture()` before moving focus. It returns false for an empty selection or a selection outside the editor. For a custom toolbar that already stores selections, supply `getRanges: () => savedRanges` or call `capture(ranges)` with DOM Range objects in document order. Only pass trusted ranges belonging to this editor. An application handling key events during capture can forward palette events to `panel.keydown(event)`.

### Host-managed history

By default the panel calls `applyColor(ranges, action, hex)` and dispatches input events. To integrate an existing command stack, supply `onSelect`. The host then owns the edit and undo history. Restore the edited selection or update `getRanges` before returning so the next click targets the same text.

```js
const panel = createPalette({
  root,
  onSelect(action, value, ranges) {
    // Replace this with your application's single undoable command.
    runEditorCommand(action, value, ranges);
  },
  onClose: () => dropdown.onClose()
});
```

Actions are `textColor` and `backgroundColor`. A null value resets the chosen layer. Pass translated strings through `labels` on the tool config or panel options. The available keys and hue order are in [palette.js](./palette.js). Style the panel using `--ecp-text`, `--ecp-surface` and `--ecp-warning`.

## Data and contrast

Each color is stored as a separate span, for example `<span style="color: #1558bc;">word</span>`. The tool accepts a single color or background-color declaration in its canonical form with six or eight hex digits. If another tool also uses spans, combine the sanitizer rules in your application. Continue to sanitize untrusted content on the server.

The contrast estimate uses solid sRGB surfaces and accounts for alpha in stored HEX8 colors. It flags values below 4.5 to 1 without preventing the edit. Gradients, images and complex compositing require a separate visual check.

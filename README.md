# Editor.js Color Palette

**[Try the live demo →](https://lencys.github.io/editorjs-color-palette/)** · [Local setup](#try-it-locally)

One inline tool for text color and highlighting. Use the built-in Editor.js menu or mount the same panel in an external dropdown. The plugin has no runtime dependency on a UI framework.

![Select text, open the Editor.js color palette, and apply blue text with a yellow highlight](./demo.gif)

- Customizable palettes with 30 text choices and 10 highlights by default
- One-click changes and independent resets for the two layers
- Contrast preview on hover and keyboard focus, using the lowest ratio in a mixed selection
- Arrow keys, Home, End, Enter, Space and Escape
- Optional host callback for cross-block commands and application history

## Try it locally

Run the following commands in the cloned repository.

```sh
npm ci
npx playwright install chromium
npm run prettier:check
npm test
python3 -m http.server 8080 --bind 127.0.0.1
```

Run `npm run prettier` to format the JavaScript, CSS and both HTML examples.

Open [the native example](http://127.0.0.1:8080/example.html) or [the external example](http://127.0.0.1:8080/example.html?external). Select a word and click **A**. Try several text colors and highlights without reopening the palette. Each click applies immediately. Press **Escape** or click outside to dismiss it. See [example.html](https://github.com/lencys/editorjs-color-palette/blob/main/example.html) for the full setup. Tests use Editor.js 2.30.8 and Chromium. [WJ Elements](https://elements.webjet.sk/) is a development dependency for the external example.

## Install from npm

```sh
npm install editorjs-color-palette
```

The plugin expects `@editorjs/editorjs` version `^2.30.8` as a peer dependency. Import the CSS once in your application. For a build without CSS imports, link the stylesheet in your page.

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
dropdown.afterShow = () => {
  // Handle palette keys before Editor.js captures them on the document.
  window.addEventListener('keydown', panel.keydown, true);
  panel.focus();
};
dropdown.afterClose = () => {
  window.removeEventListener('keydown', panel.keydown, true);
  panel.clear();
};
dropdown.append(panel.element);
```

Swatch clicks keep the panel open. `onClose` handles Escape. Call `capture()` before moving focus. It returns false for an empty selection or a selection outside the editor. For a custom toolbar that already stores selections, supply `getRanges: () => savedRanges` or call `capture(ranges)` with DOM Range objects in document order. Only pass trusted ranges belonging to this editor. An application handling key events during capture can forward palette events to `panel.keydown(event)`.

### Custom colors

Pass `colors` in the tool's `config` for the native menu. Each array replaces one palette in the order you provide. Omit either key to keep that palette's built-in colors.

```js
const colors = {
  textColor: [null, '#000000', '#FF0000', '#00FF00', '#0000FF'],
  backgroundColor: ['#FFFF00', '#FFCCCC', '#CCFFCC', '#CCCCFF']
};

const editor = new EditorJS({
  holder: 'editor',
  tools: {
    colors: { class: ColorPalette, config: { colors } }
  }
});
```

For an external dropdown, keep `nativeDropdown: false` on the tool and pass the same `colors` object directly to `createPalette()` when creating the panel.

```js
const panel = createPalette({ root, colors, onClose: () => dropdown.onClose() });
```

To change only the highlights, use `colors: { backgroundColor: ['#FFFF00', '#80C0FF80'] }` in either setup.

- Use non-empty arrays of `#RRGGBB` or `#RRGGBBAA` values. Custom swatches use lowercase hex values for their labels and `onSelect` callbacks.
- Include `null` in `textColor` wherever you want the **Default** button. Omit it to hide that button. Highlights always have a separate **Remove highlight** button.
- Changing the available colors leaves existing marks in the editor intact.

Try the [custom native menu](http://127.0.0.1:8080/example.html?custom) or [custom external dropdown](http://127.0.0.1:8080/example.html?external&custom) after [starting the local server](#try-it-locally). Select a word, open **A** and use the arrow keys to move between the five text choices and four highlights. Apply both colors, then choose **Default** to reset just the text color.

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

Actions are `textColor` and `backgroundColor`. A null value resets the chosen layer. Pass translated strings through `labels` on the tool config or panel options. The available keys and hue order are in [palette.js](https://github.com/lencys/editorjs-color-palette/blob/main/palette.js). Style the panel using `--ecp-text`, `--ecp-surface` and `--ecp-warning`.

## Data and contrast

Each color is stored as a separate span, for example `<span style="color: #1558bc;">word</span>`. The tool accepts a single color or background-color declaration in its canonical form with six or eight hex digits. If another tool also uses spans, combine the sanitizer rules in your application. Continue to sanitize untrusted content on the server.

The contrast estimate uses solid sRGB surfaces and accounts for alpha in stored HEX8 colors. It flags values below 4.5 to 1 without preventing the edit. Gradients, images and complex compositing require a separate visual check.

## License

[MIT](./LICENSE) © 2026 Lukáš Ondrejček

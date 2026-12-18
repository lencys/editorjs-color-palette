import { createPalette } from './palette.js';
import { readMark, selectionRanges } from './marks.js';

export { createPalette };
export { applyColor, readMark, selectionRanges } from './marks.js';

export default class ColorPalette {
  static get isInline() { return true; }
  static get title() { return 'Text color'; }
  static get sanitize() {
    return { span: node => readMark(node) ? { style: true } : false };
  }

  constructor({ api, config = {} }) {
    this.api = api;
    this.config = config;
  }

  render() {
    if (this.config.nativeDropdown === false) return [];
    const selection = document.getSelection();
    const block = selection?.anchorNode && this.api.blocks.getBlockByElement(selection.anchorNode);
    if (!block) return [];
    const root = block.holder;
    const saved = selectionRanges(root);
    const panel = createPalette({
      root,
      labels: this.config.labels,
      onClose: () => this.api.inlineToolbar.close()
    });
    return {
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 16 12 4l6 12M8 12h8M5 20h14"/></svg>',
      title: this.config.labels?.textColor || ColorPalette.title,
      name: 'colorPalette',
      children: {
        searchable: false,
        isFlippable: false,
        items: [{ type: 'html', element: panel.element }],
        onOpen: () => {
          const current = selectionRanges(root);
          panel.capture(current.length ? current : saved);
          requestAnimationFrame(() => {
            if (panel.element.isConnected) panel.focus();
          });
        },
        onClose: panel.clear
      }
    };
  }
}

import { applyColor, readMark, selectionRanges } from './marks.js';
import { createPalette } from './palette.js';

export { createPalette, applyColor, readMark, selectionRanges };

// Editor.js rebuilds the inline toolbar on selectionchange. Resume only for
// the exact Range produced by a color command, never for a new selection.
const pendingSelections = new WeakMap();

export default class ColorPalette {
  /**
   * Registers the palette in the Editor.js inline toolbar.
   * @returns {boolean} Whether this is an inline tool.
   */
  static get isInline() {
    return true;
  }

  /**
   * Provides the default tooltip for the icon.
   * @returns {string} The English tool name.
   */
  static get title() {
    return 'Text color';
  }

  /**
   * Allows only the single-property spans written by this tool.
   * @returns {object} Editor.js sanitizer rules.
   */
  static get sanitize() {
    return {
      span: (node) => (readMark(node) ? { style: true } : false),
    };
  }

  /**
   * Keeps configuration local to this editor instance.
   * @param {object} options Editor.js inline tool options.
   * @param {object} options.api Editor instance API.
   * @param {object} [options.config] Custom colors, labels and dropdown preferences.
   */
  constructor({ api, config = {} }) {
    this.api = api;
    this.config = config;
  }

  /**
   * Captures the current block before the toolbar takes focus.
   * @returns {object|Array} The native menu item or no item for external hosts.
   */
  render() {
    if (this.config.nativeDropdown === false) return [];

    const selection = document.getSelection();
    const block = selection?.anchorNode && this.api.blocks.getBlockByElement(selection.anchorNode);

    if (!block) return [];

    const root = block.holder;
    const saved = selectionRanges(root);
    const range = selection.getRangeAt(0);
    const resume = pendingSelections.get(range);
    pendingSelections.delete(range);

    const cancelResume = () => {
      if (selection.rangeCount) {
        pendingSelections.delete(selection.getRangeAt(0));
      }
    };

    const label = this.config.labels?.textColor || ColorPalette.title;
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', label);
    icon.setAttribute('width', '24');
    icon.setAttribute('height', '24');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.innerHTML = `
      <path d="M7.5 17 12 7l4.5 10M9 14h6" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    `;

    const panel = createPalette({
      root,
      colors: this.config.colors,
      labels: this.config.labels,
      onSelect: (action, hex, ranges) => {
        if (applyColor(ranges, action, hex) && selection.rangeCount) {
          pendingSelections.set(selection.getRangeAt(0), { action, hex });
        }
      },
      onClose: () => {
        cancelResume();
        this.api.inlineToolbar.close();
      },
    });

    return {
      name: 'colorPalette',
      icon: icon.outerHTML,
      hint: { title: label },
      onActivate: cancelResume,
      children: {
        isOpen: Boolean(resume),
        searchable: false,
        isFlippable: false,
        items: [{ type: 'html', element: panel.element }],
        onOpen: () => {
          const current = selectionRanges(root);
          panel.capture(current.length ? current : saved);
          // Editor.js handles Enter and arrows during document capture.
          window.addEventListener('keydown', panel.keydown, true);

          requestAnimationFrame(() => {
            if (panel.element.isConnected) {
              panel.focus(resume);
            }
          });
        },
        onClose: () => {
          window.removeEventListener('keydown', panel.keydown, true);
          panel.clear();
        },
      },
    };
  }
}

import { applyColor, isHexColor, runs, selectionRanges } from './marks.js';

const pastel = ['#cfe1fd', '#c6edfb', '#baf3db', '#d3f1a7', '#f8e988', '#fce4a6', '#ffd5d2', '#fdd0ec', '#eed7fc'];
const columns = 10;
const defaultColors = {
  textColor: [
    null,
    '#1558bc',
    '#206b80',
    '#216e4e',
    '#4c6b1f',
    '#7f5f01',
    '#9e4c00',
    '#ae2e24',
    '#943d73',
    '#803fa5',
    '#7d818a',
    '#357de8',
    '#2898bd',
    '#22a06b',
    '#6a9a23',
    '#b38600',
    '#e06c00',
    '#c9372c',
    '#cd519d',
    '#af59e1',
    '#ffffff',
    ...pastel,
  ],
  backgroundColor: ['#dcdfe4', ...pastel],
};
const english = {
  textColor: 'Text color',
  backgroundColor: 'Highlight',
  reset: 'Default',
  remove: 'Remove highlight',
  contrast: 'Contrast',
  low: 'Low',
  good: 'Sufficient',
  hues: ['Gray', 'Blue', 'Teal', 'Green', 'Lime', 'Yellow', 'Orange', 'Red', 'Magenta', 'Purple'],
  white: 'White',
};

/**
 * Blends a HEX or HEX8 mark over its underlying surface.
 * @param {string|null} hex Optional color.
 * @param {number[]} under Underlying RGB channels.
 * @returns {number[]} Composited RGB channels.
 */
function composite(hex, under) {
  if (!hex) return under;

  const [red, green, blue, alpha = 255] = hex
    .slice(1)
    .match(/../g)
    .map((part) => parseInt(part, 16));

  return [red, green, blue].map((channel, index) => {
    return under[index] + ((channel - under[index]) * alpha) / 255;
  });
}

/**
 * Converts sRGB channels to relative luminance.
 * @param {number[]} rgb Color channels in the range 0–255.
 * @returns {number} Relative luminance.
 */
function luminance(rgb) {
  const [red, green, blue] = rgb.map((channel) => {
    const value = channel / 255;

    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * Previews a single layer change against the other layer.
 * @param {object} pair Colors and underlying editor surface.
 * @param {string} [action] Layer being previewed.
 * @param {string|null} [hex] Proposed color or reset.
 * @returns {number} Contrast ratio.
 */
function contrast(pair, action, hex) {
  const highlight = action === 'backgroundColor' ? hex : pair.backgroundColor;
  const text = action === 'textColor' ? hex : pair.textColor;
  const background = composite(highlight, pair.paper);

  const foregroundLight = luminance(text ? composite(text, background) : pair.ink);
  const backgroundLight = luminance(background);

  return (Math.max(foregroundLight, backgroundLight) + 0.05) / (Math.min(foregroundLight, backgroundLight) + 0.05);
}

/**
 * Collects distinct foreground and background pairs across a mixed selection.
 * @param {Range[]} ranges Selected portions of the editor.
 * @returns {object[]} Color combinations to check.
 */
function samples(ranges) {
  const unique = new Map();
  const rgb = (color) =>
    color
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number);

  for (const { node, textColor, backgroundColor } of runs(ranges)) {
    const context = node.parentElement.closest('a, code, [contenteditable]') || node.parentElement;
    const ink = getComputedStyle(context).color;
    let paper = 'rgb(255,255,255)';

    for (let element = context; element; element = element.parentElement) {
      const background = getComputedStyle(element).backgroundColor;

      if (background !== 'rgba(0, 0, 0, 0)') {
        paper = background;
        break;
      }
    }

    const key = [ink, paper, textColor, backgroundColor].join('|');

    if (!unique.has(key)) {
      unique.set(key, { ink: rgb(ink), paper: rgb(paper), textColor, backgroundColor });
    }
  }

  return [...unique.values()];
}

/**
 * Builds a panel that can be mounted in either the native menu or a host dropdown.
 * @param {object} options Panel settings.
 * @param {HTMLElement} [options.root] Editor containing the selection.
 * @param {Function} [options.getRanges] Supplies host-managed ranges.
 * @param {Function} [options.onSelect] Handles an edit instead of applyColor.
 * @param {Function} [options.onClose] Dismisses the host when Escape is pressed.
 * @param {object} [options.colors] Overrides for the built-in swatches.
 * @param {(string|null)[]} [options.colors.textColor] HEX or HEX8 colors and optional null for default text.
 * @param {string[]} [options.colors.backgroundColor] HEX or HEX8 highlights.
 * @param {object} [options.labels] Localized labels.
 * @throws {TypeError} If a supplied palette is empty or contains an unsupported value.
 * @returns {object} Panel element and selection, focus and keyboard handlers.
 */
export function createPalette({ root, getRanges, onSelect, onClose, colors = {}, labels } = {}) {
  const t = { ...english, ...labels };
  const controls = [];
  const rows = [];
  let ranges = [];
  let pairs = [];

  const element = document.createElement('div');
  element.className = 'ecp-palette';
  element.addEventListener('keydown', keydown);
  element.addEventListener('mouseleave', () => {
    preview();
  });

  const status = document.createElement('div');
  status.setAttribute('role', 'status');

  const groups = Object.entries(defaultColors).map(([action, defaults]) => {
    const values = colors[action] === undefined ? defaults : colors[action];

    if (!Array.isArray(values) || !values.length) {
      throw new TypeError(`colors.${action} must be a non-empty array`);
    }

    const group = document.createElement('div');
    group.dataset.palette = action;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t[action]);

    const heading = document.createElement('strong');
    heading.textContent = t[action];

    const buttons = Array.from(values, (value, index) => {
      if (!(action === 'textColor' && value === null) && !isHexColor(value)) {
        throw new TypeError(`Invalid color at colors.${action}[${index}]`);
      }

      const hex = value?.toLowerCase() ?? null;
      let title = hex ?? t.reset;

      if (hex && values === defaults) {
        const hue = hex === '#ffffff' ? t.white : t.hues[index % columns];
        title = `${hue} ${hex}`;
      }

      const button = htmlOption(action, hex, title, action === 'textColor' ? '' : 'A');
      button.dataset.color = hex || '';

      return button;
    });

    // Each group starts on a new grid row, even when the previous row was short.
    for (let i = 0; i < buttons.length; i += columns) {
      rows.push(buttons.slice(i, i + columns));
    }

    // APPEND
    group.append(heading, ...buttons);

    return group;
  });

  const remove = htmlOption('backgroundColor', null, t.remove, t.remove);

  // APPEND
  element.append(...groups, remove, status);

  return { element, capture, keydown, focus, clear };

  /**
   * Displays the lowest contrast in the current selection.
   * @param {string} [action] Layer being previewed.
   * @param {string|null} [hex] Candidate color.
   * @returns {void}
   */
  function preview(action, hex) {
    if (!pairs.length) return;

    const ratio = pairs.reduce((min, pair) => Math.min(min, contrast(pair, action, hex)), 21);
    const value = (Math.floor(ratio * 100) / 100).toLocaleString();

    status.dataset.low = String(ratio < 4.5);
    status.textContent = `${t.contrast} · ${ratio < 4.5 ? t.low : t.good} · ${value} ∶ 1`;
  }

  /**
   * Creates one swatch or the highlight reset button.
   * @param {string} action Layer to update.
   * @param {string|null} hex Color or reset.
   * @param {string} title Accessible name.
   * @param {string} caption Visible label.
   * @returns {HTMLButtonElement} Palette control.
   */
  function htmlOption(action, hex, title, caption) {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.textContent = caption;
    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
    });
    button.addEventListener('mouseenter', () => {
      preview(action, hex);
    });
    button.addEventListener('focus', () => {
      preview(action, hex);
    });
    button.addEventListener('click', (event) => {
      event.stopPropagation();

      if (!ranges.length) return;

      const editor = root || ranges[0].startContainer.parentElement?.closest('.codex-editor');

      if (onSelect) {
        onSelect(action, hex, ranges);
      } else {
        applyColor(ranges, action, hex);
      }

      // Edits can split text nodes. Refresh from the restored selection before the next click.
      if (getRanges || editor) {
        const updated = getRanges ? getRanges() : selectionRanges(editor);

        if (capture(updated)) {
          focus({ action, hex });
        }
      }
    });

    controls.push({ button, action, hex, caption });

    return button;
  }

  /**
   * Refreshes the ranges, swatches and contrast after each edit.
   * @param {Range[]} [input] Explicit selection from a host toolbar.
   * @returns {boolean} Whether the selection contains editable text.
   */
  function capture(input = getRanges ? getRanges() : selectionRanges(root)) {
    ranges = input.map((range) => range.cloneRange());
    pairs = samples(ranges);
    const ink = pairs[0]?.ink || [0, 0, 0];

    for (const { button, action, hex, caption } of controls) {
      button.disabled = !pairs.length;

      if (button === remove) continue;

      const selected = pairs.length > 0 && pairs.every((pair) => (pair[action] ?? null) === hex);
      button.setAttribute('aria-pressed', String(selected));
      button.textContent = selected ? '✓' : caption;
      button.tabIndex = -1;
      button.style.backgroundColor = hex || `rgb(${ink.join(',')})`;
      button.style.color = luminance(composite(hex, ink)) > 0.179 ? '#000' : '#fff';
    }

    for (const group of groups) {
      const current = group.querySelector('[aria-pressed="true"]') || group.querySelector('button');
      current.tabIndex = 0;
    }

    status.textContent = '';
    preview();

    return pairs.length > 0;
  }

  /**
   * Restores keyboard focus when Editor.js replaces the menu.
   * @param {object} [option] Last activated layer and color.
   * @returns {void}
   */
  function focus(option) {
    const current = option && controls.find(({ action, hex }) => action === option.action && hex === option.hex);
    const button = current?.button || element.querySelector('[tabindex="0"]');

    button?.focus({ preventScroll: true });
    preview();
  }

  /**
   * Releases the previous selection when the host dismisses the menu.
   * @returns {void}
   */
  function clear() {
    ranges = [];
    pairs = [];
  }

  /**
   * Handles grid navigation without forwarding keystrokes to the editor.
   * @param {KeyboardEvent} event Key pressed in the palette.
   * @returns {void}
   */
  function keydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;

    const target = event.composedPath().find((node) => controls.some(({ button }) => button === node));

    if (!target) return;

    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };
    const key = event.key;

    if (!(key in steps) && !['Home', 'End', 'Enter', ' ', 'Escape'].includes(key)) return;

    event.preventDefault();
    event.stopPropagation();

    if (key === 'Escape') {
      clear();
      onClose?.();
      return;
    }

    if (key === 'Enter' || key === ' ') {
      target.click();
      return;
    }

    if (target === remove) return;

    const buttons = rows.flat();
    const count = buttons.length;
    let next;

    if (key === 'Home') {
      next = buttons[0];
    } else if (key === 'End') {
      next = buttons.at(-1);
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const row = rows.findIndex((buttons) => buttons.includes(target));
      const column = rows[row].indexOf(target);
      const adjacent = rows[(row + steps[key] + rows.length) % rows.length];
      next = adjacent[Math.min(column, adjacent.length - 1)];
    } else {
      next = buttons[(buttons.indexOf(target) + steps[key] + count) % count];
    }

    next.parentElement.querySelector('[tabindex="0"]').tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }
}

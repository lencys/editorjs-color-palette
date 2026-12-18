import { applyColor, runs, selectionRanges } from './marks.js';

const pastel = ['#cfe1fd', '#c6edfb', '#baf3db', '#d3f1a7', '#f8e988', '#fce4a6', '#ffd5d2', '#fdd0ec', '#eed7fc'];
const colors = {
  textColor: [
    null, '#1558bc', '#206b80', '#216e4e', '#4c6b1f', '#7f5f01', '#9e4c00', '#ae2e24', '#943d73', '#803fa5',
    '#7d818a', '#357de8', '#2898bd', '#22a06b', '#6a9a23', '#b38600', '#e06c00', '#c9372c', '#cd519d', '#af59e1',
    '#ffffff', ...pastel
  ],
  backgroundColor: ['#dcdfe4', ...pastel]
};
const english = {
  textColor: 'Text color', backgroundColor: 'Highlight', reset: 'Default',
  remove: 'Remove highlight', contrast: 'Contrast', low: 'Low', good: 'Sufficient',
  hues: ['Gray', 'Blue', 'Teal', 'Green', 'Lime', 'Yellow', 'Orange', 'Red', 'Magenta', 'Purple'],
  white: 'White'
};

function composite(hex, under) {
  if (!hex) return under;
  const [r, g, b, alpha = 255] = hex.substring(1).match(/../g).map(x => parseInt(x, 16));
  return [r, g, b].map((c, i) => under[i] + (c - under[i]) * alpha / 255);
}

function luminance(rgb) {
  const [r, g, b] = rgb.map(n => {
    const x = n / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(pair, action, hex) {
  const bg = composite(action === 'backgroundColor' ? hex : pair.backgroundColor, pair.paper);
  const text = action === 'textColor' ? hex : pair.textColor;
  const a = luminance(text ? composite(text, bg) : pair.ink);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function samples(ranges) {
  const unique = new Map();
  for (const { node, textColor, backgroundColor } of runs(ranges)) {
    const context = node.parentElement.closest('a,code,[contenteditable]') || node.parentElement;
    const ink = getComputedStyle(context).color;
    let paper = 'rgb(255,255,255)';
    for (let el = context; el; el = el.parentElement) {
      const bg = getComputedStyle(el).backgroundColor;
      if (bg !== 'rgba(0, 0, 0, 0)') {
        paper = bg;
        break;
      }
    }
    const key = [ink, paper, textColor, backgroundColor].join('|');
    const rgb = color => color.match(/[\d.]+/g).slice(0, 3).map(Number);
    if (!unique.has(key)) unique.set(key, { ink: rgb(ink), paper: rgb(paper), textColor, backgroundColor });
  }
  return [...unique.values()];
}

/** A popup-independent panel. Capture the selection before the host moves focus. */
export function createPalette({ root, getRanges, onSelect, onClose, labels } = {}) {
  const t = { ...english, ...labels };
  const element = document.createElement('div');
  element.className = 'ecp-palette';
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  const controls = [];
  let ranges = [];
  let pairs = [];

  function preview(action, hex) {
    if (!pairs.length) return;
    const ratio = pairs.reduce((min, pair) => Math.min(min, contrast(pair, action, hex)), 21);
    status.dataset.low = String(ratio < 4.5);
    status.textContent = t.contrast + ' · ' + (ratio < 4.5 ? t.low : t.good) + ' · ' +
      (Math.floor(ratio * 100) / 100).toLocaleString() + ' ∶ 1';
  }

  function option(action, hex, title, caption) {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.textContent = caption;
    button.addEventListener('mousedown', e => e.preventDefault());
    button.addEventListener('mouseenter', () => preview(action, hex));
    button.addEventListener('focus', () => preview(action, hex));
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (!ranges.length) return;
      const saved = ranges;
      ranges = [];
      if (onSelect) onSelect(action, hex, saved);
      else applyColor(saved, action, hex);
      onClose?.();
    });
    controls.push({ button, action, hex, caption });
    return button;
  }

  for (const [action, values] of Object.entries(colors)) {
    const group = document.createElement('div');
    group.dataset.palette = action;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t[action]);
    const heading = document.createElement('strong');
    heading.textContent = t[action];
    group.append(heading);
    values.forEach((hex, i) => {
      const hue = hex === '#ffffff' ? t.white : t.hues[i % 10];
      const button = option(action, hex, hex ? hue + ' ' + hex : t.reset, action === 'textColor' ? '' : 'A');
      button.dataset.color = hex || '';
      group.append(button);
    });
    element.append(group);
  }
  const remove = option('backgroundColor', null, t.remove, t.remove);
  element.append(remove, status);
  element.addEventListener('mouseleave', () => preview());

  function capture(input = getRanges ? getRanges() : selectionRanges(root)) {
    ranges = input.map(range => range.cloneRange());
    pairs = samples(ranges);
    const ink = pairs[0]?.ink || [0, 0, 0];
    for (const { button, action, hex, caption } of controls) {
      button.disabled = !pairs.length;
      if (button === remove) continue;
      const selected = pairs.length > 0 && pairs.every(pair => (pair[action] ?? null) === hex);
      button.setAttribute('aria-pressed', String(selected));
      button.textContent = selected ? '✓' : caption;
      button.tabIndex = -1;
      button.style.backgroundColor = hex || 'rgb(' + ink.join(',') + ')';
      button.style.color = luminance(composite(hex, ink)) > 0.179 ? '#000' : '#fff';
    }
    for (const group of element.querySelectorAll('[data-palette]')) {
      (group.querySelector('[aria-pressed="true"]') || group.querySelector('button')).tabIndex = 0;
    }
    status.textContent = '';
    preview();
    return pairs.length > 0;
  }

  function keydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    const target = event.composedPath().find(node => controls.some(c => c.button === node));
    if (!target) return;
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -10, ArrowDown: 10 };
    const key = event.key;
    if (!(key in steps) && !['Home', 'End', 'Enter', ' ', 'Escape'].includes(key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (key === 'Escape') {
      ranges = [];
      onClose?.();
    } else if (key === 'Enter' || key === ' ') target.click();
    else if (target !== remove) {
      const buttons = controls.slice(0, -1).map(c => c.button);
      const n = buttons.length;
      const i = key === 'Home' ? 0 : key === 'End' ? n - 1 : (buttons.indexOf(target) + steps[key] + n) % n;
      const next = buttons[i];
      next.parentElement.querySelector('[tabindex="0"]').tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  }
  element.addEventListener('keydown', keydown);
  return {
    element, capture, keydown,
    focus() {
      element.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
      preview();
    },
    clear() { ranges = []; pairs = []; }
  };
}

// A mark owns one property. Either layer can be reset independently.
const properties = { textColor: 'color', backgroundColor: 'background-color' };
const declaration = /^(color|background-color): (#[a-f0-9]{6}(?:[a-f0-9]{2})?);$/i;

// Each palette command restores a new Range, even when editing the same word.
const previewRanges = new WeakMap();

/**
 * Checks the color formats supported by both swatches and saved marks.
 * @param {unknown} value Candidate color.
 * @returns {boolean} Whether the value is a HEX or HEX8 color.
 */
export function isHexColor(value) {
  return typeof value === 'string' && /^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(value);
}

/**
 * Accepts exactly one supported declaration on a plain span.
 * @param {Element} element Candidate color wrapper.
 * @returns {{property: string, value: string}|null} Normalized mark if recognized.
 */
export function readMark(element) {
  if (element?.tagName !== 'SPAN' || element.attributes.length !== 1) return null;

  const match = declaration.exec(element.getAttribute('style') || '');

  if (!match) return null;

  return { property: match[1].toLowerCase(), value: match[2].toLowerCase() };
}

/**
 * Clips the selection to editable fields inside one editor.
 * @param {HTMLElement} root Editor or block container.
 * @returns {Range[]} Non-empty ranges in document order.
 */
export function selectionRanges(root) {
  const selection = root.ownerDocument.getSelection();

  if (!selection?.rangeCount || selection.isCollapsed) return [];

  const selected = selection.getRangeAt(0);

  if (!root.contains(selected.commonAncestorContainer)) return [];

  const selector = '[contenteditable="true"],[contenteditable=""]';
  const fields = root.matches(selector) ? [root] : [...root.querySelectorAll(selector)];
  const result = [];

  for (const field of fields) {
    if (!field.isContentEditable || !selected.intersectsNode(field)) continue;

    const range = field.ownerDocument.createRange();
    range.selectNodeContents(field);

    if (field.contains(selected.startContainer)) {
      range.setStart(selected.startContainer, selected.startOffset);
    }

    if (field.contains(selected.endContainer)) {
      range.setEnd(selected.endContainer, selected.endOffset);
    }

    if (!range.collapsed && range.toString()) {
      result.push(range);
    }
  }

  return result;
}

/**
 * Finds each selected text fragment and the closest mark for each layer.
 * @param {Range[]} ranges Selected portions of editable fields.
 * @returns {object[]} Text nodes, selected offsets and color values.
 */
export function runs(ranges) {
  const result = [];
  const visited = new Set();

  for (const range of ranges) {
    const root = range.commonAncestorContainer;

    if (range.collapsed || !root.isConnected) continue;

    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode();

    for (; node; node = walker.nextNode()) {
      if (!node.parentElement?.isContentEditable || !range.intersectsNode(node) || visited.has(node)) continue;

      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;

      if (end <= start) continue;

      visited.add(node);
      const marks = {};

      for (let el = node.parentElement; el?.isContentEditable; el = el.parentElement) {
        const mark = readMark(el);

        if (mark) {
          marks[mark.property] ??= mark.value;
        }
      }

      result.push({
        node,
        start,
        end,
        textColor: marks.color,
        backgroundColor: marks['background-color'],
      });
    }
  }

  return result;
}

/**
 * Splits only the ancestors between the selected leaf and the color mark.
 * Links, emphasis and the other layer survive on both sides of the edit.
 * @param {Text} node Selected leaf.
 * @param {string} property CSS property to remove.
 * @returns {void}
 */
function removeLayer(node, property) {
  let mark = node.parentElement;

  while (mark?.isContentEditable && readMark(mark)?.property !== property) {
    mark = mark.parentElement;
  }

  if (!mark?.isContentEditable) return;

  for (let child = node; child !== mark; child = child.parentElement) {
    const parent = child.parentElement;

    if (child.previousSibling) {
      const left = parent.cloneNode(false);

      while (parent.firstChild !== child) {
        left.append(parent.firstChild);
      }

      parent.before(left);
    }

    if (child.nextSibling) {
      const right = parent.cloneNode(false);

      while (child.nextSibling) {
        right.append(child.nextSibling);
      }

      parent.after(right);
    }
  }

  mark.replaceWith(...mark.childNodes);
  removeLayer(node, property);
}

/**
 * Reveals the applied highlight only for the selection restored by the command.
 * @param {Text} first First selected text node.
 * @param {Text} last Last selected text node.
 * @returns {void}
 */
function restoreSelection(first, last) {
  const doc = first.ownerDocument;
  const selection = doc.getSelection();
  selection.setBaseAndExtent(first, 0, last, last.length);

  const editor = first.parentElement.closest('.codex-editor');

  if (!editor || !selection.rangeCount) return;

  const previewing = previewRanges.has(editor);
  previewRanges.set(editor, selection.getRangeAt(0));

  if (previewing) return;

  editor.setAttribute('data-ecp-preview', '');

  const onSelectionChange = () => {
    if (selection.rangeCount && !selection.isCollapsed && selection.getRangeAt(0) === previewRanges.get(editor)) return;

    editor.removeAttribute('data-ecp-preview');
    previewRanges.delete(editor);
    doc.removeEventListener('selectionchange', onSelectionChange);
  };

  doc.addEventListener('selectionchange', onSelectionChange);
}

/**
 * Updates one layer and restores the selection for the next command.
 * @param {Range[]} ranges Saved editable ranges.
 * @param {'textColor'|'backgroundColor'} action Layer to update.
 * @param {string|null} hex HEX or HEX8 value, or null to reset the layer.
 * @returns {boolean} Whether the ranges contained editable text.
 * @throws {TypeError} If the action or color is invalid.
 */
export function applyColor(ranges, action, hex) {
  if (!Object.hasOwn(properties, action) || (hex !== null && !isHexColor(hex))) {
    throw new TypeError('Expected a color command and a HEX color or null');
  }

  const parts = runs(ranges);

  if (!parts.length) return false;

  const fields = new Set();

  for (const part of parts) {
    let { node, start, end } = part;

    if (end < node.length) {
      node.splitText(end);
    }

    if (start) {
      node = node.splitText(start);
    }

    part.node = node;

    if ((part[action] ?? null) === hex) continue;

    const field = node.parentElement.closest('[contenteditable]');
    removeLayer(node, properties[action]);

    if (hex) {
      const span = node.ownerDocument.createElement('span');
      span.setAttribute('style', properties[action] + ': ' + hex.toLowerCase() + ';');

      node.before(span);
      span.append(node);
    }

    fields.add(field);
  }

  restoreSelection(parts[0].node, parts.at(-1).node);

  for (const field of fields) {
    field?.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }

  return true;
}

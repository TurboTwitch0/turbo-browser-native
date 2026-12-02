import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { filterShortcuts, shortcuts } from '../dist/shortcuts.mjs';

// Execute the shipped controller with its real matcher. Only the DOM and native
// print boundary are replaced; no browser or preview server is required.
function mountGuide({ printError = false } = {}) {
  let document;
  class Element {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.attributes = new Map();
      this.dataset = {};
      this.listeners = new Map();
      this.value = '';
      this.hidden = false;
      this.disabled = false;
      this._text = '';
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this._text = ''; this.children = nodes; }
    addEventListener(type, handler) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(handler);
    }
    fire(type, details = {}) {
      const event = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...details };
      for (const handler of this.listeners.get(type) || []) handler(event);
      return event;
    }
    focus() { document.activeElement = this; }
  }
  const nodes = new Map(), filters = [];
  // Read IDs and filter values from the actual page so broken selector wiring
  // cannot silently be supplied by a hand-maintained fixture.
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  for (const [, tag, attributes] of html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)) {
    const id = /\bid="([^"]+)"/.exec(attributes)?.[1];
    const group = /\bdata-shortcut-group="([^"]+)"/.exec(attributes)?.[1];
    if (!id && !group) continue;
    const element = new Element(tag);
    element.hidden = /\bhidden(?:\s|$)/.test(attributes);
    if (id) nodes.set(id, element);
    if (group) { element.dataset.shortcutGroup = group; filters.push(element); }
  }
  document = {
    activeElement: null,
    querySelector(selector) {
      const node = nodes.get(selector.slice(1));
      assert.ok(node, `Controller selector exists in index.html: ${selector}`);
      return node;
    },
    querySelectorAll(selector) {
      assert.equal(selector, '[data-shortcut-group]');
      return filters;
    },
    createElement: tag => new Element(tag)
  };
  const labels = () => nodes.get('shortcut-list').children.map(card => card.children.find(node => node.tagName === 'H3').textContent);
  const printSnapshots = [];
  const windowHandlers = new Map();
  const source = readFileSync(new URL('../dist/shortcut-guide.mjs', import.meta.url), 'utf8')
    .replace(/^import \{ filterShortcuts \} from '\.\/shortcuts\.mjs';\s*/, '');
  vm.runInNewContext(source, {
    document,
    filterShortcuts,
    window: {
      addEventListener: (type, handler) => windowHandlers.set(type, handler),
      print: () => { if (printError) throw new Error('Print is unavailable'); printSnapshots.push(labels()); }
    }
  }, { filename: 'shortcut-guide.mjs' });
  return {
    nodes, filters, labels, document, printSnapshots,
    emitWindow(type) { windowHandlers.get(type)?.(); },
    chooseGroup(group) { filters.find(node => node.dataset.shortcutGroup === group).fire('click'); },
    search(value) { nodes.get('shortcut-search').value = value; nodes.get('shortcut-search').fire('input'); }
  };
}

test('guide controller wires initial results, scoped search, empty reset, and complete filtered printing', () => {
  const guide = mountGuide();
  const node = id => guide.nodes.get(id);
  assert.equal(node('shortcut-controls').hidden, false);
  assert.equal(guide.labels().length, 6);
  assert.ok(node('shortcut-status').textContent.includes(`Showing 6 of ${shortcuts.length} shortcuts`));
  assert.equal(node('more-shortcuts').hidden, false);
  assert.equal(node('clear-shortcuts').hidden, true);

  guide.chooseGroup('Page controls');
  guide.search('zoom');
  assert.deepEqual(guide.labels(), ['Zoom in', 'Zoom out', 'Reset page zoom']);
  assert.match(node('shortcut-status').textContent, /Page controls.*zoom/);
  assert.equal(node('shortcut-empty').hidden, true);
  assert.equal(node('more-shortcuts').hidden, true);

  guide.chooseGroup('Tabs');
  assert.deepEqual(guide.labels(), []);
  assert.equal(node('shortcut-empty').hidden, false);
  assert.equal(node('print-shortcuts').disabled, true);
  node('reset-shortcuts').fire('click');
  assert.equal(node('shortcut-search').value, '');
  assert.equal(guide.labels().length, 6);
  assert.equal(node('shortcut-empty').hidden, true);
  assert.equal(guide.document.activeElement, node('shortcut-search'));
  assert.deepEqual(guide.filters.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset.shortcutGroup), ['All']);

  guide.chooseGroup('Tabs');
  guide.search('ctrl');
  const tabActions = filterShortcuts('ctrl', 'Tabs').map(item => item.action);
  assert.equal(tabActions.length, 7);
  assert.equal(guide.labels().length, 6);
  assert.match(node('shortcut-status').textContent, /Showing 6 of 7 shortcuts/);
  node('print-shortcuts').fire('click');
  assert.deepEqual(guide.printSnapshots, [tabActions], 'all current matches must be rendered before native printing starts');
  assert.deepEqual(guide.labels(), tabActions);
  assert.match(node('shortcut-status').textContent, /Showing 7 of 7 shortcuts/);
});


test('expanding results moves focus to the first added shortcut and describes its state', () => {
  const guide = mountGuide();
  const more = guide.nodes.get('more-shortcuts');
  assert.equal(more.getAttribute('aria-expanded'), 'false');
  more.fire('click');
  assert.equal(guide.labels().length, shortcuts.length);
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.equal(guide.document.activeElement, guide.nodes.get('shortcut-list').children[6]);
  more.fire('click');
  assert.equal(guide.labels().length, 6);
  assert.equal(more.getAttribute('aria-expanded'), 'false');
});

test('native printing includes all current matches and restores the previous expanded state', () => {
  const guide = mountGuide();
  guide.chooseGroup('Tabs');
  guide.search('ctrl');
  const actions = filterShortcuts('ctrl', 'Tabs').map(item => item.action);
  guide.emitWindow('beforeprint');
  guide.emitWindow('beforeprint');
  assert.deepEqual(guide.labels(), actions);
  guide.emitWindow('afterprint');
  assert.equal(guide.labels().length, 6);
  assert.equal(guide.nodes.get('more-shortcuts').getAttribute('aria-expanded'), 'false');
  guide.nodes.get('more-shortcuts').fire('click');
  guide.emitWindow('beforeprint');
  guide.emitWindow('afterprint');
  assert.deepEqual(guide.labels(), actions, 'an already expanded list remains expanded');
  assert.equal(guide.document.activeElement, guide.nodes.get('shortcut-list').children[6], 'printing restores focus to the corresponding replacement card');
});

test('a blocked print dialog leaves the guide usable and reports how to print', () => {
  const guide = mountGuide({ printError: true });
  guide.nodes.get('print-shortcuts').fire('click');
  assert.equal(guide.labels().length, 6);
  assert.match(guide.nodes.get('shortcut-status').textContent, /browser’s Print command/);
});

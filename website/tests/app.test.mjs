import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function mountApp({ writeText = async () => {}, platform = 'Win32', legacyMedia = false } = {}) {
  let document;
  class Element {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.attributes = new Map();
      this.listeners = new Map();
      this.children = [];
      this.hidden = false;
      this.value = '';
      this.textContent = '';
      const classes = new Set();
      this.classList = { add: name => classes.add(name), contains: name => classes.has(name), toggle(name, force) { if (force ?? !classes.has(name)) classes.add(name); else classes.delete(name); } };
    }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    addEventListener(type, listener) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(listener); }
    fire(type, values = {}) {
      const event = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...values };
      for (const listener of this.listeners.get(type) || []) listener(event);
      return event;
    }
    contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    closest(selector) { return selector === 'a' && this.tagName === 'A' ? this : null; }
    querySelector(selector) { assert.equal(selector, 'a'); return this.children.find(child => child.tagName === 'A') || null; }
    focus() { document.activeElement = this; }
    select() { this.selected = true; }
  }
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const nodes = new Map(), elements = [], tabs = [];
  for (const [, tag, source] of html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)) {
    const element = new Element(tag);
    for (const [, key, value] of source.matchAll(/([\w-]+)="([^"]*)"/g)) element.setAttribute(key, value);
    element.hidden = /\bhidden(?:\s|$)/.test(source);
    element.value = element.getAttribute('value') || '';
    if (element.getAttribute('id')) nodes.set(element.getAttribute('id'), element);
    if (element.getAttribute('role') === 'tab') tabs.push(element);
    elements.push(element);
  }
  nodes.get('install-code').textContent = /<code id="install-code">([\s\S]*?)<\/code>/.exec(html)[1];
  const menu = elements.find(element => element.getAttribute('class') === 'menu-toggle');
  const navigation = nodes.get('site-nav');
  const navigationHTML = /<nav id="site-nav"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
  for (const [, source] of navigationHTML.matchAll(/<a\b([^>]*)>/g)) {
    const link = new Element('a');
    for (const [, key, value] of source.matchAll(/([\w-]+)="([^"]*)"/g)) link.setAttribute(key, value);
    navigation.children.push(link);
  }
  let mediaChange;
  const media = legacyMedia
    ? { addListener(listener) { mediaChange = listener; } }
    : { addEventListener(type, listener) { assert.equal(type, 'change'); mediaChange = listener; } };
  const events = new Element('document');
  document = {
    activeElement: null,
    documentElement: new Element('html'),
    querySelector(selector) {
      const result = selector === '.menu-toggle' ? menu : nodes.get(selector.slice(1));
      assert.ok(result, `App selector exists in index.html: ${selector}`);
      return result;
    },
    querySelectorAll(selector) { assert.equal(selector, '.install-tabs [role="tab"]'); return tabs; },
    getElementById: id => nodes.get(id),
    addEventListener: (...args) => events.addEventListener(...args),
    createRange: () => ({ selectNodeContents(element) { this.element = element; } })
  };
  const selection = { ranges: [], removeAllRanges() { this.ranges = []; }, addRange(range) { this.ranges.push(range); } };
  vm.runInNewContext(readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8'), {
    document,
    navigator: { platform, clipboard: { writeText } },
    window: { matchMedia: query => { assert.equal(query, '(max-width: 800px)'); return media; }, getSelection: () => selection }
  }, { filename: 'app.js' });
  return { nodes, menu, tabs, document, selection, navigation,
    resize(matches) { mediaChange({ matches }); },
    emit: (type, event) => events.fire(type, event) };
}
const settleClipboard = async () => { await Promise.resolve(); await Promise.resolve(); };

test('navigation Escape and installation arrow keys keep focus and selected panels aligned', () => {
  const app = mountApp();
  app.menu.fire('click');
  assert.equal(app.menu.getAttribute('aria-expanded'), 'true');
  app.emit('keydown', { key: 'Escape' });
  assert.equal(app.menu.getAttribute('aria-expanded'), 'false');
  assert.equal(app.document.activeElement, app.menu);
  const next = app.tabs[0].fire('keydown', { key: 'ArrowRight' });
  assert.equal(next.defaultPrevented, true);
  assert.equal(app.tabs[1].getAttribute('aria-selected'), 'true');
  assert.equal(app.document.activeElement, app.tabs[1]);
  assert.equal(app.nodes.get('panel-source').hidden, false);
  assert.equal(app.nodes.get('panel-download').hidden, true);
  app.tabs[1].fire('keydown', { key: 'Home' });
  assert.equal(app.tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(app.nodes.get('panel-download').hidden, false);
});

test('source copying uses the displayed release; denied download copying offers a focused manual link', async () => {
  const copied = [];
  const app = mountApp({ writeText: async text => copied.push(text) });
  app.tabs[1].fire('click');
  app.nodes.get('copy-code').fire('click');
  await settleClipboard();
  assert.match(copied[0], /git clone --branch v0\.4\.0 --depth 1/);
  assert.match(app.nodes.get('copy-status').textContent, /Commands copied/);
  const denied = mountApp({ writeText: async () => { throw new Error('Denied'); } });
  denied.nodes.get('copy-download').fire('click');
  await settleClipboard();
  assert.equal(denied.nodes.get('manual-download').hidden, false);
  assert.equal(denied.nodes.get('download-link').selected, true);
  assert.equal(denied.document.activeElement, denied.nodes.get('download-link'));
  assert.match(denied.nodes.get('copy-status').textContent, /Download link selected/);
});

test('a late clipboard denial after switching installation tabs cannot reveal hidden content or steal focus', async () => {
  let rejectCopy;
  const app = mountApp({ writeText: () => new Promise((_, reject) => { rejectCopy = reject; }) });
  app.nodes.get('copy-download').fire('click');
  app.tabs[1].fire('keydown', { key: 'ArrowRight' });
  app.tabs[1].fire('click');
  app.tabs[1].focus();
  rejectCopy(new Error('Permission denied later'));
  await settleClipboard();
  assert.equal(app.nodes.get('manual-download').hidden, true);
  assert.equal(app.nodes.get('copy-status').textContent, '');
  assert.equal(app.document.activeElement, app.tabs[1]);
});

test('a late clipboard success after switching installation tabs cannot announce stale instructions', async () => {
  let resolveCopy;
  const app = mountApp({ writeText: () => new Promise(resolve => { resolveCopy = resolve; }) });
  app.nodes.get('copy-download').fire('click');
  app.tabs[1].fire('click');
  resolveCopy();
  await settleClipboard();
  assert.equal(app.nodes.get('copy-status').textContent, '');
});


test('responsive breakpoint transfers focus only from navigation controls that become hidden', () => {
  const app = mountApp();
  const links = app.navigation.children;
  links[2].focus();
  app.resize(true);
  assert.equal(app.document.activeElement, app.menu, 'desktop links become a collapsed mobile menu');
  assert.equal(app.menu.getAttribute('aria-expanded'), 'false');
  app.resize(false);
  assert.equal(app.document.activeElement, links[0], 'the hidden mobile toggle hands focus to visible desktop navigation');
  app.menu.fire('click');
  links[1].focus();
  app.resize(false);
  assert.equal(app.document.activeElement, links[1], 'a link that stays visible retains its focus');
  assert.equal(app.navigation.classList.contains('open'), false);
});

test('breakpoint changes respect newer outside focus and preserve normal menu dismissal', () => {
  const app = mountApp();
  app.menu.fire('click');
  app.navigation.children[0].focus();
  const outside = app.nodes.get('copy-download');
  outside.focus();
  app.resize(true);
  assert.equal(app.document.activeElement, outside, 'a newer focus target outside the nav is not replaced');
  assert.equal(app.navigation.classList.contains('open'), false);
  app.resize(false);
  assert.equal(app.document.activeElement, outside);
  app.menu.fire('click');
  app.emit('click', { target: outside });
  assert.equal(app.menu.getAttribute('aria-expanded'), 'false');
  assert.equal(app.document.activeElement, outside, 'outside pointer dismissal does not steal focus');
  app.menu.fire('click');
  app.emit('keydown', { key: 'Escape' });
  assert.equal(app.document.activeElement, app.menu);
  assert.equal(app.menu.getAttribute('aria-expanded'), 'false');
});

test('legacy matchMedia listeners apply the same conditional focus transfer', () => {
  const app = mountApp({ legacyMedia: true });
  app.navigation.children[1].focus();
  app.resize(true);
  assert.equal(app.document.activeElement, app.menu);
  app.resize(false);
  assert.equal(app.document.activeElement, app.navigation.children[0]);
});

test('modified installation navigation keys keep browser defaults, selection, and focus', () => {
  const app = mountApp();
  app.tabs[1].fire('click');
  app.tabs[1].focus();
  for (const keys of [
    { key: 'ArrowLeft', altKey: true },
    { key: 'ArrowRight', ctrlKey: true },
    { key: 'Home', ctrlKey: true },
    { key: 'Home', metaKey: true },
    { key: 'End', altKey: true }
  ]) {
    const event = app.tabs[1].fire('keydown', keys);
    assert.equal(event.defaultPrevented, false, `${JSON.stringify(keys)} keeps its browser default`);
    assert.equal(app.tabs[1].getAttribute('aria-selected'), 'true');
    assert.equal(app.tabs[0].getAttribute('aria-selected'), 'false');
    assert.equal(app.document.activeElement, app.tabs[1]);
  }
  const plain = app.tabs[1].fire('keydown', { key: 'ArrowLeft' });
  assert.equal(plain.defaultPrevented, true);
  assert.equal(app.tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(app.document.activeElement, app.tabs[0]);
});

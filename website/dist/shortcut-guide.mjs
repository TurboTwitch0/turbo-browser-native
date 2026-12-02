import { filterShortcuts } from './shortcuts.mjs';

const search = document.querySelector('#shortcut-search');
const clear = document.querySelector('#clear-shortcuts');
const list = document.querySelector('#shortcut-list');
const status = document.querySelector('#shortcut-status');
const empty = document.querySelector('#shortcut-empty');
const print = document.querySelector('#print-shortcuts');
const more = document.querySelector('#more-shortcuts');
const filters = [...document.querySelectorAll('[data-shortcut-group]')];
let group = 'All', expanded = false, expandedBeforePrint = null, printFocus = null;

function shortcutCard(entry) {
  const item = document.createElement('li');
  item.className = 'shortcut-card';
  item.tabIndex = -1;
  item.dataset.shortcutAction = entry.action;
  const heading = document.createElement('h3');
  heading.textContent = entry.action;
  const combo = document.createElement('div');
  combo.className = 'shortcut-combo';
  combo.setAttribute('role', 'group');
  combo.setAttribute('aria-label', entry.keys.join(' plus '));
  entry.keys.forEach((key, index) => {
    if (index) {
      const separator = document.createElement('span');
      separator.textContent = '+';
      separator.setAttribute('aria-hidden', 'true');
      combo.append(separator);
    }
    const cap = document.createElement('kbd');
    cap.textContent = key;
    cap.setAttribute('aria-hidden', 'true');
    combo.append(cap);
  });
  const description = document.createElement('p');
  description.textContent = entry.detail;
  const category = document.createElement('span');
  category.className = 'shortcut-group';
  category.textContent = entry.group;
  item.append(category, heading, combo, description);
  return item;
}

function render() {
  const matches = filterShortcuts(search.value, group);
  const shown = expanded ? matches : matches.slice(0, 6);
  list.replaceChildren(...shown.map(shortcutCard));
  more.hidden = matches.length <= 6;
  more.textContent = expanded ? 'Show fewer shortcuts' : `Show all ${matches.length} shortcuts`;
  more.setAttribute('aria-expanded', String(expanded && matches.length > 6));
  empty.hidden = !!matches.length;
  clear.hidden = !search.value;
  print.disabled = !matches.length;
  status.textContent = `Showing ${shown.length} of ${matches.length} shortcuts${group === 'All' ? '' : ' · ' + group}${search.value.trim() ? ' · matching “' + search.value.trim() + '”' : ''}`;
  filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.shortcutGroup === group)));
}

search.addEventListener('input', () => { expanded = false; render(); });
search.addEventListener('keydown', event => {
  if (event.key === 'Escape' && search.value) {
    event.preventDefault();
    search.value = '';
    expanded = false;
    render();
  }
});
clear.addEventListener('click', () => {
  search.value = '';
  expanded = false;
  render();
  search.focus();
});
filters.forEach(button => button.addEventListener('click', () => {
  group = button.dataset.shortcutGroup;
  expanded = false;
  render();
}));
document.querySelector('#reset-shortcuts').addEventListener('click', () => {
  group = 'All';
  expanded = false;
  search.value = '';
  render();
  search.focus();
});
more.addEventListener('click', () => {
  expanded = !expanded;
  render();
  if (expanded) list.children[6]?.focus();
});

function preparePrint() {
  if (expandedBeforePrint === null) {
    expandedBeforePrint = expanded;
    printFocus = document.activeElement?.dataset.shortcutAction || null;
  }
  expanded = true;
  render();
}
function finishPrint() {
  if (expandedBeforePrint === null) return;
  expanded = expandedBeforePrint;
  expandedBeforePrint = null;
  render();
  if (printFocus) [...list.children].find(card => card.dataset.shortcutAction === printFocus)?.focus({ preventScroll: true });
  printFocus = null;
}
// The browser's own Print command should include every matching shortcut too.
window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', finishPrint);
print.addEventListener('click', () => {
  preparePrint();
  try { window.print(); }
  catch { finishPrint(); status.textContent = 'Printing could not open. Use your browser’s Print command to print this list.'; }
});
document.querySelector('#shortcut-controls').hidden = false;
render();

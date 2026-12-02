import test from 'node:test';
import assert from 'node:assert/strict';
import { shortcuts, shortcutGroups, filterShortcuts } from '../dist/shortcuts.mjs';

test('reference entries have unique actions and supported groups', () => {
  assert.equal(new Set(shortcuts.map(item => item.action)).size, shortcuts.length);
  for (const item of shortcuts) {
    assert.ok(shortcutGroups.includes(item.group));
    assert.ok(item.action && item.detail && item.keys.length);
  }
});
test('search handles key combinations, key names, and common action terms', () => {
  assert.deepEqual(filterShortcuts('Ctrl+T').map(item => item.action), ['Open a new tab']);
  assert.deepEqual(filterShortcuts('Ctrl+Tab').map(item => item.action), ['Go to the next tab']);
  assert.deepEqual(filterShortcuts('Ctrl+Shift+Tab').map(item => item.action), ['Go to the previous tab']);
  assert.deepEqual(filterShortcuts('Ctrl+=').map(item => item.action), ['Zoom in']);
  assert.deepEqual(filterShortcuts('Ctrl+Shift+T').map(item => item.action), ['Reopen a closed tab']);
  assert.deepEqual(filterShortcuts('control f').map(item => item.action), ['Find in the page']);
  assert.deepEqual(filterShortcuts('CTRL++').map(item => item.action), ['Zoom in']);
  assert.deepEqual(filterShortcuts('Ctrl+-').map(item => item.action), ['Zoom out']);
  assert.deepEqual(filterShortcuts('Alt+ArrowLeft').map(item => item.action), ['Go back']);
  assert.deepEqual(filterShortcuts('Alt+Shift+ArrowLeft').map(item => item.action), ['Move a focused tab left']);
  assert.deepEqual(filterShortcuts('Alt+Shift+ArrowRight').map(item => item.action), ['Move a focused tab right']);
  assert.deepEqual(filterShortcuts('Alt+Home').map(item => item.action), ['Open the new tab page']);
  assert.deepEqual(filterShortcuts('escape').map(item => item.action), ['Stop and dismiss']);
  assert.deepEqual(filterShortcuts('bookmark current').map(item => item.action), ['Bookmark the current page']);
  assert.equal(filterShortcuts('nothing matches this phrase').length, 0);
  assert.equal(filterShortcuts('ctrl').length, shortcuts.filter(item => item.keys.includes('Ctrl')).length);
});
test('category and query intersect; blank query restores that category only', () => {
  const page = filterShortcuts('zoom', 'Page controls');
  assert.equal(page.length, 3);
  assert.ok(page.every(item => item.group === 'Page controls'));
  assert.equal(filterShortcuts('zoom', 'Tabs').length, 0);
  assert.equal(filterShortcuts('  ', 'All').length, shortcuts.length);
  assert.deepEqual(filterShortcuts('', 'Tabs'), shortcuts.filter(item => item.group === 'Tabs'));
  assert.equal(filterShortcuts('', 'Missing group').length, 0);
});

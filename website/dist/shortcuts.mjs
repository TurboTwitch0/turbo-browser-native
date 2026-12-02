// Reference verified against the v0.4.0 desktop/main.cjs shortcut bindings.
export const shortcutGroups = ['All', 'Tabs', 'Navigation', 'Saved pages', 'Page controls'];
export const shortcuts = [
  { action:'Open a new tab', group:'Tabs', keys:['Ctrl','T'], detail:'Start a new regular browsing tab.', terms:'create normal' },
  { action:'Close the current tab', group:'Tabs', keys:['Ctrl','W'], detail:'Close the tab you are viewing.', terms:'remove' },
  { action:'Reopen a closed tab', group:'Tabs', keys:['Ctrl','Shift','T'], detail:'Bring back the last closed regular tab.', terms:'undo restore' },
  { action:'Open a device-private tab', group:'Tabs', keys:['Ctrl','Shift','N'], detail:'Use a temporary session without saved app history.', terms:'incognito privacy' },
  { action:'Go to the next tab', group:'Tabs', keys:['Ctrl','Tab'], detail:'Move forward through your open tabs.', terms:'switch cycle' },
  { action:'Go to the previous tab', group:'Tabs', keys:['Ctrl','Shift','Tab'], detail:'Move backward through your open tabs.', terms:'switch cycle' },
  { action:'Go to the last tab', group:'Tabs', keys:['Ctrl','9'], detail:'Select the last tab in your tab strip.', terms:'switch end' },
  { action:'Move a focused tab left', group:'Tabs', keys:['Alt','Shift','←'], detail:'Focus the tab itself, then move it left within its pinned or regular group.', terms:'reorder arrange position' },
  { action:'Move a focused tab right', group:'Tabs', keys:['Alt','Shift','→'], detail:'Focus the tab itself, then move it right within its pinned or regular group.', terms:'reorder arrange position' },
  { action:'Focus the address bar', group:'Navigation', keys:['Ctrl','L'], detail:'Type a website address or a search.', terms:'url location search' },
  { action:'Go back', group:'Navigation', keys:['Alt','←'], detail:'Return to the previous page in this tab.', terms:'left arrow navigation history' },
  { action:'Go forward', group:'Navigation', keys:['Alt','→'], detail:'Move forward through this tab’s page history.', terms:'right arrow navigation' },
  { action:'Open the new tab page', group:'Navigation', keys:['Alt','Home'], detail:'Show the local TurboBrowser home page in the current tab.', terms:'start home' },
  { action:'Reload the page', group:'Navigation', keys:['Ctrl','R'], detail:'Load the current page again.', terms:'refresh f5' },
  { action:'Bookmark the current page', group:'Saved pages', keys:['Ctrl','D'], detail:'Add or remove the current page’s bookmark.', terms:'save favorite favourite toggle' },
  { action:'Open bookmarks', group:'Saved pages', keys:['Ctrl','B'], detail:'Show or hide your bookmarks panel.', terms:'favorites favourites saved' },
  { action:'Open browsing history', group:'Saved pages', keys:['Ctrl','H'], detail:'Find recent pages from regular browsing.', terms:'recent visited' },
  { action:'Open downloads', group:'Saved pages', keys:['Ctrl','J'], detail:'View the downloads panel.', terms:'files transfer' },
  { action:'Find in the page', group:'Page controls', keys:['Ctrl','F'], detail:'Search for words on the current page.', terms:'text search locate' },
  { action:'Zoom in', group:'Page controls', keys:['Ctrl','+'], detail:'Make the page larger. Ctrl with = also works.', terms:'plus equal bigger increase magnify' },
  { action:'Zoom out', group:'Page controls', keys:['Ctrl','−'], detail:'Make the page smaller.', terms:'minus smaller decrease' },
  { action:'Reset page zoom', group:'Page controls', keys:['Ctrl','0'], detail:'Return the page to its default zoom level.', terms:'size normal hundred percent 100' },
  { action:'Toggle full screen', group:'Page controls', keys:['F11'], detail:'Enter or leave full-screen browsing.', terms:'fullscreen window display' },
  { action:'Stop and dismiss', group:'Page controls', keys:['Esc'], detail:'Stop loading, close panels and page find, or leave full screen.', terms:'escape cancel exit' }
];

function words(value) {
  return value.toLowerCase()
    .replace(/\bcontrol\b/g, 'ctrl').replace(/\bescape\b/g, 'esc')
    .replace(/arrowleft|←/g, ' left ').replace(/arrowright|→/g, ' right ')
    .replace(/\+\s*\+/g, ' plus ').replace(/\+\s*[-−]/g, ' minus ').replace(/\+\s*=/g, ' equal ')
    .replace(/^\s*\+\s*$/, 'plus').replace(/^\s*[-−]\s*$/, 'minus').replace(/^\s*=\s*$/, 'equal')
    .split(/[^a-z0-9]+/).filter(Boolean);
}

export function filterShortcuts(query = '', group = 'All', entries = shortcuts) {
  const terms = words(query.trim());
  const keyQuery = /^(ctrl|alt|shift)$/.test(terms[0]) && terms.every(term => /^(ctrl|alt|shift|tab|esc|plus|minus|equal|left|right|[a-z0-9]|f[0-9]{1,2})$/.test(term));
  return entries.filter(entry => {
    if (group !== 'All' && entry.group !== group) return false;
    if (keyQuery) {
      const keys = words(entry.keys.map(key => key === '+' ? 'plus' : key === '−' ? 'minus' : key).join(' '));
      const wanted = terms.map(term => term === 'equal' ? 'plus' : term);
      const modifiersOnly = wanted.every(term => ['ctrl', 'alt', 'shift'].includes(term));
      return wanted.every(term => keys.includes(term)) && (modifiersOnly || keys.length === wanted.length);
    }
    const tokens = words([entry.action, entry.group, ...entry.keys, entry.detail, entry.terms].join(' '));
    return terms.every(term => tokens.some(token => term.length === 1 ? token === term : token.includes(term)));
  });
}

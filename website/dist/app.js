'use strict';

document.documentElement.classList.add('js');

const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#site-nav');
function setMenu(open) {
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  navigation.classList.toggle('open', open);
}
menuToggle.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
navigation.addEventListener('click', event => {
  if (event.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navigation.classList.contains('open')) {
    setMenu(false);
    menuToggle.focus();
  }
});
function closeMenuOutside(event) {
  if (!navigation.contains(event.target) && !menuToggle.contains(event.target)) setMenu(false);
}
document.addEventListener('click', closeMenuOutside);
document.addEventListener('focusin', closeMenuOutside);
const mobileNavigation = window.matchMedia('(max-width: 800px)');
const resetNavigation = event => {
  const focused = document.activeElement;
  setMenu(false);
  // Move focus only when the breakpoint hides the control currently using it.
  if (event.matches && navigation.contains(focused)) menuToggle.focus();
  else if (!event.matches && focused === menuToggle) navigation.querySelector('a')?.focus();
};
if (mobileNavigation.addEventListener) mobileNavigation.addEventListener('change', resetNavigation);
else if (mobileNavigation.addListener) mobileNavigation.addListener(resetNavigation);

const installTabs = Array.from(document.querySelectorAll('.install-tabs [role="tab"]'));
const copyStatus = document.querySelector('#copy-status');
let copyRequest = 0;
function selectTab(selected) {
  // A permission prompt may settle after the visitor switches installation tabs.
  copyRequest++;
  installTabs.forEach(tab => {
    const active = selected === tab;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
  });
  copyStatus.textContent = '';
}
installTabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let next;
    if (event.key === 'ArrowRight') next = installTabs[(index + 1) % installTabs.length];
    if (event.key === 'ArrowLeft') next = installTabs[(index - 1 + installTabs.length) % installTabs.length];
    if (event.key === 'Home') next = installTabs[0];
    if (event.key === 'End') next = installTabs[installTabs.length - 1];
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    next.focus();
  });
});

const platform = navigator.userAgentData?.platform || navigator.platform || '';
const copyShortcut = /Mac|iPhone|iPad/i.test(platform) ? '⌘C' : 'Ctrl+C';
const deviceNote = document.querySelector('#device-note');
if (platform && !/Win/i.test(platform)) {
  deviceNote.hidden = false;
  deviceNote.textContent = 'This download is for Windows x64. On another device? Copy the download link in Get started for your Windows PC.';
}

async function copyText(text, success, fallback) {
  const request = ++copyRequest;
  copyStatus.textContent = 'Copying…';
  try {
    await navigator.clipboard.writeText(text);
    if (request !== copyRequest) return;
    copyStatus.textContent = success;
  } catch {
    if (request !== copyRequest) return;
    fallback();
  }
}

document.querySelector('#copy-code').addEventListener('click', () => {
  const code = document.querySelector('#install-code');
  copyText(code.textContent, 'Commands copied. Paste them into your terminal.', () => {
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      copyStatus.textContent = `Commands selected. Press ${copyShortcut} to copy them.`;
    } else {
      copyStatus.textContent = 'Copy the commands from the terminal box above.';
    }
  });
});

document.querySelector('#copy-download').addEventListener('click', () => {
  const link = document.querySelector('#download-link');
  copyText(link.value, 'Download link copied. Open it on your Windows PC.', () => {
    document.querySelector('#manual-download').hidden = false;
    link.focus();
    link.select();
    copyStatus.textContent = `Download link selected. Press ${copyShortcut} to copy it, or use your device’s Copy action.`;
  });
});

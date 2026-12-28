import { browser } from 'wxt/browser';
import { addCustom, clearCustom, clearReactions, CUSTOM_KEY, customId, loadCustom, MAX_INPUT_BYTES, MAX_SIDE, MAX_SOURCE_SIDE, nameOfId, removeCustom, sniff, type Custom } from '../../core/custom';
import type { Area } from '../../core/ledger';
import { imageSize } from '../../core/image-size';
import { clearPrefs, dropPref, loadPrefs, PREFS_KEY } from '../../core/prefs';

const area = browser.storage.local as unknown as Area;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const say = (t: string) => { $('msg').textContent = t; };
const box = $('confirm');
const main = box.parentElement!;

// The one confirm block sits under whichever button asked.
let pending: (() => Promise<string>) | null = null;
let asker: HTMLButtonElement;
const ask = (button: HTMLButtonElement, text: string, yes: string, run: () => Promise<string>) => {
  asker = button;
  pending = run;
  button.parentElement!.append(box);
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
  box.hidden = false;
  $('confirm-no').focus();
};
const close = () => { pending = null; box.hidden = true; main.append(box); };
const keep = () => { close(); asker.focus(); };
$('confirm-no').onclick = keep;
box.onkeydown = (e) => { if (e.key === 'Escape') keep(); };
$('confirm-yes').onclick = async () => {
  const run = pending;
  if (!run) return;
  close();
  let result: string;
  try { result = await run(); } catch { result = 'Your browser would not save this. Free some space, then try again.'; }
  await render();
  say(result);
  $('msg').focus();
};

function item(name: string, url: string) {
  const li = document.createElement('li');
  li.dataset.name = name;
  const img = Object.assign(document.createElement('img'), { src: url, alt: name });
  const label = Object.assign(document.createElement('code'), { textContent: `:${name}:` });
  const del = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: 'Delete', ariaLabel: `Delete ${name}` });
  del.onclick = () => ask(del, `Delete :${name}:? Chats then show its name instead.`, 'Delete', async () => { await removeCustom(area, name); return `Deleted :${name}:.`; });
  li.append(img, label, del);
  return li;
}

async function renderList() {
  const c = await loadCustom(area);
  const names = Object.keys(c).sort();
  // An open question inside the list survives the redraw, unless its emoji is gone.
  const asked = $('list').contains(box) ? box.parentElement!.dataset.name : undefined;
  const focused = document.activeElement as HTMLElement | null;
  const refocus = box.contains(focused);
  if (asked !== undefined) main.append(box);
  $('list').replaceChildren(...(names.length ? names.map((n) => item(n, c[n]!)) : [Object.assign(document.createElement('li'), { className: 'none', textContent: 'No custom emoji yet.' })]));
  $('clear-packs').hidden = !names.length;
  if (asked === undefined) return;
  const li = [...$('list').children].find((e) => (e as HTMLElement).dataset.name === asked);
  if (!li) return close();
  asker = li.querySelector('button')!;
  li.append(box);
  if (refocus) focused!.focus();
}

function show(dd: HTMLElement, ids: string[], custom: Custom) {
  dd.classList.toggle('none', !ids.length);
  dd.replaceChildren(...(ids.length ? ids.map((id) => {
    const name = nameOfId(id);
    if (name === null) return id;
    const url = custom[name];
    return url ? Object.assign(document.createElement('img'), { src: url, alt: name }) : `:${name}:`;
  }) : ['None yet.']));
}

async function renderPrefs() {
  const [p, c] = await Promise.all([loadPrefs(area), loadCustom(area)]);
  show($('favs'), p.favs, c);
  show($('recents'), p.recents, c);
  $('clear-prefs').hidden = !p.favs.length && !p.recents.length;
}

const render = async () => { await renderList(); await renderPrefs(); };

// Redraw through a canvas: only pixels survive (no metadata, no active content); a GIF yields its first frame.
async function reencode(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k));
  cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return cv.toDataURL('image/png');
}

$<HTMLFormElement>('add').onsubmit = async (e) => {
  e.preventDefault();
  const file = $<HTMLInputElement>('file').files?.[0];
  if (!file) return say('Choose a picture first.');
  if (file.size > MAX_INPUT_BYTES) return say('Rejected: the image is larger than 256 KB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  // The declared type only picks the wording; the bytes alone decide what is accepted.
  if (!type) return say(/^image\/(png|jpeg|gif|webp)$/.test(file.type) ? 'Rejected: the file content is not a PNG, JPEG, GIF or WebP image.' : 'Rejected: only PNG, JPEG, GIF and WebP images are accepted.');
  const size = imageSize(bytes);
  if (!size) return say('Rejected: the image could not be decoded.');
  if (Math.max(size.w, size.h) > MAX_SOURCE_SIDE) return say('Rejected: the image is larger than 2048 pixels on a side.');
  let url: string;
  try { url = await reencode(file); } catch { return say('Rejected: the image could not be decoded.'); }
  const err = await addCustom(area, $<HTMLInputElement>('name').value.trim(), url);
  if (err) return say(`Rejected: ${err}`);
  say(type === 'gif' ? 'Imported. Only the first frame of the GIF was kept.' : 'Imported.');
  (e.target as HTMLFormElement).reset();
  await render();
};

$<HTMLButtonElement>('clear-packs').onclick = () => ask($('clear-packs'), 'Delete all custom emoji? Chats then show their names instead.', 'Delete all', async () => {
  for (const name of Object.keys(await loadCustom(area))) await dropPref(area, customId(name));
  await clearCustom(area);
  return 'Custom packs cleared.';
});
$<HTMLButtonElement>('clear-prefs').onclick = () => ask($('clear-prefs'), 'Clear all favourites and recents?', 'Clear them', async () => {
  await clearPrefs(area);
  return 'Favourites and recents cleared.';
});
$<HTMLButtonElement>('clear-react').onclick = () => ask($('clear-react'), 'Clear every badge on this device? The messages stay in your chats.', 'Clear reactions', async () => {
  const n = await clearReactions(area);
  return n ? `Cleared ${n} reaction${n === 1 ? '' : 's'} on this device. The messages are still in your chats.` : 'There were no reactions to clear.';
});

// Changes made in chat tabs or another settings tab show up here.
browser.storage.onChanged.addListener((changes, where) => {
  if (where !== 'local') return;
  if (CUSTOM_KEY in changes) void render();
  else if (PREFS_KEY in changes) void renderPrefs();
});
void render();

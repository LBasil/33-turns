const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } },
};
const names = { own: 'collection', wish: 'wishlist' };

let items = new Map();
let owner = false; // vrai si le code enregistré est le bon
let problem = '';
let ready = false;
let tab = location.hash === '#wishlist' ? 'wish' : 'own';
let editing = null;
let query = null;
let found = [];

/* ---------- API et sauvegarde ---------- */

async function api(path, options = {}) {
  let r;
  try {
    r = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', 'X-Code': encodeURIComponent(store.get('33-turns-code') || '') },
    });
  } catch {
    throw new Error('Pas de connexion. Réessaie.');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Le serveur ne répond pas.'), { status: r.status });
  return data;
}

const upload = async (list) => {
  for (let i = 0; i < list.length; i += 100) {
    await api('/api/vinyls', { method: 'PUT', body: JSON.stringify(list.slice(i, i + 100)) });
  }
};

// Enregistre d'abord, affiche ensuite : l'écran ne montre que ce qui est sauvé.
async function commit(change, next) {
  try {
    await change();
    const copy = new Map(items);
    next(copy);
    items = copy;
    render();
    return true;
  } catch (e) {
    toast(e.message);
    if (e.status === 401) $('login').showModal();
    return false;
  }
}
const save = (list) => commit(() => upload(list), (m) => list.forEach((i) => m.set(i.id, i)));
const remove = (id) => commit(
  () => api(`/api/vinyls?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  (m) => m.delete(id),
);

async function boot() {
  try {
    const data = await api('/api/vinyls');
    items = new Map(data.items.map((i) => [i.id, i]));
    owner = data.owner;
    ready = true;
    problem = '';
  } catch (e) {
    problem = e.message;
  }
  if (!owner && tab === 'search') tab = 'own';
  render();
}

/* ---------- Affichage ---------- */

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function cover(item) {
  const fallback = () => el('span', { textContent: item.title });
  if (!/^https:\/\//.test(item.cover || '')) return fallback();
  const img = el('img', { src: item.cover, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
  img.onerror = () => img.replaceWith(fallback());
  return img;
}

const info = (i) => [i.year, i.country, i.label, i.catno, i.format].filter(Boolean).join(' · ');

function card(item, inSearch) {
  const mine = items.get(item.id);
  const face = el('button', { type: 'button' },
    el('div', { className: 'sleeve' }, cover(item)),
    el('h3', { textContent: item.title }),
    el('p', { textContent: [item.artist, item.year].filter(Boolean).join(', ') }));
  face.onclick = () => openDetail(mine || item, !mine);
  const node = el('article', { className: 'card' }, face);
  const action = (text, list, quiet) => {
    const b = el('button', { type: 'button', className: quiet ? 'btn quiet' : 'btn', textContent: text });
    b.onclick = async () => {
      b.disabled = true;
      const base = mine || item;
      if (await save([{ ...base, list, added: Date.now() }])) toast(`« ${item.title} » est dans ta ${names[list]}.`);
      else b.disabled = false;
    };
    return b;
  };
  if (inSearch) {
    if (item.format) face.append(el('p', { textContent: [item.country, item.format].filter(Boolean).join(' · ') }));
    if (mine) node.append(el('p', {}, el('strong', { textContent: `Déjà dans ta ${names[mine.list]}` })));
    const row = el('div', { className: 'row' });
    if (mine?.list !== 'own') row.append(action('Je l’ai', 'own'));
    if (!mine) row.append(action('Je le veux', 'wish', true));
    node.append(row);
  } else if (owner && item.list === 'wish') {
    node.append(el('div', { className: 'row' }, action('Je l’ai eu !', 'own')));
  }
  return node;
}

const fold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function render() {
  const all = [...items.values()];
  const own = all.filter((i) => i.list === 'own').length;
  const wish = all.length - own;
  $('count').textContent = all.length
    ? `${own} ${own > 1 ? 'vinyles' : 'vinyle'} dans la collection, ${wish} dans la wishlist.`
    : 'Une collection de vinyles.';
  $('auth').textContent = owner ? 'Se déconnecter' : 'Modifier la collection';
  $('import').hidden = !owner;
  document.querySelector('nav [data-tab=search]').hidden = !owner;
  $('random').hidden = !own;
  document.querySelectorAll('[data-tab]').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('shelf').hidden = tab === 'search';
  $('search').hidden = tab !== 'search';
  if (tab === 'search') { $('results').replaceChildren(...found.map((i) => card(i, true))); return; }

  const words = fold($('filter').value).split(/\s+/).filter(Boolean);
  const sort = $('sort').value;
  const inTab = all.filter((i) => i.list === tab);
  const list = inTab
    .filter((i) => { const t = fold([i.artist, i.title, i.label, i.year, i.note].join(' ')); return words.every((w) => t.includes(w)); })
    .sort((a, b) => sort === 'added' ? b.added - a.added
      : sort === 'year' ? (Number(a.year) || 9999) - (Number(b.year) || 9999)
      : (a[sort] || '').localeCompare(b[sort] || '', 'fr') || (Number(a.year) || 0) - (Number(b.year) || 0));
  $('shelf-grid').replaceChildren(...list.map((i) => card(i)));
  $('empty').hidden = list.length > 0;
  document.querySelector('[data-go]').hidden = !owner;
  const [title, text] = problem ? ['Impossible de charger les vinyles', problem]
    : !ready ? ['Chargement…', 'On sort les bacs.']
    : inTab.length ? ['Rien ne correspond', 'Essaie un autre mot dans le filtre.']
    : !owner ? ['Rien ici pour le moment', 'Les vinyles apparaîtront ici dès qu’ils seront ajoutés.']
    : tab === 'own' ? ['Le bac est vide', 'Cherche ton premier vinyle et touche « Je l’ai ».']
    : ['Pas encore d’envies', 'Cherche un album et touche « Je le veux ».'];
  $('empty').querySelector('h2').textContent = title;
  $('empty').querySelector('p').textContent = text;
}

let toastTimer;
function toast(text, undo) {
  const [span, button] = $('toast').children;
  span.textContent = text;
  button.hidden = !undo;
  button.onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 8000 : 4000);
}

function go(name) {
  tab = name;
  history.replaceState(null, '', name === 'wish' ? '#wishlist' : location.pathname);
  render();
}

/* ---------- Recherche ---------- */

async function search(page) {
  const mine = query = { ...query, page };
  $('status').textContent = 'Recherche…';
  $('more').hidden = true;
  if (page === 1) { found = []; render(); }
  try {
    const data = await api(`/api/search?${new URLSearchParams(mine)}`);
    if (query !== mine) return; // une recherche plus récente est partie
    const seen = new Set(found.map((i) => i.id));
    found.push(...data.items.filter((i) => !seen.has(i.id)));
    $('status').textContent = data.total
      ? `${data.total.toLocaleString('fr')} ${data.total > 1 ? 'résultats' : 'résultat'}`
      : /^\d{8,14}$/.test(mine.q) ? `Code ${mine.q} introuvable sur Discogs. Cherche plutôt par titre ou n° de catalogue.`
        : 'Aucun résultat. Essaie « Tous les pressages » ou un autre mot.';
    $('more').hidden = !data.more;
    render();
  } catch (e) {
    if (query !== mine) return;
    $('status').textContent = e.message;
    if (e.status === 401) $('login').showModal();
  }
}

/* ---------- Fiche ---------- */

function openDetail(item, isNew) {
  editing = item;
  const manual = item.id.startsWith('manual-');
  $('d-cover').replaceChildren(cover(item));
  $('d-cover').hidden = manual && isNew;
  $('d-title').textContent = manual && isNew ? 'Ajouter à la main' : item.title;
  $('d-info').textContent = [item.artist, info(item)].filter(Boolean).join(' · ');
  $('detail').classList.toggle('readonly', !owner);
  $('d-read').textContent = owner ? '' : [item.state && `État : ${item.state}`, item.note].filter(Boolean).join(' – ');
  $('d-manual').hidden = !manual;
  $('d-artist').value = item.artist;
  $('d-name').value = item.title;
  $('d-year').value = item.year;
  // Un champ obligatoire caché bloquerait l'envoi du formulaire.
  $('d-name').disabled = !manual;
  $('d-list').value = item.list || 'own';
  $('d-state').value = item.state || '';
  $('d-note').value = item.note || '';
  $('d-del').hidden = isNew;
  $('d-save').textContent = isNew ? 'Ajouter' : 'Enregistrer';
  $('d-link').hidden = !/^https:\/\/www\.discogs\.com\//.test(item.url || '');
  $('d-link').href = item.url || '#';
  $('detail').returnValue = '';
  $('detail').showModal();
}

$('detail').querySelector('form').onsubmit = async (e) => {
  const action = e.submitter?.value;
  if (action === 'cancel') return;
  e.preventDefault();
  if (!owner) return;
  const old = editing;
  if (action === 'delete') {
    if (await remove(old.id)) { $('detail').close(); toast(`« ${old.title} » supprimé.`, () => save([old])); }
    return;
  }
  const next = { ...old, list: $('d-list').value, state: $('d-state').value, note: $('d-note').value.trim(), added: old.added || Date.now() };
  if (old.id.startsWith('manual-')) {
    next.artist = $('d-artist').value.trim();
    next.title = $('d-name').value.trim();
    next.year = $('d-year').value.trim();
    if (!next.title) return;
  }
  $('d-save').disabled = true;
  if (await save([next])) { $('detail').close(); toast('Enregistré.'); }
  $('d-save').disabled = false;
};

/* ---------- Tirage au sort ---------- */

let deck = []; // chaque vinyle sort une fois avant qu'un disque revienne

function pick() {
  const own = [...items.values()].filter((i) => i.list === 'own');
  const last = deck.last;
  deck = Object.assign(deck.filter((id) => items.get(id)?.list === 'own'), { last });
  if (!deck.length) {
    deck = Object.assign(own.map((i) => i.id).filter((id) => id !== last || own.length === 1), { last });
  }
  const [id] = deck.splice(Math.floor(Math.random() * deck.length), 1);
  deck.last = id;
  const item = items.get(id);
  $('p-cover').replaceChildren(cover(item));
  $('p-title').textContent = item.title;
  $('p-info').textContent = [item.artist, item.year].filter(Boolean).join(', ');
  $('p-again').hidden = own.length < 2;
  $('pick').classList.remove('swap');
  void $('pick').offsetWidth; // relance l'animation
  $('pick').classList.add('swap');
}

/* ---------- Scanner ---------- */

let stream = null;
let scanId = 0;
let reader = null;

// Le lecteur (1 Mo) n'est chargé qu'au premier scan.
function loadReader() {
  reader ??= new Promise((resolve, reject) => {
    const script = el('script', { src: 'vendor/zxing-reader.js' });
    script.onload = () => {
      window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: (name) => `/vendor/${name}` } });
      resolve(window.ZXingWASM);
    };
    script.onerror = () => { reader = null; script.remove(); reject(new Error('Le lecteur n’a pas pu se charger. Réessaie.')); };
    document.head.append(script);
  });
  return reader;
}

async function decode(source, width, height) {
  const zxing = await loadReader();
  const scale = Math.min(1, 1600 / Math.max(width, height));
  const canvas = el('canvas', { width: Math.round(width * scale), height: Math.round(height * scale) });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const [hit] = await zxing.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
    formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1,
  });
  return hit?.text.replace(/\D/g, '') || '';
}

async function startScan() {
  const id = ++scanId;
  $('s-status').textContent = 'Ouverture de l’appareil photo…';
  $('scanner').showModal();
  try {
    if (!navigator.mediaDevices) throw new Error('no camera');
    const cam = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    if (id !== scanId) return cam.getTracks().forEach((t) => t.stop()); // fermé entre-temps
    stream = cam;
    $('video').srcObject = cam;
    await $('video').play();
  } catch {
    if (id === scanId) $('s-status').textContent = 'Appareil photo indisponible. Autorise-le dans le navigateur, ou prends une photo.';
    return;
  }
  $('s-status').textContent = 'Place le code-barres dans le cadre.';
  try {
    let previous = '';
    while (id === scanId) {
      const video = $('video');
      const code = video.videoWidth ? await decode(video, video.videoWidth, video.videoHeight) : '';
      if (id !== scanId) return;
      if (code && code === previous) return scanned(code); // lu deux fois de suite : fiable
      previous = code || previous;
      await new Promise((r) => { setTimeout(r, 120); });
    }
  } catch (e) {
    if (id === scanId) $('s-status').textContent = e.message;
  }
}

function stopScan() {
  scanId++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('video').srcObject = null;
}

async function scanPhoto() {
  const file = $('s-file').files[0];
  $('s-file').value = '';
  if (!file) return;
  $('s-status').textContent = 'Lecture de la photo…';
  try {
    const image = await createImageBitmap(file);
    const code = await decode(image, image.width, image.height);
    if (!$('scanner').open) return;
    if (code) scanned(code);
    else $('s-status').textContent = 'Pas de code-barres lisible. Rapproche-toi et évite les reflets.';
  } catch {
    $('s-status').textContent = 'Cette photo n’a pas pu être lue.';
  }
}

function scanned(code) {
  $('scanner').close();
  navigator.vibrate?.(80);
  $('q').value = code;
  query = { q: code, type: 'release' };
  search(1);
}

/* ---------- Événements ---------- */

document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => go(b.dataset.tab); });
document.querySelector('[data-go]').onclick = () => go('search');
$('filter').oninput = render;
$('sort').value = store.get('33-turns-sort') || 'added';
if (!$('sort').value) $('sort').value = 'added';
$('sort').onchange = () => { store.set('33-turns-sort', $('sort').value); render(); };
$('search-form').onsubmit = (e) => {
  e.preventDefault();
  const q = $('q').value.trim();
  if (!q) return;
  query = { q, type: $('type').value };
  search(1);
};
$('type').onchange = () => { if ($('type').value !== 'catno' && $('q').value.trim()) $('search-form').requestSubmit(); };
$('more').onclick = () => search(query.page + 1);
$('manual').onclick = () => openDetail({ id: `manual-${Date.now()}`, artist: '', title: $('q').value.trim(), year: '' }, true);
$('random').onclick = () => { pick(); $('pick').showModal(); };
$('p-again').onclick = pick;
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
$('scan').onclick = startScan;
$('scanner').onclose = stopScan;
$('s-photo').onclick = () => $('s-file').click();
$('s-file').onchange = scanPhoto;
$('copy').onclick = async () => {
  const link = `${location.origin}/#wishlist`;
  try { await navigator.clipboard.writeText(link); toast('Lien copié.'); } catch { toast(link); }
};
$('export').onclick = () => {
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify([...items.values()], null, 2)], { type: 'application/json' })), download: '33-turns-sauvegarde.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  let list;
  try {
    list = JSON.parse(await file.text());
    if (!Array.isArray(list) || !list.every((i) => i && typeof i.id === 'string' && typeof i.title === 'string' && names[i.list])) throw 0;
  } catch { return toast('Ce fichier n’est pas une sauvegarde de 33 Turns.'); }
  if (list.length && await save(list)) toast(`${list.length} vinyles restaurés.`);
};
$('auth').onclick = () => {
  if (!owner) return $('login').showModal();
  store.set('33-turns-code', '');
  boot();
};
$('l-close').onclick = () => $('login').close();
$('login-form').onsubmit = async (e) => {
  e.preventDefault();
  store.set('33-turns-code', $('code').value);
  await boot();
  $('l-error').textContent = owner ? '' : problem || 'Code incorrect.';
  if (owner) { $('code').value = ''; $('login').close(); }
};
window.onhashchange = () => { if (location.hash === '#wishlist') { tab = 'wish'; render(); } };

render();
boot();

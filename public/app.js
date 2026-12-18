const $ = (id) => document.getElementById(id);
let state = { bucket: null, path: '' };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtSize = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB');
const fmtDate = (d) => new Date(d).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
const ICONS = { pdf: ['PDF', 'bg-rose-100 text-rose-600'], docx: ['DOC', 'bg-blue-100 text-blue-600'], xlsx: ['XLS', 'bg-emerald-100 text-emerald-600'],
  jpg: ['JPG', 'bg-amber-100 text-amber-600'], jpeg: ['JPG', 'bg-amber-100 text-amber-600'], png: ['PNG', 'bg-amber-100 text-amber-600'], pptx: ['PPT', 'bg-orange-100 text-orange-600'] };
const badge = (n) => {
  const [t, c] = ICONS[n.split('.').pop().toLowerCase()] || ['FILE', 'bg-slate-100 text-slate-600'];
  return `<span class="shrink-0 grid place-items-center w-10 h-10 rounded-lg text-[11px] font-bold ${c}">${t}</span>`;
};
const folderBadge = '<span class="shrink-0 grid place-items-center w-10 h-10 rounded-lg bg-indigo-100 text-lg">📁</span>';

const BTN = 'px-2.5 py-1 rounded-lg text-xs font-medium transition';
const A_OPEN = BTN + ' text-indigo-600 hover:bg-indigo-50';
const A_DEL = BTN + ' text-rose-600 hover:bg-rose-50';

function toast(msg, err) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] rounded-xl px-4 py-2.5 text-sm text-white shadow-lg ' + (err ? 'bg-rose-600' : 'bg-slate-900');
  t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3200);
}

async function api(url, opts) {
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Permintaan gagal');
  return data;
}
const post = (url, body) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fileUrl = (b, p, dl) => `/api/buckets/${encodeURIComponent(b)}/file?path=${encodeURIComponent(p)}${dl ? '&download=1' : ''}`;

// ---------- Dialog ----------
function dialog({ title, msg = '', input = false, value = '', ok = 'OK', danger = false }) {
  return new Promise((resolve) => {
    const d = $('dlg');
    $('dlgTitle').textContent = title;
    $('dlgMsg').textContent = msg;
    const inp = $('dlgInput');
    inp.hidden = !input; inp.value = value;
    const okBtn = $('dlgOk');
    okBtn.textContent = ok;
    okBtn.className = 'px-4 py-2 rounded-xl text-white text-sm font-medium ' + (danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700');
    d.onclose = () => resolve(d.returnValue === 'ok' ? (input ? inp.value.trim() : true) : null);
    d.returnValue = '';
    d.showModal();
    if (input) { inp.focus(); inp.select(); }
  });
}

// ---------- Navigasi / tampilan ----------
function show(view) {
  $('viewEmpty').hidden = view !== 'empty';
  $('viewBucket').hidden = view !== 'bucket';
  $('viewSearch').hidden = view !== 'search';
}
const openMenu = () => { $('side').classList.remove('-translate-x-full'); $('overlay').classList.remove('hidden'); };
const closeMenu = () => { $('side').classList.add('-translate-x-full'); $('overlay').classList.add('hidden'); };
$('btnMenu').onclick = openMenu;
$('btnOpenMenu2').onclick = openMenu;
$('overlay').onclick = closeMenu;

// ---------- Bucket ----------
async function loadBuckets() {
  const list = await api('/api/buckets');
  $('bucketList').innerHTML = list.map((b) => {
    const active = b.name === state.bucket;
    return `<li data-name="${esc(b.name)}" class="cursor-pointer rounded-xl border px-3 py-2.5 transition ${active ? 'bg-indigo-50 border-indigo-200' : 'border-transparent hover:bg-slate-100'}">
      <div class="flex items-center gap-2 font-medium text-sm break-all"><span>🪣</span>${esc(b.name)}</div>
      <div class="text-xs text-slate-500 mt-0.5 pl-6">${b.folders} folder · ${b.files} file · ${fmtSize(b.size)}</div>
    </li>`;
  }).join('') || '<li class="text-sm text-slate-500 px-2">Belum ada bucket.</li>';
  const sel = $('searchScope'), cur = sel.value;
  sel.innerHTML = '<option value="">Semua bucket</option>' + list.map((b) => `<option>${esc(b.name)}</option>`).join('');
  sel.value = cur;
  if (state.bucket && !list.find((b) => b.name === state.bucket)) { state.bucket = null; show('empty'); }
}

$('bucketList').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-name]');
  if (li) { openBucket(li.dataset.name, ''); closeMenu(); }
});

$('btnNewBucket').onclick = async () => {
  const name = await dialog({ title: 'Buat bucket baru', msg: 'Gunakan huruf kecil, angka, dan tanda hubung (3-63 karakter).', input: true, value: 'bucket-', ok: 'Buat' });
  if (!name) return;
  try { await post('/api/buckets', { name }); toast('Bucket dibuat'); await loadBuckets(); openBucket(name.toLowerCase(), ''); closeMenu(); }
  catch (e) { toast(e.message, true); }
};

$('btnDelBucket').onclick = async () => {
  if (!(await dialog({ title: 'Hapus bucket?', msg: `Bucket "${state.bucket}" beserta seluruh isinya akan dihapus permanen.`, ok: 'Hapus', danger: true }))) return;
  try { await api(`/api/buckets/${state.bucket}`, { method: 'DELETE' }); toast('Bucket dihapus'); state.bucket = null; show('empty'); loadBuckets(); }
  catch (e) { toast(e.message, true); }
};

// ---------- Isi bucket ----------
async function openBucket(name, path) {
  state = { bucket: name, path };
  show('bucket');
  try {
    const data = await api(`/api/buckets/${name}/list?path=${encodeURIComponent(path)}`);
    renderCrumbs();
    $('rows').innerHTML = data.items.map((it) => it.type === 'folder'
      ? `<li class="flex items-center gap-3 py-2.5 hover:bg-slate-50 rounded-lg px-2 -mx-2">
           <div class="flex items-center gap-3 flex-1 min-w-0 cursor-pointer" data-open="${esc(it.name)}">${folderBadge}
             <div class="min-w-0"><div class="font-medium text-sm truncate">${esc(it.name)}</div><div class="text-xs text-slate-500">${it.items} item</div></div></div>
           <button class="${A_DEL}" data-del="${esc(it.name)}">Hapus</button>
         </li>`
      : `<li class="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 py-2.5 hover:bg-slate-50 rounded-lg px-2 -mx-2">
           <div class="flex items-center gap-3 flex-1 min-w-0 cursor-pointer" data-view="${esc(it.name)}">${badge(it.name)}
             <div class="min-w-0"><div class="font-medium text-sm truncate">${esc(it.name)}</div>
             <div class="text-xs text-slate-500">${fmtSize(it.size)} · ${fmtDate(it.modified)}</div></div></div>
           <div class="flex gap-1 ml-auto">
             <button class="${A_OPEN}" data-view="${esc(it.name)}">Buka</button>
             <a class="${A_OPEN}" href="${fileUrl(name, (path ? path + '/' : '') + it.name, true)}">Unduh</a>
             <button class="${A_DEL}" data-del="${esc(it.name)}">Hapus</button>
           </div>
         </li>`
    ).join('') || '<li class="py-8 text-center text-sm text-slate-500">Folder ini masih kosong.</li>';
    loadBuckets();
  } catch (e) { toast(e.message, true); }
}

function renderCrumbs() {
  const parts = state.path ? state.path.split('/') : [];
  let acc = '';
  const link = (p, label) => `<a data-p="${esc(p)}" class="cursor-pointer text-indigo-600 hover:underline break-all">${esc(label)}</a>`;
  $('crumbs').innerHTML = '🪣 ' + link('', state.bucket) + parts.map((p) => {
    acc += (acc ? '/' : '') + p;
    return `<span class="text-slate-400">/</span>${link(acc, p)}`;
  }).join('');
}
$('crumbs').addEventListener('click', (e) => { const a = e.target.closest('a[data-p]'); if (a) openBucket(state.bucket, a.dataset.p); });

$('rows').addEventListener('click', async (e) => {
  const join = (n) => (state.path ? state.path + '/' : '') + n;
  const t = e.target.closest('[data-open],[data-view],[data-del]');
  if (!t) return;
  if (t.dataset.open) openBucket(state.bucket, join(t.dataset.open));
  else if (t.dataset.view) window.open(fileUrl(state.bucket, join(t.dataset.view)), '_blank');
  else if (t.dataset.del) {
    if (!(await dialog({ title: 'Hapus item?', msg: `"${t.dataset.del}" akan dihapus permanen.`, ok: 'Hapus', danger: true }))) return;
    try { await api(`/api/buckets/${state.bucket}/object?path=${encodeURIComponent(join(t.dataset.del))}`, { method: 'DELETE' }); toast('Terhapus'); openBucket(state.bucket, state.path); }
    catch (er) { toast(er.message, true); }
  }
});

$('btnNewFolder').onclick = async () => {
  const name = await dialog({ title: 'Folder baru', msg: `Dibuat di: ${state.bucket}/${state.path}`, input: true, ok: 'Buat' });
  if (!name) return;
  try { await post(`/api/buckets/${state.bucket}/folders`, { name, path: state.path }); toast('Folder dibuat'); openBucket(state.bucket, state.path); }
  catch (e) { toast(e.message, true); }
};

// ---------- Upload ----------
async function uploadFiles(files) {
  if (!files.length) return;
  const fd = new FormData();
  [...files].forEach((f) => fd.append('files', f));
  try {
    const r = await api(`/api/buckets/${state.bucket}/upload?path=${encodeURIComponent(state.path)}`, { method: 'POST', body: fd });
    toast(`${r.saved.length} file terunggah` + (r.rejected.length ? `, ${r.rejected.length} ditolak (format tidak diizinkan)` : ''), r.rejected.length > 0);
  } catch (e) { toast(e.message, true); }
  openBucket(state.bucket, state.path);
}
const drop = $('drop');
$('btnUpload').onclick = () => $('fileInput').click();
drop.onclick = () => $('fileInput').click();
$('fileInput').onchange = (e) => { uploadFiles(e.target.files); e.target.value = ''; };
const OVER = ['border-indigo-500', 'bg-indigo-50'];
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add(...OVER); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove(...OVER); }));
drop.addEventListener('drop', (e) => uploadFiles(e.dataTransfer.files));

// ---------- Pencarian ----------
$('searchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('searchInput').value.trim();
  if (!q) { state.bucket ? openBucket(state.bucket, state.path) : show('empty'); return; }
  const scope = $('searchScope').value;
  try {
    const res = await api(`/api/search?q=${encodeURIComponent(q)}&bucket=${encodeURIComponent(scope)}`);
    const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    $('searchTitle').textContent = `${res.length} hasil untuk "${q}"` + (scope ? ` di ${scope}` : '');
    $('searchRows').innerHTML = res.map((r) => {
      const dir = r.path.includes('/') ? r.path.slice(0, r.path.lastIndexOf('/')) : '';
      return `<li class="flex flex-wrap sm:flex-nowrap items-center gap-3 p-2.5 hover:bg-slate-50 rounded-lg">
        ${badge(r.name)}
        <div class="flex-1 min-w-0"><div class="font-medium text-sm break-all">${esc(r.name).replace(re, '<mark>$1</mark>')}</div>
          <div class="text-xs text-slate-500 break-all">${esc(r.bucket)}${dir ? '/' + esc(dir) : ''} · ${fmtSize(r.size)}</div></div>
        <div class="flex gap-1 ml-auto"><a class="${A_OPEN}" target="_blank" href="${fileUrl(r.bucket, r.path)}">Buka</a>
          <a class="${A_OPEN}" href="${fileUrl(r.bucket, r.path, true)}">Unduh</a></div></li>`;
    }).join('') || '<li class="py-10 text-center text-sm text-slate-500">Tidak ada file yang cocok dengan kata kunci.</li>';
    show('search');
  } catch (er) { toast(er.message, true); }
});
$('btnCloseSearch').onclick = () => { $('searchInput').value = ''; state.bucket ? openBucket(state.bucket, state.path) : show('empty'); };

loadBuckets();

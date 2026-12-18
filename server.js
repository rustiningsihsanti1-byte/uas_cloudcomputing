const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
// Di Railway: pasang Volume ke /data lalu set DATA_DIR=/data agar file tidak hilang saat redeploy.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'storage');
const ROOT = path.join(DATA_DIR, 'buckets');
const SEED = path.join(__dirname, 'seed');
const MAX_MB = 10;
const ALLOWED_EXT = ['.pdf', '.docx', '.xlsx', '.jpg', '.jpeg', '.png', '.pptx'];

const DEFAULT_BUCKETS = {
  'bucket-akademik': ['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'Transkrip_Nilai'],
  'bucket-dosen': ['Data_Dosen', 'RPS', 'Materi_Pengajaran'],
  'bucket-materi': ['Modul', 'Slide_Presentasi', 'Tugas_dan_Latihan'],
  'bucket-administrasi': ['Surat_Masuk', 'Surat_Keluar', 'Keuangan'],
  'bucket-arsip': ['Arsip_2024', 'Arsip_2025', 'Arsip_2026'],
};

fs.mkdirSync(ROOT, { recursive: true });

// ---------- Seed awal (hanya jika bucket belum ada) ----------
for (const [bucket, folders] of Object.entries(DEFAULT_BUCKETS)) {
  const dir = path.join(ROOT, bucket);
  if (fs.existsSync(dir)) continue;
  fs.mkdirSync(dir, { recursive: true });
  folders.forEach((f) => fs.mkdirSync(path.join(dir, f), { recursive: true }));
  const seedDir = path.join(SEED, bucket);
  if (fs.existsSync(seedDir)) fs.cpSync(seedDir, dir, { recursive: true });
}

// ---------- Helper ----------
const BUCKET_RE = /^[a-z0-9][a-z0-9-]{2,62}$/;
const NAME_RE = /^[\p{L}\p{N}_\-. ()]{1,100}$/u;

function bad(res, msg, code = 400) {
  return res.status(code).json({ error: msg });
}

function bucketDir(name) {
  if (!BUCKET_RE.test(name || '')) return null;
  return path.join(ROOT, name);
}

// Gabungkan path relatif dengan aman (cegah path traversal)
function safeJoin(base, rel = '') {
  const target = path.resolve(base, '.' + path.sep + String(rel));
  if (target !== base && !target.startsWith(base + path.sep)) return null;
  return target;
}

function sizeOf(dir) {
  let total = 0, files = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      const r = sizeOf(p);
      total += r.total; files += r.files;
    } else {
      total += fs.statSync(p).size; files++;
    }
  }
  return { total, files };
}

function walk(dir, base, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.push({ full: p, rel: path.relative(base, p).split(path.sep).join('/') });
  }
  return out;
}

// ---------- App ----------
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 20 },
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Daftar bucket
app.get('/api/buckets', (_req, res) => {
  const list = fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => {
      const dir = path.join(ROOT, e.name);
      const { total, files } = sizeOf(dir);
      const folders = fs.readdirSync(dir, { withFileTypes: true }).filter((x) => x.isDirectory()).length;
      return { name: e.name, files, folders, size: total, created: fs.statSync(dir).birthtime };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json(list);
});

// Buat bucket
app.post('/api/buckets', (req, res) => {
  const name = (req.body.name || '').trim().toLowerCase();
  const dir = bucketDir(name);
  if (!dir) return bad(res, 'Nama bucket 3-63 karakter: huruf kecil, angka, dan tanda hubung.');
  if (fs.existsSync(dir)) return bad(res, 'Bucket sudah ada.', 409);
  fs.mkdirSync(dir, { recursive: true });
  res.status(201).json({ name });
});

// Hapus bucket
app.delete('/api/buckets/:bucket', (req, res) => {
  const dir = bucketDir(req.params.bucket);
  if (!dir || !fs.existsSync(dir)) return bad(res, 'Bucket tidak ditemukan.', 404);
  fs.rmSync(dir, { recursive: true, force: true });
  res.json({ deleted: req.params.bucket });
});

// Isi folder (folder + file)
app.get('/api/buckets/:bucket/list', (req, res) => {
  const base = bucketDir(req.params.bucket);
  if (!base || !fs.existsSync(base)) return bad(res, 'Bucket tidak ditemukan.', 404);
  const dir = safeJoin(base, req.query.path || '');
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return bad(res, 'Folder tidak ditemukan.', 404);
  const items = fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
    const st = fs.statSync(path.join(dir, e.name));
    return e.isDirectory()
      ? { type: 'folder', name: e.name, items: fs.readdirSync(path.join(dir, e.name)).length }
      : { type: 'file', name: e.name, size: st.size, modified: st.mtime };
  }).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1));
  res.json({ bucket: req.params.bucket, path: req.query.path || '', items });
});

// Buat folder
app.post('/api/buckets/:bucket/folders', (req, res) => {
  const base = bucketDir(req.params.bucket);
  if (!base || !fs.existsSync(base)) return bad(res, 'Bucket tidak ditemukan.', 404);
  const name = (req.body.name || '').trim();
  if (!NAME_RE.test(name) || name === '.' || name === '..') return bad(res, 'Nama folder tidak valid.');
  const parent = safeJoin(base, req.body.path || '');
  if (!parent || !fs.existsSync(parent)) return bad(res, 'Lokasi tidak valid.');
  const target = path.join(parent, name);
  if (fs.existsSync(target)) return bad(res, 'Folder sudah ada.', 409);
  fs.mkdirSync(target);
  res.status(201).json({ created: name });
});

// Upload file (satu atau banyak)
app.post('/api/buckets/:bucket/upload', upload.array('files', 20), (req, res) => {
  const base = bucketDir(req.params.bucket);
  if (!base || !fs.existsSync(base)) return bad(res, 'Bucket tidak ditemukan.', 404);
  const dir = safeJoin(base, req.query.path || '');
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return bad(res, 'Folder tujuan tidak valid.');
  if (!req.files || !req.files.length) return bad(res, 'Tidak ada file.');
  const saved = [], rejected = [];
  for (const f of req.files) {
    const original = Buffer.from(f.originalname, 'latin1').toString('utf8');
    const name = path.basename(original).replace(/[^\p{L}\p{N}_\-. ()]/gu, '_');
    const ext = path.extname(name).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) { rejected.push({ name, reason: 'Format tidak diizinkan' }); continue; }
    fs.writeFileSync(path.join(dir, name), f.buffer);
    saved.push(name);
  }
  res.status(saved.length ? 201 : 400).json({ saved, rejected });
});

// Unduh / buka file (publik)
app.get('/api/buckets/:bucket/file', (req, res) => {
  const base = bucketDir(req.params.bucket);
  if (!base) return bad(res, 'Bucket tidak valid.');
  const file = safeJoin(base, req.query.path || '');
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return bad(res, 'File tidak ditemukan.', 404);
  if (req.query.download === '1') return res.download(file);
  res.sendFile(file);
});

// Hapus file / folder
app.delete('/api/buckets/:bucket/object', (req, res) => {
  const base = bucketDir(req.params.bucket);
  if (!base) return bad(res, 'Bucket tidak valid.');
  const target = safeJoin(base, req.query.path || '');
  if (!target || target === base || !fs.existsSync(target)) return bad(res, 'Objek tidak ditemukan.', 404);
  fs.rmSync(target, { recursive: true, force: true });
  res.json({ deleted: req.query.path });
});

// Pencarian file berdasarkan nama (seluruh bucket, atau satu bucket)
app.get('/api/search', (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();
  if (!q) return res.json([]);
  const only = req.query.bucket;
  const results = [];
  for (const e of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!e.isDirectory() || (only && only !== e.name)) continue;
    const base = path.join(ROOT, e.name);
    for (const f of walk(base, base)) {
      const fname = path.basename(f.rel);
      if (fname.toLowerCase().includes(q)) {
        const st = fs.statSync(f.full);
        results.push({ bucket: e.name, path: f.rel, name: fname, size: st.size, modified: st.mtime });
      }
    }
  }
  res.json(results);
});

// Penanganan error (mis. file terlalu besar)
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) return bad(res, err.code === 'LIMIT_FILE_SIZE' ? `Ukuran file maksimal ${MAX_MB} MB.` : err.message);
  console.error(err);
  bad(res, 'Terjadi kesalahan server.', 500);
});

app.listen(PORT, '0.0.0.0', () => console.log(`Bucket Storage berjalan di port ${PORT} (data: ${DATA_DIR})`));

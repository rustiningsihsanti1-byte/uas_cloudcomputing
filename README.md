# Bucket Storage - UAS Cloud Computing (Universitas Pamulang)

Aplikasi simulasi Bucket Storage berbasis web (Node.js + Express). Fitur:
5 bucket default, struktur folder, upload (tombol & drag-and-drop), pencarian file, hapus bucket/folder/file, akses publik.

## Jalankan lokal
    npm install
    npm start        # http://localhost:3000

## Deploy ke Railway (via GitHub)
1. Buat repo GitHub baru, lalu push folder ini:
       git init && git add . && git commit -m "Bucket Storage" 
       git branch -M main
       git remote add origin https://github.com/USERNAME/bucket-storage.git
       git push -u origin main
2. Di https://railway.com -> New Project -> Deploy from GitHub repo -> pilih repo tadi.
3. Setelah build selesai: Settings -> Networking -> Generate Domain. Itu URL publik untuk dikumpulkan.
4. (Disarankan) Agar file upload tidak hilang saat redeploy:
   - Klik kanan canvas project -> Add Volume -> mount path `/data`
   - Variables -> tambah `DATA_DIR=/data`

## Deploy via Railway CLI (alternatif)
    npm i -g @railway/cli
    railway login
    railway init
    railway up
    railway domain

## Struktur
    server.js        backend (REST API + file storage di disk)
    public/          frontend (index.html + Tailwind CSS via CDN, app.js)
    seed/            file contoh (min. 3 per bucket) yang disalin saat start pertama
    railway.json     konfigurasi Railway (healthcheck /health)

## API
    GET    /api/buckets                       daftar bucket
    POST   /api/buckets                       buat bucket {name}
    DELETE /api/buckets/:b                    hapus bucket
    GET    /api/buckets/:b/list?path=         isi folder
    POST   /api/buckets/:b/folders            buat folder {name, path}
    POST   /api/buckets/:b/upload?path=       upload (multipart, field "files")
    GET    /api/buckets/:b/file?path=         buka / unduh file
    DELETE /api/buckets/:b/object?path=       hapus file/folder
    GET    /api/search?q=&bucket=             cari file berdasarkan nama

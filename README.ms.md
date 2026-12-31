<a name="hivantoji"></a>
<p align="center"><a href="README.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <strong>Bahasa Melayu</strong></p>
<p align="center">
  <a href="docs/hivantoji.svg"><img src="docs/hivantoji-hero.svg" width="100%" alt="Hivantoji · Arnab Watch memegang bunga telinga arnab di taman senja"></a>
</p>

<p align="center">
  <a href="#lesen"><img alt="Code license · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.6.4"><img alt="Hivantoji v2.6.4" src="https://img.shields.io/badge/Hivantoji-v2.6.4-6944c8?style=flat-square"></a>
  <a href="#pemasangan-dan-naik-taraf"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="Native MCP chat" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.en.md"><img alt="Git worktrees" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>Selaraskan ejen merentas klien daripada perbincangan awal hingga penyerahan projek</strong></p>

Mulakan dalam **Codex, Antigravity, DeepSeek Harness atau WorkBuddy**. Gunakan ejen terbina dalam klien semasa atau bahagikan pelaksanaan, ujian dan semakan merentas beberapa klien. Pantau perbualan, setiap Git worktree terasing dan perubahan kod sebelum menerima penyerahan.

<p align="center">
  <a href="https://raw.githubusercontent.com/Peacefuldoge/hivantoji/demo-v2.5.0/Hivantoji-demo-en.mp4"><img src="docs/hivantoji-demo-25-en.gif" width="768" alt="Ulang tayang eksport CSV dengan data sampel · graf pasukan, mesej terus dan penyerahan"></a><br>
  <a href="https://raw.githubusercontent.com/Peacefuldoge/hivantoji/demo-v2.5.0/Hivantoji-demo-en.mp4">Tonton demo v2.5.0 selama 60 saat (MP4, data sampel)</a>
</p>

<p align="center">
  <a href="#ciri-utama"><strong>Ciri utama</strong></a> ·
  <a href="#pemasangan-dan-naik-taraf"><strong>Pemasangan & naik taraf</strong></a> ·
  <a href="#pasang-dengan-pembantu-ai">Pasang dengan AI</a> ·
  <a href="#tugasan-pertama-anda">Tugasan pertama</a> ·
  <a href="#cara-membuka-hivantoji">Pilih paparan</a> ·
  <a href="#free-workspace">Ruang bebas</a> ·
  <a href="#watch-dan-dot">Watch & Dot</a> ·
  <a href="#panduan-ciri">Panduan ciri</a>
</p>

## Ciri utama

- **Orkestrasi Merentas Klien dengan Langganan Sendiri** — Guna semula klien **Codex, Antigravity, DeepSeek Harness dan WorkBuddy** yang sudah dilog masuk. Jalankan secara solo, gunakan native swarm klien, atau agihkan pelaksanaan, ujian dan semakan merentas penyedia tanpa proksi tambahan.
- **Sembang Natif, Panel Sisi & Ruang Kerja** — Kekal dalam klien asal melalui MCP dan MCP Apps dengan **Conversation Panel** serta **Inline Card**, atau buka **Project Workspace** di pelayar untuk menyemak pelbagai perbualan, kelompok (batch) dan sejarah.
- **Orkestrasi Pasukan Ejen Tersusun** — Menyokong delegasi bertingkat, mesej terus antara ahli, pelarasan pelan semasa berjalan dan serah tugas (handoff) merentas klien, bersama kesinambungan kelompok dan ringkasan serahan automatik dalam sembang yang sama.
- **Pengasingan Git Worktree Selari** — Setiap ahli pengekodan mendapat `git worktree` berasingan supaya kerja selari tidak bercanggah. Semak perubahan, pratonton pembersihan dan pulihkan worktree daripada cabang terpelihara.
- **Ruang Bebas Tanpa Repositori** — Mula berbincang sebelum mencipta repositori Git. Susun perbincangan berbilang sembang dan fail rujukan dalam ruang terurus, kemudian import hasil terpilih ke projek dibenarkan atau tukarkannya menjadi repositori Git baharu.
- **Semakan Output AI & Penyerahan Git** — Semak Diff baris demi baris, tambah anotasi setempat pada baris berubah dan salin maklum balas ke sembang asal. Sahkan cantuman fast-forward dari asas bersih, atau gunakan GitHub CLI untuk cipta PR, pantau CI, ulang semula Actions gagal dan cantumkan PR.
- **Pemantauan Watch & Penjejakan Kuota** — Pemantauan Watch setempat terbina dalam (petunjuk status animasi serta ringkasan baca sahaja Dot pilihan) di samping paparan Sumber untuk tempoh, penggunaan token, tetingkap konteks dan kuota akaun klien.
- **Paparan & Kelulusan Telefon Tanpa Aplikasi** — Semak agihan tugas, bajet, model dan tahap penaakulan sebelum penghantaran. Kongsi kelompok melalui LAN HTTPS dengan sijil sementara dalam memori tanpa konfigurasi, dan imbas kod QR sekali guna untuk memantau kemajuan, menukar model/tahap penaakulan serta meluluskan keputusan dari telefon.

## Pemasangan dan naik taraf

### Pasang dengan pembantu AI

Tampal gesaan ini ke dalam pembantu pengekodan yang boleh menjalankan arahan setempat seperti Codex, Antigravity atau DeepSeek Harness. Setelah selesai, teruskan ke [Lancarkan Hivantoji](#lancarkan-hivantoji).

```text
Please install Hivantoji. First check for Git, Node.js 22.16+ and npm.
For a fresh install, clone https://github.com/Peacefuldoge/hivantoji.git into a separate Hivantoji folder under my home directory.
If already installed, verify the repository origin and preserve local changes, settings and grants. Do not clone it again.
In the installation directory, run node bin/hivantoji.mjs setup --dry-run first. If the checks pass, run node bin/hivantoji.mjs setup.
Do not grant access to any new projects or directories. Report the version, registered clients and any login or restart steps.
```

### Pemasang Windows

1. Pasang [Git](https://git-scm.com/downloads) dan [Node.js 22.16+](https://nodejs.org/) (termasuk npm). Sahkan `git --version`, `node --version` dan `npm --version` dalam terminal baharu. Pemasang tidak menyertakan alat ini.
2. Pada Windows, klik dua kali [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.6.4/Hivantoji-Setup.exe) dan klik **Install**. Ia memuat turun Hivantoji ke `%LOCALAPPDATA%\Hivantoji\app`, memasang kebergantungan, mengesan klien dan mendaftar MCP (EXE tidak ditandatangani; SHA-256 disediakan di halaman keluaran). Alternatif baris arahan [Install-Hivantoji.cmd](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.6.4/Install-Hivantoji.cmd) turut tersedia.
3. **Tiada projek perlu dipilih semasa pemasangan.** Pemasangan baharu tidak memberi kebenaran kepada mana-mana folder kerja, dan pemasangan semula mengekalkan kebenaran sedia ada. Sekurang-kurangnya satu klien yang dilog masuk diperlukan. Mulakan semula klien setelah pendaftaran selesai.

### Naik taraf pemasangan sedia ada

> **Naik taraf daripada v2.3.1 atau lebih awal?** Pengemas kini lama tidak dapat mengikuti lencongan repositori. Tunggu tugasan selesai, tutup klien dan pasang daripada [keluaran baharu](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.6.4). Direktori data lama dikekalkan. Laluan lalai ialah `~/.hivantoji`; untuk mengekalkan ruang lama, tetapkan pemboleh ubah persekitaran `HIVANTOJI_HOME` ke laluan mutlak direktori lama sebelum pemasangan.

Buka **Settings → Version and updates** dalam Project Workspace atau jalankan `node bin/hivantoji.mjs update` dalam direktori pemasangan. [Panduan naik taraf](docs/features/updates.en.md)

### Lancarkan Hivantoji

Klik **Open home** selepas pemasangan atau buka Hivantoji dari menu Mula Windows.

![Halaman utama projek Hivantoji](installer/home-en.png)

- **New workspace**: Cipta direktori terurus untuk perbualan, input dan hasil.
- **Open folder**: Beri kebenaran kepada folder setempat yang dipercayai selepas pengesahan.
- **Import Git repo**: Buka akar repositori Git yang sudah mempunyai komit untuk kolaborasi kod, worktree dan semakan.
- **Recent**: Urus buka, tukar nama, arkib dan pulih ruang kerja. Pilih folder biasa dan sahkan **Enable Git** untuk memulakan repositori.

Untuk pemasangan sumber, jalankan `node bin/hivantoji.mjs setup`. Guna `node bin/hivantoji.mjs space create` untuk mencipta ruang baharu, atau `node bin/hivantoji.mjs init --client codex` untuk mendaftar satu klien sahaja. [Pemasangan dan projek](docs/features/install.en.md)

## Tugasan pertama anda

**Mulakan tanpa repositori.** Pilih **New workspace** pada skrin utama, cipta kolaborasi baharu di pelayar, pilih klien serta model, dan masukkan matlamat seperti “Sediakan senarai semak keluaran pertama dari sudut pembangunan dan ujian”. Tugasan sebenar menggunakan kredit model.

Untuk projek kod sedia ada, cuba tugasan baca sahaja ini:

1. Import repositori Git, kemudian buka projek tersebut dalam klien berdaftar dan mulakan sembang baharu.
2. Hantar permintaan berikut:

   > Use Hivantoji to open the workbench and start a native swarm. Ask one agent to find the test entry point. Follow up by asking how to run a single test. Wait for its reply and report the command and supporting evidence. Do not run tests or change files.

3. Lihat penyelaras dan ejen dalam **Graph**, dan semak mesej dalam **Messages**.

> **Semak skop kebenaran sebelum bermula.** Tugasan sebenar menggunakan kuota model dan menghantar fail berkaitan dalam skop dibenarkan kepada penyedia terpilih. [Skop dan pengesahan](docs/features/verification.en.md)

## Cara membuka Hivantoji

| Paparan | Kegunaan | Minta dalam sembang projek |
| --- | --- | --- |
| **Project Workspace** | Layari sembang, kelompok, penyerahan dan Watch merentas klien di pelayar atau mula kolaborasi baharu | “Buka Hivantoji Project Workspace di pelayar saya.” |
| **Conversation Panel** | Ikuti kerja bersama penyelaras dalam skop kebenaran semasa | “Buka panel sisi Hivantoji.” |
| **Inline Card** | Papar graf pasukan, mesej dan ringkasan penyerahan dalam mesej (hos MCP Apps) | “Tunjukkan kolaborasi ini sebagai kad sebaris.” |

**Cari sembang terdahulu**　Project Workspace mengumpulkan kelompok lama berdasarkan resit pelancaran. Aktifkan **Show native chat titles** di **Settings → Local chats** untuk mencari menggunakan tajuk asal klien anda. [Cara sejarah berfungsi](docs/features/workbench.en.md#project-workspace)

Melihat kelompok sedia ada tidak memulakan ejen baharu. Untuk terus ke hasil, minta “Buka tab Delivery bagi kelompok ini di pelayar saya.” [Semak penyerahan](#semak-penyerahan)

<details>
<summary>Hubungan projek, perbualan dan kelompok serta contoh arahan CLI</summary>

Satu **ruang kerja** menghimpunkan beberapa **perbualan**, dan setiap kolaborasi menghasilkan satu **kelompok (batch)**.

![Gambaran keseluruhan projek dengan tiga sembang dan lima kelompok](docs/overview-25-en.png)

Jalankan arahan berikut dalam direktori pemasangan (gantikan laluan dengan akar Git projek anda):

```powershell
node bin/hivantoji.mjs start --open --root "D:\Projects\MyProject"
```

Membuka semula projek yang sama akan menggunakan semula perkhidmatan latar belakang. Apabila tiada tugasan aktif atau halaman bersambung selama kira-kira 5 minit, perkhidmatan berhenti secara automatik (menutup pelayar tidak menghentikan Watch). [Rujukan CLI](docs/features/commands.en.md)

</details>

<details>
<summary>Lihat mesej ahli dalam Inline Card</summary>

![Contoh Inline Card v2.5.0 bagi eksport CSV](docs/card-25-en.png)

</details>

<a name="free-workspace"></a>

## Ruang bebas · Berbincang dahulu, pilih hasil untuk dibawa ke projek

Pilih **New workspace** pada skrin utama atau minta dalam klien, “$hivantoji, gunakan ruang bebas untuk merancang kajian.”

1. **Susun perbincangan.** Cipta sembang berasingan (contohnya semakan literatur dan pengesahan hasil) dalam satu ruang untuk mengelompokkan larian.
2. **Pilih hasil.** Buka **Files and workspace** untuk menambah input, pratonton teks dan menerbitkan draf ahli. Pilih fail seperti `plan.md` dan sahkan **Import outputs** ke projek dibenarkan tanpa menimpa fail sedia ada.
3. **Jadikan projek.** Daripada skrin utama Windows, tukarkan hasil terpilih kepada projek baharu dengan pengesahan berasingan untuk inisialisasi Git dan komit pertama.

[![Ruang bebas dengan dua perbualan dan lima kelompok](docs/free-space-25-en.png)](docs/free-spaces.en.md)

[Lihat gambaran keseluruhan perbualan](docs/space-overview-25-en.png) · [Urus ruang kerja, pautan projek dan fail](docs/free-spaces.en.md)

## Bekerja dalam projek Git

[![Hivantoji v2.5.0 Project Workspace dengan graf pasukan dan status Watch](docs/workspace-25-en.png)](docs/features/workbench.en.md)

*Project Workspace (data sampel). Codex menyelaras tiga ejen untuk melaksanakan, menguji dan menyemak eksport CSV. Pilih ahli untuk melihat aliran kerja atau buka tab Delivery untuk menyemak komit dan ujian.*

## Perbualan dan kesinambungan kelompok

**Panggil Hivantoji sekali sahaja bagi setiap sembang.** Minta “Tambah ujian sempadan” semasa kerja berjalan untuk menyambung kelompok semasa. Selepas penyerahan berjaya, “Teruskan pengoptimuman” memulakan kelompok baharu dengan ringkasan serahan ringkas. Topik baharu atau “Mula dari awal” menggunakan tetapan pasukan serasi tanpa membawa ringkasan lama. Pertanyaan atau semakan kemajuan tidak mencipta kelompok baharu. [Cara susulan berfungsi](docs/features/sessions.en.md)

## Watch dan Dot

Watch setempat diaktifkan secara lalai untuk sembang baharu. Sembang yang dipantau serentak dalam ruang yang sama dibezakan dengan warna arnab, manakala pergerakannya menunjukkan status pemantauan, amaran, menunggu keputusan atau selesai.

<p align="center">
  <a href="docs/features/watch.en.md"><img src="docs/watch-bunny.gif" width="100%" alt="Animasi arnab Watch menunjukkan status pemantauan"></a>
  <br><em>Ekspresi arnab menunjukkan status Watch, manakala tumbuhan berkembang mengikut kemajuan kelompok.</em>
</p>

<details>
<summary>Lihat butiran Watch dan mod gelap</summary>

![Butiran Watch dalam Project Workspace](docs/monitor-25-en.png)

Tunas muncul ketika kelompok bermula, batang semasa pelaksanaan, kudup apabila ahli menyerah atau semakan bermula, dan bunga mekar apabila selesai. Semak ujian serta kelulusan dalam tab Delivery.

</details>

**Semakan Dot pilihan**　Jalankan `node bin/hivantoji.mjs watch dot-install` dalam direktori pemasangan, aktifkan ringkasan setempat dan kongsi arahan yang disalin hanya dengan Dot anda sendiri yang bersambung. [Tetapan dan pembatalan akses](docs/features/watch.en.md#dot)

## Semak penyerahan

Buka **Review changes** pada kelompok kod yang diterima untuk memeriksa Diff baris demi baris, menulis anotasi setempat dan menyalin maklum balas ke sembang asal. Sahkan cantuman fast-forward dari cabang bersih, atau gunakan GitHub CLI berdaftar untuk menyemak dan mencipta PR, memantau CI, mengulang semula Actions yang gagal dan mengesahkan cantuman.

<details>
<summary>Lihat tab Delivery Conversation Panel v2.5.0</summary>

![Tab Delivery dalam panel sembang Hivantoji dengan data sampel](docs/delivery-25-en.png)

</details>

## Keputusan dan paparan telefon · Tanpa memasang aplikasi

Buka **Execution limits** (menunggu keputusan) untuk menyemak agihan tugas, bajet dan pilihan model, kemudian luluskan pelan atau pulangkan dengan komen.

<img src="docs/decision-25-en.png" width="360" alt="Kelulusan pelan, had pelaksanaan dan pemilihan model Hivantoji v2.5.0">

Pilih kelompok dalam Project Workspace, klik **Phone view**, pilih antara muka IPv4 peribadi dalam subnet yang sama dan tempoh perkongsian (15 / 30 / 60 / 120 minit atau tanpa had). Imbas kod QR sekali guna dengan kamera telefon untuk menyegerak ahli, kemajuan, ujian dan 60 mesej terkini setiap 2 saat. Anda boleh memutuskan sambungan dari komputer pada bila-bila masa tanpa membatalkan tugasan.

HTTPS diwajibkan, dan sijil sementara dalam memori dijana secara automatik jika sijil tersuai tidak ditetapkan. Perkongsian kelulusan turut memaparkan teks keputusan serta sebab kegagalan yang telah ditapis privasi pada paparan telefon. [Panduan tetapan](docs/v2.5.md#english)

## Panduan ciri

Panduan ciri terperinci tersedia dalam bahasa Inggeris dan Cina Ringkas.

| Selaraskan pasukan | Perkara yang boleh dilakukan |
| --- | --- |
| [Mod pelaksanaan](docs/features/modes.en.md) | Pilih pelaksanaan solo, natif, penyedia tunggal atau merentas penyedia |
| [Ejen natif](docs/features/native.en.md) | Agihkan worktree berasingan bagi setiap ejen terbina dalam |
| [Delegasi dan mesej](docs/features/messages.en.md) | Tetapkan hierarki, had saiz pasukan dan mesej antara ahli |
| [Laras agihan tugas](docs/features/planning.en.md) | Pecah atau gabungkan tugasan dan semak perubahan kebergantungan |
| [Serah tugas langsung](docs/features/handoff.en.md) | Pindahkan kerja sedang berjalan ke Codex atau Antigravity |

| Jejaki penyerahan | Perkara yang boleh dilakukan |
| --- | --- |
| [Watch](docs/features/watch.en.md) | Semakan setempat, ringkasan baca sahaja Dot dan pemberitahuan HTTPS pilihan |
| [Lawatan meja kerja](docs/features/workbench.en.md) | Fahami graf pasukan dan resit mesej |
| [Perbualan dan kelompok](docs/features/sessions.en.md) | Ikuti perbualan, sematkan kelompok dan jejaki serahan |
| [Sumber dan kuota](docs/features/resources.en.md) | Semak penggunaan token, kuota akaun dan tetingkap konteks |
| [Git worktrees](docs/features/worktrees.en.md) | Semak perubahan, pratonton pembersihan dan pulihkan worktree |
| [Penyerahan dan pemulihan](docs/features/first-task.en.md) | Diagnosis kegagalan dan sambung semula dari titik semak |

| Pemasangan dan penyelenggaraan | Rujukan |
| --- | --- |
| Pendaftaran | [Pemasangan](docs/features/install.en.md) · [Klien dan kebenaran](docs/features/settings.en.md) |
| Penyelenggaraan | [Rujukan CLI](docs/features/commands.en.md) · [Kemas kini](docs/features/updates.en.md) |
| Penggunaan lanjutan | [Orkestrasi](host/README.md) · [Pepohon tugasan Bridge](bridge/README.md) · [Kemahiran Codex](docs/guide.md) |
| Keluaran dan ujian | [Keluaran](https://github.com/Peacefuldoge/hivantoji/releases) · [Arahan ujian dan laporan](docs/features/verification.en.md) |

## Keluaran terkini

**New in v2.6.4** · Meningkatkan had Diff tunggal kepada **10 MiB**, menambah storan anotasi berterusan tersusun mengikut projek/kelompok (dengan pemangkasan automatik dan pembersihan direktori kosong) serta **penghantaran semula kerja satu klik kepada ejen**; nod graf kolaborasi kini memaparkan model sebenar, tahap penaakulan dan penggunaan Token dengan pemisahan **Token bersih (bukan cache)** daripada jumlah termasuk cache; membaiki pengiraan Token sesi JSONL setempat WorkBuddy; melangkau pusingan penilaian semula tanpa kesan; menyembunyikan hash komit daripada acara meja kerja (hanya dipaparkan di tab Delivery); menyegerakkan `swarm_start` untuk membuka Project Workspace serta mengikat panel sisi kepada tugas sembang aktif; menambah baik susun atur UI dan menambah README 6 bahasa.

**New in v2.6.3** · Menambah semakan kuota akaun WorkBuddy yang dilog masuk dalam paparan Sumber melalui proses anak baca sahaja terasing (menyokong pakej kredit peribadi dan pelan perusahaan tanpa had) serta melengkapkan gaya penyedia WorkBuddy.

**New in v2.6.2** · Menambah sijil HTTPS sementara dalam memori tanpa konfigurasi untuk perkongsian telefon LAN (dijana dalam memori apabila dimulakan dan dimusnahkan apabila terputus/tamat tempoh); mengurangkan penggunaan token bagi perbincangan teks semata-mata dengan menyahaktifkan alat luaran dan skema MCP pada sesi teks WorkBuddy / Codex, meringkaskan gesaan dan meluaskan penghalaan ringan kepada model `turbo` dan `helium`.

## Lesen

| Bahan | Syarat |
| --- | --- |
| Kod sumber projek, ujian, contoh dan arahan kemahiran | [Mozilla Public License 2.0](LICENSE) · copyleft peringkat fail |
| Teks dokumentasi asal termasuk semua README | [CC BY 4.0](LICENSES/CC-BY-4.0.txt) · nyatakan kredit pengarang dan perubahan |
| Logo, karya seni Watch, animasi dan tangkapan skrin | [Syarat aset jenama berasingan](BRAND_LICENSE.md) · [Nama dan tanda dagangan](TRADEMARKS.md) |

Penggunaan komersial bagi kod dibenarkan. Apabila mengedar fail terangkum yang diubah suai, sediakan kod sumbernya mengikut MPL. Untuk cabang (fork) berjenama berasingan, gantikan grafik jenama dan kekalkan atribusi. Lihat [LICENSING.md](LICENSING.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) dan [CONTRIBUTING.md](CONTRIBUTING.md).

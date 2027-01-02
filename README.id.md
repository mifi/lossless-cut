<div align="center">
	<br>
  <p><a href="https://losslesscut.app/"><img src="src/renderer/src/icon.svg" width="120" alt="LosslessCut" /></a></p>
  <p><a href="https://losslesscut.app/"><b>LosslessCut</b></a></p>
  Pisau serbaguna untuk pengeditan video/audio tanpa kehilangan kualitas
	<br>
  <img src="https://github.com/mifi/lossless-cut/workflows/Build/release/badge.svg" />
  <a href="https://paypal.me/mifino/usd"><img src="https://img.shields.io/badge/Donate-PayPal-green.svg" /></a> <a href="https://github.com/mifi/lossless-cut#download"><img src="https://img.shields.io/github/v/release/mifi/lossless-cut" /></a> <a href="https://discord.gg/fhnEREfUJ3"><img src="https://img.shields.io/discord/986051448385183804" /></a> <a href="https://twitter.com/losslesscut"><img src="https://img.shields.io/twitter/follow/losslesscut?label=Twitter&style=social" alt="Twitter"></a> <a href="https://bsky.app/profile/losslesscut.app"><img src="https://img.shields.io/badge/Bluesky-losslesscut.app-0085ff?logo=bluesky&logoColor=white" alt="Bluesky"></a> <a href="https://mastodon.social/@losslesscut"><img src="https://img.shields.io/badge/Mastodon-@losslesscut-6364ff?logo=mastodon&logoColor=white" alt="Mastodon"></a> <a href="https://www.instagram.com/losslesscut.app/"><img src="https://img.shields.io/badge/Instagram-losslesscut.app-e4405f?logo=instagram&logoColor=white" alt="Instagram"></a>
<br>
	<br>
  <a href="https://mifi.no/thanks/">Terima kasih kepada para pendukung saya</a> dan semua orang yang telah membeli LosslessCut!
	<br>
	<br>
  <p align="center"><img src="https://static.mifi.no/media/InHeghy_4DwVeujK/2000.jpg" width="600" alt="screenshot" /></p>
	<br>
	<br>
</div>

LosslessCut bertujuan menjadi GUI FFmpeg lintas platform terbaik untuk operasi yang sangat cepat dan lossless pada file video, audio, subtitle, dan media terkait lainnya.
Fitur utamanya adalah pemotongan dan pengguntingan file video dan audio secara lossless, yang sangat berguna untuk menghemat ruang dengan memotong kasar file video besar Anda yang diambil dari kamera video, GoPro, drone, dan sebagainya. Fitur ini memungkinkan Anda mengekstrak bagian bagus dari video Anda dengan cepat dan membuang banyak gigabyte data tanpa melakukan re-encode yang lambat dan dengan demikian kehilangan kualitas. Ada juga banyak [kasus penggunaan](https://losslesscut.app/docs/features#example-use-cases) lainnya. Semuanya sangat cepat karena melakukan penyalinan data yang hampir langsung, didukung oleh FFmpeg yang hebat yang melakukan semua pekerjaan berat.
## Daftar isi

- [Fitur](#features)
- [Unduh](#download)
- [Format yang didukung](#supported-formats)
- [Dokumentasi, penggunaan & memulai](#documentation)
- [Demo video](#video-demos)
- [Unggulan](#featured)
- [Atribusi](#attributions)

## Fitur

<!-- Sorotan saja, daft
- Snapshot dan ekspor frame, pintasan keyboard, [CLI](https://losslesscut.app/docs/cli), dan [HTTP API](https://losslesscut.app/docs/api)

**[Semua fitur dan contoh kasus penggunaan →](https://losslesscut.app/docs/features)**

Lihat juga [Kumpulan resep](https://losslesscut.app/docs/recipes).

## Unduh

Jika Anda ingin mendukung kelanjutan pekerjaan saya pada LosslessCut, dan Anda menginginkan keuntungan dari proses instalasi yang aman dan sederhana dengan pembaruan otomatis yang stabil, pertimbangkan untuk mendapatkannya dari toko favorit Anda:

<a href="https://apps.apple.com/app/id1505323402"><img src="mac-app-store-badge.svg" alt="Mac App Store" height="50"/></a> <a href="https://www.microsoft.com/store/apps/9P30LSR4705L?cid=storebadge&ocid=badge"><img src="ms-store-badge.svg" alt="MS badge" height="50"/></a>

Untuk Linux, saya menerbitkan ke Snap Store:

<a href="https://snapcraft.io/losslesscut"><img src="https://github.com/mifi/lossless-cut/raw/master/snap-store-black.svg?sanitize=true" alt="Snapcraft" height
Jika Anda lebih suka mengunduh executable secara manual, ini tentu saja akan selalu gratis (lihat juga [sistem operasi yang didukung](https://losslesscut.app/docs/requirements)):

- macOS: [Intel](https://github.com/mifi/lossless-cut/releases/latest/download/LosslessCut-mac-x64.dmg) / [Apple Silicon](https://github.com/mifi/lossless-cut/releases/latest/download/LosslessCut-mac-arm64.dmg) DMG (perhatikan bahwa PKG **tidak** berfungsi)
- Windows: [7zip](https://github.com/mifi/lossless-cut/releases/latest/download/LosslessCut-win-x64.7z) (Windows 7, 8, dan 8.1 [tidak lagi didukung setelah v3.50.0](https://losslesscut.app/docs/requirements))
- Linux: [x64 tar.bz2](https://github.com/mifi/lossless-cut/releases/latest/download/LosslessCut-linux-x64.tar.bz2) / [x64 AppImage](https://github.com/mifi/lossless-cut/releases/latest/download/LosslessCut-linux-x86_64.AppImage) / [arm64 tar.bz2](https://github.com/mifi/lossless-cut/releases/latest/download/LosslessCut-linux-arm64.tar.bz2)
- [Rilis lainnya](https://github.com/mifi/lossless-cut/releases) - Perhatikan bahwa APPX (Windows) dan PKG (macOS) **tidak** berfungsi
- [Build nightly terbaru 🧪](https://mifi.no/llc/nightly/)

Perhatikan bahwa tautan di atas adalah [satu-satunya unduhan resmi](https://losslesscut.app/docs/faq#can-i-download-losslesscut-from-other-websites-or-package-managers). Ada juga rilis tidak resmi seperti [Flathub](https://flathub.org/apps/details/no.mifi.losslesscut) (tidak dikelola oleh saya). Apa perbedaan antara App Store dan unduhan GitHub? [Silakan lihat FAQ](https://losslesscut.app/docs/faq#is-losslesscut-free-whats-the-difference-between-the-app-store-and-github-versions).

[![](./donate.svg)](https://mifi.no/thanks)

LosslessCut dikelola oleh saya sendiri dan akan selalu tetap gratis dan open source. Jika ini bermanfaat bagi Anda, pertimbangkan untuk mendukung pekerjaan saya. Sebagai alternatif, [berdonasi kepada tim FFmpeg](https://www.ffm
[Paypal](https://paypal.me/mifino/usd) | [kripto](https://mifi.no/thanks) | [lainnya](https://mifi.no/thanks)

## Format yang didukung

LosslessCut menggunakan pemutar video HTML5 browser Chromium, dan
## Dokumentasi

- Situs web resmi: [LosslessCut.app](https://losslesscut.app)
- **[Memulai](https://losslesscut.app/docs/getting-started)**
- [FAQ](https://losslesscut.app/docs/faq)
- [Dokumentasi penggunaan](https://losslesscut.app/docs)
- [Pemecahan masalah serta masalah dan batasan yang diketahui](https://losslesscut.app/docs/troubleshooting)
- [Berkontribusi](CONTRIBUTING.md)

### Demo video

- [Fitur umum](https://www.youtube.com/watch?v=pYHMxXy05Jg)
- [Cara menambahkan thumbnail / cover art ke MP4](https://www.youtube.com/watch?v=4pYJ93cn80E)
- [Cara menambahkan audio multibahasa ke video](https://www.youtube.com/watch?v=MRBGDsuw_WU)
- Video Anda di sini?

## Sorotan

- [Console newsletter](https://console.substack.com/p/console-93)
- Hacker News [2024](https://news.ycombinator.com/item?id=40829494) [2022](https://news.ycombinator.com/item?id=33969490) [2020-10](https://news.ycombinator.com/item?id=24883030) [2020-01](https://news.ycombinator.com/item?id=22026412) [2016](https://news.ycombinator.com/item?id=12885585)
- [Wikipedia](https://en.m.wikipedia.org/wiki/LosslessCut)
- Tautan Anda di sini?
- theo (YouTube) [1](https://youtu.be/FI5ba4RRE8U?t=246) [2](https://youtu.be/uaCypXEJjes?t=381)

<img src="https://api.star-history.com/svg?repos=mifi/lossless-cut&type=Date" alt="Star History Chart" width="400px" />

## Atribusi
- Ikon aplikasi dibuat oleh [Dimi Kazak](http://www.flaticon.com/authors/dimi-kazak "Dimi Kazak") dari [www.flaticon.com](http://www.flaticon.com "Flaticon") dilisensikan oleh [CC 3.0 BY](http://creativecommons.org/licenses/by/3.0/ "Creative Commons BY 3.0").
- [Animasi Lottie oleh Chris Gannon](https://lottiefiles.com/7077-magic-flow).
- Terima kasih kepada Adi Abinun dan [@abdul-alhasany](https://github.com/mifi/lossless-cut/issues/2561) untuk pekerjaan UI.
- Terima kasih kepada para penerjemah yang telah membantu menerjemahkan aplikasi ini. [Anda juga bisa!](https://losslesscut.app/docs/translation)
- [Terima kasih kepada semua orang yang telah mendukung](https://mifi.no/thanks/) karya open source saya 🙌
Dibuat dengan ❤️ di [🇳🇴](https://www.youtube.com/watch?v=uQIv8Vo9_Jc)

[Aplikasi lainnya oleh mifi.no](https://mifi.no/)

Ikuti saya di [GitHub](https://github.com/mifi/), [YouTube](https://www.youtube.com/channel/UC6XlvVH63g0H54HSJubURQA), [IG](https://www.instagram.com/mifi.no/), [Twitter](https://twitter.com/mifi_no) untuk konten keren lainnya!

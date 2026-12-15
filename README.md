# StillPair

**Which MOV belongs to this iPhone Live Photo?** StillPair checks the embedded Apple IDs in a folder of HEIC, JPEG and video files. It finds renamed partners, flags missing halves and catches files that share a name but belong to different photos.

**[Open StillPair](https://zare5.github.io/stillpair/?lang=en)** · [Explore an example report](https://zare5.github.io/stillpair/?lang=en#demo) · [Download offline HTML](https://github.com/zare5/stillpair/releases/latest/download/stillpair.html) · [Command line](#command-line) · [简体中文](README.zh-CN.md)

[![StillPair in a browser. IMG_4812.HEIC and Sunset.MOV are linked despite their different names.](docs/en-home.png)](https://zare5.github.io/stillpair/?lang=en)

[![Tests and Pages](https://github.com/zare5/stillpair/actions/workflows/ci.yml/badge.svg)](https://github.com/zare5/stillpair/actions/workflows/ci.yml) · [Releases](https://github.com/zare5/stillpair/releases) · [MIT license](LICENSE)

## Check an export in a minute

[Apple Photos exports an unmodified Live Photo as two files](https://support.apple.com/guide/photos/export-photos-videos-slideshows-and-memories-pht6e157c5f/mac). After a move to a NAS, an iCloud download or an Immich migration, it can be hard to tell which ones still go together.

1. **Get the originals.** On Mac, use **File → Export → Export Unmodified Original** in Photos. Extract any ZIP files first.
2. **[Open the checker](https://zare5.github.io/stillpair/?lang=en)** or double-click [`stillpair.html`](https://github.com/zare5/stillpair/releases/latest/download/stillpair.html) offline. Drop a folder. If your videos are on another drive, use **Add files → Choose folder** to include them in the same scan.
3. **Open “To review”** and click a row for both paths, the IDs and a suggested next step. Search by filename or ID. CSV and JSON exports include the entire report.

No account, installation or photo upload. The page reads local file slices and never changes the originals. The offline HTML includes all scripts, styles and artwork. **Full reports contain paths and IDs.** Use **Export → Copy counts only** when sharing a summary.

## Two cases a filename check misses

| Still image | Motion clip | What StillPair found |
| --- | --- | --- |
| `Coast/IMG_4812.HEIC` | `Videos/Sunset.MOV` | **Matched.** The same content ID survived the rename. |
| `Trip/IMG_2068.JPG` | `Trip/IMG_2068.MOV` | **ID conflict.** Each file points to a different partner. |

[![Example report with an expanded ID conflict, unmatched files, multiple copies and a renamed match](docs/en-report.png)](https://zare5.github.io/stillpair/?lang=en#demo)

| Other results | How to read them |
| --- | --- |
| **No video / No photo** | One ID has no counterpart in this selection. Check other folders or export again. |
| **Multiple files** | Several photos or videos share an ID. They may be edits, repeated exports or the same file selected twice. |
| **Name only** | The names line up, but at least one ID is absent. The pairing is unverified. |
| **Unmarked** | No supported ID was found. This is common for ordinary photos and videos. |
| **Couldn’t read** | The file is unavailable, damaged, unsupported or over a metadata limit. |

**Keep the originals.** A match establishes a shared ID. It cannot prove playback, a successful reimport or a complete backup. A missing result only describes the selected files. StillPair never deletes, renames, repairs or merges files.

## Command line

Download [`stillpair.mjs`](https://github.com/zare5/stillpair/releases/latest/download/stillpair.mjs) and run it with **Node.js 22 or newer**. No npm install, ExifTool or native codecs are required.

```sh
node stillpair.mjs "./iCloud Export"
node stillpair.mjs --all "./Photos" "./Videos"
node stillpair.mjs --csv "./Photos" > pairs.csv
node stillpair.mjs --json "./Photos" > pairs.json
node stillpair.mjs --summary --check "./Photos"
```

The default report lists groups that need review. `--summary` prints JSON counts without filenames or IDs. `--check` exits with `1` when a group needs review. Successful scans otherwise exit with `0`. Input errors and scans with no supported files exit with `2`.

[Report fields and matching rules](docs/matching.md) · [Release checksums](https://github.com/zare5/stillpair/releases/latest/download/SHA256SUMS)

## What gets checked

- **HEIC, HEIF, JPG, JPEG** — [Apple MakerNote tag `0x0011`](https://exiftool.org/TagNames/Apple.html) in the Exif data.
- **MOV, MP4, M4V** — [QuickTime](https://exiftool.org/TagNames/QuickTime.html) key `com.apple.quicktime.content.identifier`, resolved through its metadata table.
- **Across folders** — exact UUID matches take priority. No guessing by capture time, video length or the first UUID in the file.

Editing, conversion and some sharing services can remove these fields. Single-file Android Motion Photos, Apple Photos library databases and cloud accounts are outside the scope of this tool. For full metadata inspection, use [ExifTool](https://exiftool.org/). To create a Live Photo from a chosen pair on macOS, see [makelive](https://github.com/RhetTbull/makelive).

## Verify or build

StillPair agreed with ExifTool on the presence and value of `ContentIdentifier` in a [reference check of 86 public sample files](docs/verification.md), including 62 without an ID. The repository tests use synthetic metadata.

```sh
git clone https://github.com/zare5/stillpair.git
cd stillpair
npm test
npm ci --ignore-scripts
npm run build
npx playwright install chromium
npm run test:browser
```

The two standalone files are written to `dist/`. Both share the same [parser](src/metadata.mjs) and [grouping rules](src/pairs.mjs). [Report a problem](https://github.com/zare5/stillpair/issues/new/choose) with invented filenames and redacted IDs. Please keep personal media out of public issues.

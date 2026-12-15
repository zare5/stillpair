# How StillPair reads an export

A Live Photo exported as unmodified originals has two components. The file names can change independently. StillPair checks the association stored in those components, across everything in the current selection.

## What counts as evidence

1. **Still image.** For JPEG, read the Exif APP1 segment. For HEIF, resolve the Exif item through `iinf` and `iloc`, including split extents and embedded `idat` storage. Follow the TIFF Exif pointer to the Apple iOS MakerNote. Read ASCII tag `0x0011` with offsets relative to the MakerNote.
2. **Motion clip.** Walk the movie boxes without decoding the video. Resolve the one-based `mdta` key `com.apple.quicktime.content.identifier` to its corresponding `ilst` entry. Read a UTF-8 or UTF-16BE value. A UUID in unrelated metadata or media bytes is ignored.
3. **Identity.** Accept canonical hyphenated UUIDs, normalized to uppercase. Reject the all-zero value. Conflicting identifiers in one file are a read problem. Dates, duration, image IDs, burst IDs and filenames cannot establish a match.

The extension selects candidate files. The detected container determines the actual side of the pair. A MOV saved as `IMG_0123.HEIC` is a video with a `wrong-kind` flag.

## Groups

Each inspected file appears exactly once. Groups with `review: true` appear first.

| `status` | Meaning |
| --- | --- |
| `paired` | One photo and one video share an ID. Different names or folders are fine. |
| `missing-video` | One photo has an ID with no video in the selection. |
| `missing-photo` | One video has an ID with no photo in the selection. |
| `multiple` | An ID has multiple photos or multiple videos, possibly with the other side absent. No version is preferred. |
| `conflict` | A same-stem photo and video have different IDs and neither has another file with its ID. |
| `name-only` | A same-stem photo and video lack at least one ID and neither belongs to a larger ID group. |
| `unmarked` | A file has no supported ID and no unique same-stem candidate. |
| `unreadable` | The parser could not read the file reliably. See its `error` field. |

Same-stem hints require exactly one readable photo and one readable video with the same base name, ignoring case, in the same directory and browser selection. Loose files picked together have no directory information and share one scope. Choosing folders preserves relative paths. Multiple selections are merged by ID, never by name alone.

The `flags` array can contain `renamed` (different stems), `separate` (different directories or selections), `wrong-kind` (unexpected file type) or `name-clash` (a same-stem counterpart has a different ID). A pair can be both **Matched** and **To review** when the name or extension is misleading. Review counts can therefore overlap with other filters.

For example, if `A.JPG` and `B.MOV` share one ID and `B.JPG` and `A.MOV` share another, the two ID pairs are preserved. Both have `name-clash`. Matching by filename would have swapped the videos.

## Reports

`--json` and the browser's JSON download return `version` (currently `1`), `summary` and `groups`. Each group has `status`, `review`, `flags` and `files`. Each file has a display `path`, `kind` (`photo` or `video`), detected `format` and `id`. Unknown values are `null`. The browser includes a `batch` number for each selection. A readable file includes `wrongKind`. An unreadable one includes `error`.

| Error | Meaning |
| --- | --- |
| `read-error` | The file could not be opened or a requested range was unavailable. |
| `malformed` | Container offsets, lengths or metadata structures were inconsistent. |
| `unsupported` | The layout or field encoding is unsupported. |
| `limit` | A safety limit on metadata, reads or traversal was reached. |
| `invalid-id` | An ID field was present but could not be used as a UUID. |
| `conflicting-ids` | Recognized fields in one file supplied different IDs. |

`--summary` returns only the summary object. `files` counts inspected files, including unreadable ones. `skipped` counts ignored entries, such as `.AAE` sidecars. `groups` and `review` count groups. `counts` breaks down the groups by status. Browser and CLI CSV exports use one row per file. The `group` column joins rows. A leading apostrophe guards spreadsheet-sensitive filenames in CSV. Use JSON for exact filename strings.

## Boundaries

- Each file has a 16 MiB read budget, including read-ahead. Individual HEIF Exif items together are limited to 4 MiB. Large movie payloads are skipped using box lengths. The application keeps the metadata inventory in memory.
- External references, encrypted items, proprietary layouts, sidecar metadata and Android Motion Photos are outside the parser's scope. A missing ID can also mean a conversion removed it.
- A successful read does not validate every byte. Playback, timed still-image metadata, byte-for-byte equality, iCloud sync and destination app behavior require separate checks.
- The CLI skips symlinks during directory traversal. Both versions ignore `._` AppleDouble sidecars. The browser counts repeated selections as separate files. The CLI collapses repeated absolute input paths.
- Pair IDs and paths can be identifying. Keep full reports private. The hosted page is served by GitHub Pages. File processing happens locally. The offline HTML needs no server.

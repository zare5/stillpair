# Verification notes for v1.0.1

## Cross-check against ExifTool

The release check compared the **value or absence** of `ContentIdentifier`, file by file, with [ExifTool 13.68](https://github.com/exiftool/exiftool/tree/a0eb57a5eb9f043bd67530fec6efece88931bb64). StillPair read the same ID, or the same absence of an ID, for all 86 inputs. The CLI and the offline page were checked separately. The page was run in Chromium, Firefox and WebKit on Windows.

| Container | With ID | Without ID | Differences |
| --- | ---: | ---: | ---: |
| JPEG | 5 | 49 | 0 |
| HEIC / HEIF | 7 | 6 | 0 |
| MOV | 12 | 7 | 0 |
| Total | 24 | 62 | 0 |

These are public test fixtures, including one deliberately repeated MOV (85 distinct file contents). This is a limited compatibility check. It does not measure accuracy on all Apple devices or establish that every pair plays. The sample media are not bundled with StillPair.

| Source revision | Files |
| --- | ---: |
| [magicsunday/photo-renamer](https://github.com/magicsunday/photo-renamer/tree/ebc8b5cb086ff3139400ed1c8fe2e614839f2966/tests/Fixtures/Images) | 35 |
| [photoprism/photoprism](https://github.com/photoprism/photoprism/tree/fddf6c1f380aa59c69397d55a3fab90598594dbf/assets/samples) | 22 |
| [RhetTbull/osxphotos](https://github.com/RhetTbull/osxphotos/tree/5361d0c14060e5fefdee5df6a80b8e795479af15/tests) | 17 |
| [RhetTbull/makelive](https://github.com/RhetTbull/makelive/tree/40abfa4a5bc458609ddb9087d3a2743a826103a4/tests) | 4 |
| [ExifTool](https://github.com/exiftool/exiftool/tree/a0eb57a5eb9f043bd67530fec6efece88931bb64/t/images) | 4 |
| [LimitPoint/LivePhoto](https://github.com/LimitPoint/LivePhoto/tree/0263052d14e2fc8399b9f6d0ef73e31054ae9427/Sample%20Code/Live%20Photos) | 2 |
| [immich-app/test-assets](https://github.com/immich-app/test-assets/tree/ee92ed3e9e209a07a8a6ed5e7f78e58f73f04034/formats/heic) | 1 |
| [0x20h/go-media-metadata](https://github.com/0x20h/go-media-metadata/tree/5c99c070a3a48a8e7aa4fea69ca07b9e103379eb/testdata/iphone) | 1 |

To cross-check your own files, expand a row in StillPair and compare its two identifiers with the output of this optional command.

```sh
exiftool -G1 -a -s -ContentIdentifier "IMG_4812.HEIC" "Sunset.MOV"
```

If the IDs agree but playback fails, check the media itself and the import path. If one value is absent, try an unmodified export. For a disagreement with ExifTool, [file a report](https://github.com/zare5/stillpair/issues/new/choose) with the field names and redacted identifiers.

## Automated tests

`npm test` needs Node.js 22+ and no installed packages. The [test fixtures](../test/fixtures.mjs) construct small metadata containers with invented IDs. Cases include both TIFF byte orders, split HEIF extents, nested QuickTime metadata, an unrelated UUID, a simulated 6 GiB movie and crossed filenames.

After a [build](../README.md#verify-or-build), `npm run test:browser` runs Chromium against the standalone file URL. Set the `BROWSERS` environment variable to `chromium,firefox,webkit` to run all three engines after installing them with Playwright. The tests check file selection, merging scans, search, filtering, exports, language switching, pagination, narrow screens and unexpected HTTP requests.

Chromium also tests dragging two loose files and a folder with 107 files into the local HTML. This exercises the browser's drag data store, including the case where older directory APIs fail on a `file://` page.

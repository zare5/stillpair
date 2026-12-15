import { analyze } from '../src/pairs.mjs'
import { fileKind } from '../src/metadata.mjs'

// Illustrative metadata only. The sample never reads from the user's device.
export function sample() {
  const ids = [
    '3F50AC78-304D-4006-B732-BC6E17750D77',
    '5A02A446-8EB3-4E34-8FA9-DC2B35387112',
    'B4427C3A-5230-4C5B-88E0-1E30BEB65D9E',
    'C7FAAD6F-C2C2-41C2-9B4F-496080352A0A',
    'D02BD374-46B8-4236-8847-AE2683BAB33C',
    'E895BA05-A5B0-4397-B3D6-83AFE0A073AE',
    'F70DC115-C01B-4445-A69F-FEB40F927F0B',
    '1AA859FE-7CDF-439C-8908-74CBDE39C813',
  ]
  const files = [
    ['Coast/IMG_4812.HEIC', 0], ['Videos/Sunset.MOV', 0],
    ['Trip/IMG_2068.JPG', 1], ['Trip/IMG_2068.MOV', 2],
    ['Coast/IMG_4820.HEIC', 3], ['Videos/IMG_5104.MOV', 4],
    ['Trip/IMG_2387.JPG', 5], ['Trip/Edited/IMG_2387.JPG', 5], ['Trip/IMG_2387.MOV', 5],
    ['Shared/Harbor.JPG'], ['Shared/Harbor.MOV', 6],
    ['Trip/IMG_2451.HEIC', 7], ['Trip/IMG_2451.MOV', 7],
    ['Trip/Map.JPG'], ['Coast/Panorama.HEIC'],
  ].map(([path, key]) => ({
    path, id: ids[key] ?? null, kind: fileKind(path), wrongKind: false,
    format: path.endsWith('.MOV') ? 'QuickTime' : path.endsWith('.JPG') ? 'JPEG' : 'HEIF',
  }))
  return analyze(files, 2)
}

/*
 * Build the store packages, with no dependencies:
 *   dist/chrome-edge.zip   Chrome Web Store and Microsoft Edge Add-ons
 *   dist/firefox.zip       addons.mozilla.org
 *
 * With --unpacked, also write dist/firefox/ for loading or testing directly.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");
const read = (file) => fs.readFileSync(path.join(ROOT, file));
const manifest = JSON.parse(read("manifest.json"));

const ICONS = Object.values(manifest.icons);
const FILES = [
  ...new Set([
    ...manifest.content_scripts.flatMap(({ js, css }) => [...js, ...css]),
    manifest.background.service_worker,
    manifest.action.default_popup,
    "popup.css",
    "popup.js",
    ...ICONS,
    "LICENSE",
  ]),
].sort();

/** Firefox runs background scripts instead of a service worker, and needs an id. */
function firefoxManifest() {
  const { minimum_chrome_version: _unused, ...shared } = manifest;
  return {
    ...shared,
    background: { scripts: ["config.js", manifest.background.service_worker] },
    browser_specific_settings: {
      gecko: {
        id: "classic-look@marcus-yap.github.io",
        strict_min_version: "140.0",
        data_collection_permissions: { required: ["none"] },
      },
    },
  };
}

/** A plain zip archive. Fixed timestamps make identical input give identical output. */
function zip(entries) {
  const DOS_DATE = (1 << 5) | 1; // 1980-01-01
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBytes = Buffer.from(name);
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0); // Version needed
    fields.writeUInt16LE(0x0800, 2); // UTF-8 names
    fields.writeUInt16LE(8, 4); // Deflate
    fields.writeUInt16LE(DOS_DATE, 8);
    fields.writeUInt32LE(zlib.crc32(data), 10);
    fields.writeUInt32LE(packed.length, 14);
    fields.writeUInt32LE(data.length, 18);
    fields.writeUInt16LE(nameBytes.length, 22);
    const header = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), fields, nameBytes, packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), fields, tail, nameBytes]));
    local.push(header);
    offset += header.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const entriesWith = (ownManifest) => [
  ["manifest.json", Buffer.from(`${JSON.stringify(ownManifest, null, 2)}\n`)],
  ...FILES.map((file) => [file, read(file)]),
];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
for (const [name, ownManifest] of [["chrome-edge", manifest], ["firefox", firefoxManifest()]]) {
  const archive = zip(entriesWith(ownManifest));
  fs.writeFileSync(path.join(DIST, `${name}.zip`), archive);
  console.log(`dist/${name}.zip  v${manifest.version}  ${(archive.length / 1024).toFixed(1)} KB  ${FILES.length + 1} files`);
}
if (process.argv.includes("--unpacked")) {
  for (const [file, data] of entriesWith(firefoxManifest())) {
    const target = path.join(DIST, "firefox", file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  console.log("dist/firefox/");
}

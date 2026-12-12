import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

export const REQUIRED_PLUGIN_FILES = [
  "plugin.json",
  "hooks.json",
  "dist/hook.mjs",
  "skills/open-in-editor/SKILL.md",
  "assets/logo.svg",
  "README.md",
];

export const OPTIONAL_PLUGIN_FILES = ["LICENSE"];

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Compute standard IEEE 802.3 CRC-32 checksum.
 * @param {Buffer} buf
 * @returns {number}
 */
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Create a deterministic, zero-dependency ZIP archive buffer.
 * @param {Array<{ name: string; content: Buffer; mode?: number }>} entries
 * @returns {Buffer}
 */
export function createZipBuffer(entries) {
  /** @type {Buffer[]} */
  const localParts = [];
  /** @type {Buffer[]} */
  const centralParts = [];
  let offset = 0;

  // Deterministic DOS timestamp: 2026-01-01 00:00:00
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const utf8Flag = 0x0800;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const content = entry.content;
    const compressed = deflateRawSync(content);
    const crc = crc32(content);
    const mode = entry.mode ?? 0o644;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(utf8Flag, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE((3 << 8) | 20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(utf8Flag, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(content.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

/**
 * Validate package.json, plugin.json, and hooks.json consistency.
 * @param {string} rootDir
 * @param {{ expectedVersion?: string }} [options]
 * @returns {{ name: string; version: string }}
 */
export function validateManifests(rootDir, options = {}) {
  const pkgPath = path.join(rootDir, "package.json");
  const pluginPath = path.join(rootDir, "plugin.json");
  const hooksPath = path.join(rootDir, "hooks.json");

  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const plugin = JSON.parse(readFileSync(pluginPath, "utf8"));
  JSON.parse(readFileSync(hooksPath, "utf8"));

  if (typeof plugin.name !== "string" || plugin.name.trim().length === 0) {
    throw new Error("plugin.json is missing a valid 'name' field.");
  }
  if (typeof plugin.version !== "string" || plugin.version.trim().length === 0) {
    throw new Error("plugin.json is missing a valid 'version' field.");
  }
  if (typeof plugin.description !== "string" || plugin.description.trim().length === 0) {
    throw new Error("plugin.json is missing a valid 'description' field.");
  }
  if (pkg.version !== plugin.version) {
    throw new Error(
      `Version mismatch: package.json has "${pkg.version}" but plugin.json has "${plugin.version}".`,
    );
  }

  if (options.expectedVersion) {
    const normalizedExpected = options.expectedVersion.replace(/^v/, "");
    if (plugin.version !== normalizedExpected) {
      throw new Error(
        `Expected version "${normalizedExpected}" does not match manifest version "${plugin.version}".`,
      );
    }
  }

  if (typeof plugin.logo === "string" && plugin.logo.length > 0) {
    const logoPath = path.join(rootDir, plugin.logo);
    if (!existsSync(logoPath)) {
      throw new Error(`Logo declared in plugin.json does not exist: ${plugin.logo}`);
    }
  }

  return { name: plugin.name, version: plugin.version };
}

/**
 * Package the built plugin into a nested release ZIP and SHA-256 checksum file.
 * @param {{ rootDir: string; outDir: string; expectedVersion?: string }} options
 * @returns {{ name: string; version: string; zipPath: string; sha256Path: string; sha256: string; entries: string[] }}
 */
export function packagePlugin({ rootDir, outDir, expectedVersion }) {
  const { name, version } = validateManifests(rootDir, { expectedVersion });

  /** @type {string[]} */
  const filesToInclude = [...REQUIRED_PLUGIN_FILES];
  for (const optionalFile of OPTIONAL_PLUGIN_FILES) {
    if (existsSync(path.join(rootDir, optionalFile))) {
      filesToInclude.push(optionalFile);
    }
  }

  /** @type {Array<{ name: string; content: Buffer; mode: number }>} */
  const zipEntries = [];
  for (const relPath of filesToInclude) {
    const fullPath = path.join(rootDir, relPath);
    if (!existsSync(fullPath)) {
      throw new Error(
        `Required plugin file is missing: ${relPath}. Run "pnpm build" before packaging.`,
      );
    }
    zipEntries.push({
      name: `${name}/${relPath.replaceAll("\\", "/")}`,
      content: readFileSync(fullPath),
      mode: 0o644,
    });
  }

  const zipBuffer = createZipBuffer(zipEntries);
  const sha256 = createHash("sha256").update(zipBuffer).digest("hex");

  mkdirSync(outDir, { recursive: true });
  const zipFileName = `${name}-v${version}.zip`;
  const zipPath = path.join(outDir, zipFileName);
  const sha256Path = path.join(outDir, `${zipFileName}.sha256`);

  writeFileSync(zipPath, zipBuffer);
  writeFileSync(sha256Path, `${sha256}  ${zipFileName}\n`, "utf8");

  return {
    name,
    version,
    zipPath,
    sha256Path,
    sha256,
    entries: zipEntries.map((e) => e.name),
  };
}

/**
 * Parse CLI arguments for direct invocation.
 * @param {string[]} argv
 */
function parseArgs(argv) {
  let outDir = "release";
  /** @type {string | undefined} */
  let expectedVersion;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out-dir" && argv[i + 1]) {
      outDir = argv[++i];
    } else if (arg === "--expected-version" && argv[i + 1]) {
      expectedVersion = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { outDir, expectedVersion };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { outDir, expectedVersion } = parseArgs(process.argv.slice(2));
  const result = packagePlugin({
    rootDir,
    outDir: path.resolve(rootDir, outDir),
    expectedVersion,
  });
  console.log(`Packaged ${path.relative(rootDir, result.zipPath)} (${result.entries.length} files)`);
  console.log(`SHA-256:  ${result.sha256}`);
}

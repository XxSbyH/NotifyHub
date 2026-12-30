import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const packageJsonPath = path.join(rootDir, "package.json");
const wranglerTomlPath = path.join(rootDir, "wrangler.toml");
const versionTsPath = path.join(rootDir, "src", "version.ts");
const changelogPath = path.join(rootDir, "CHANGELOG.md");

const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

function readUtf8(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function writeUtf8(filePath, content) {
  fs.writeFileSync(filePath, content, { encoding: "utf8" });
}

function readPackageVersion() {
  const pkg = JSON.parse(readUtf8(packageJsonPath));
  return pkg.version;
}

function readWranglerVersion() {
  const content = readUtf8(wranglerTomlPath);
  const match = content.match(/^VERSION\s*=\s*"([^"]+)"/m);
  return match ? match[1] : null;
}

function readSourceVersion() {
  const content = readUtf8(versionTsPath);
  const match = content.match(/export const APP_VERSION = "([^"]+)";/);
  return match ? match[1] : null;
}

function parseSemver(version) {
  const match = SEMVER_PATTERN.exec(version);
  if (!match) {
    throw new Error(`Invalid SemVer string: "${version}"`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function bumpVersion(current, releaseType) {
  const parsed = parseSemver(current);
  if (releaseType === "major") {
    return `${parsed.major + 1}.0.0`;
  }
  if (releaseType === "minor") {
    return `${parsed.major}.${parsed.minor + 1}.0`;
  }
  if (releaseType === "patch") {
    return `${parsed.major}.${parsed.minor}.${parsed.patch + 1}`;
  }
  throw new Error(`Unsupported release type: "${releaseType}" (expected patch | minor | major)`);
}

function syncVersionFiles(nextVersion) {
  parseSemver(nextVersion);

  // 1. package.json
  const pkg = JSON.parse(readUtf8(packageJsonPath));
  pkg.version = nextVersion;
  writeUtf8(packageJsonPath, `${JSON.stringify(pkg, null, 2)}\n`);

  // 2. wrangler.toml
  const wranglerContent = readUtf8(wranglerTomlPath);
  if (!/^VERSION\s*=\s*"[^"]+"/m.test(wranglerContent)) {
    throw new Error("Cannot locate VERSION variable in wrangler.toml");
  }
  const updatedWrangler = wranglerContent.replace(
    /^VERSION\s*=\s*"[^"]+"/m,
    `VERSION = "${nextVersion}"`,
  );
  writeUtf8(wranglerTomlPath, updatedWrangler);

  // 3. src/version.ts
  const versionTsContent = readUtf8(versionTsPath);
  if (!/export const APP_VERSION = "[^"]+";/.test(versionTsContent)) {
    throw new Error("Cannot locate APP_VERSION in src/version.ts");
  }
  const updatedVersionTs = versionTsContent.replace(
    /export const APP_VERSION = "[^"]+";/,
    `export const APP_VERSION = "${nextVersion}";`,
  );
  writeUtf8(versionTsPath, updatedVersionTs);

  // 4. CHANGELOG.md
  const today = new Date().toISOString().slice(0, 10);
  if (fs.existsSync(changelogPath)) {
    const changelog = readUtf8(changelogPath);
    if (!changelog.includes(`## [${nextVersion}]`)) {
      const sectionHeader = `## [${nextVersion}] - ${today}\n\n### Changed\n- TODO: 补充本次版本更新说明\n`;
      if (changelog.includes("## [Unreleased]")) {
        const updatedChangelog = changelog.replace(
          "## [Unreleased]",
          `## [Unreleased]\n\n${sectionHeader}`,
        );
        writeUtf8(changelogPath, updatedChangelog);
      } else {
        writeUtf8(changelogPath, `${sectionHeader}\n${changelog}`);
      }
    }
  }
}

function runCheck() {
  const pkgVersion = readPackageVersion();
  const wranglerVersion = readWranglerVersion();
  const sourceVersion = readSourceVersion();

  parseSemver(pkgVersion);

  const mismatches = [];
  if (wranglerVersion !== pkgVersion) {
    mismatches.push(`wrangler.toml (${wranglerVersion}) != package.json (${pkgVersion})`);
  }
  if (sourceVersion !== pkgVersion) {
    mismatches.push(`src/version.ts (${sourceVersion}) != package.json (${pkgVersion})`);
  }

  if (mismatches.length > 0) {
    console.error("Version mismatch detected:");
    for (const item of mismatches) {
      console.error(`  - ${item}`);
    }
    console.error(`Run "node scripts/version.mjs set ${pkgVersion}" to synchronize.`);
    process.exit(1);
  }

  console.log(`Version check passed: v${pkgVersion}`);
}

const [, , command, arg] = process.argv;

if (command === "check") {
  runCheck();
} else if (command === "bump") {
  const current = readPackageVersion();
  const next = bumpVersion(current, arg);
  syncVersionFiles(next);
  console.log(`Version bumped: ${current} -> ${next}`);
} else if (command === "set") {
  if (!arg) {
    console.error("Usage: node scripts/version.mjs set <x.y.z>");
    process.exit(1);
  }
  syncVersionFiles(arg);
  console.log(`Version synchronized to: ${arg}`);
} else {
  console.error("Usage: node scripts/version.mjs <check | bump <patch|minor|major> | set <x.y.z>>");
  process.exit(1);
}

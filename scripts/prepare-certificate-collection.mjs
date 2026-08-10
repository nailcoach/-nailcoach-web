import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const projectRoot = process.cwd();
const archivePartsDirectory = join(
  projectRoot,
  "assets",
  "about-irina-certificates",
);
const certificatesDirectory = join(
  projectRoot,
  "public",
  "about-irina",
  "certificates",
);
const collectionDirectory = join(certificatesDirectory, "full-collection");
const expectedDocumentCount = 141;
const certificatePattern = /^certificate-\d{3}\.(?:jpg|png)$/;

function listValidCertificates() {
  try {
    return readdirSync(collectionDirectory)
      .filter((name) => certificatePattern.test(name))
      .filter((name) => statSync(join(collectionDirectory, name)).size > 0)
      .sort();
  } catch {
    return [];
  }
}

const existingCertificates = listValidCertificates();
if (existingCertificates.length === expectedDocumentCount) {
  process.exit(0);
}

const archiveParts = readdirSync(archivePartsDirectory)
  .filter((name) => /^collection\.tar\.part-\d{2}$/.test(name))
  .sort();

if (archiveParts.length === 0) {
  throw new Error("Certificate collection archive parts were not found.");
}

const temporaryArchive = join(
  tmpdir(),
  `nailcoach-certificate-collection-${process.pid}.tar`,
);

try {
  writeFileSync(temporaryArchive, Buffer.alloc(0));
  for (const part of archiveParts) {
    appendFileSync(
      temporaryArchive,
      readFileSync(join(archivePartsDirectory, part)),
    );
  }

  const archiveEntries = execFileSync("tar", ["-tf", temporaryArchive], {
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);

  if (
    archiveEntries.length === 0 ||
    archiveEntries.some(
      (entry) =>
        entry.includes("..") ||
        (entry !== "full-collection/" &&
          !entry.startsWith("full-collection/")),
    )
  ) {
    throw new Error("Certificate collection archive contains an invalid path.");
  }

  rmSync(collectionDirectory, { force: true, recursive: true });
  mkdirSync(certificatesDirectory, { recursive: true });
  execFileSync(
    "tar",
    ["-xf", temporaryArchive, "-C", certificatesDirectory],
    { stdio: "inherit" },
  );

  const extractedCertificates = listValidCertificates();
  if (
    extractedCertificates.length !== expectedDocumentCount ||
    extractedCertificates[0] !== "certificate-001.png" ||
    extractedCertificates.at(-1) !== "certificate-141.png"
  ) {
    throw new Error(
      `Expected ${expectedDocumentCount} certificate images after extraction; found ${extractedCertificates.length}.`,
    );
  }
} finally {
  rmSync(temporaryArchive, { force: true });
}

// Fails fast when the release job's toolchain cannot use npm Trusted Publishing, instead of
// letting the publish step fail later with a registry error that looks like a missing package.
//
// npm documents the floor: npm CLI 11.5.1 or later and Node 22.14.0 or later
// (https://docs.npmjs.com/trusted-publishers). `--print` reports the versions without judging
// them, for use outside the release job.
import { execFileSync } from "node:child_process";

const MINIMUM = { node: [22, 14, 0], npm: [11, 5, 1] };

/** @param {string} version */
export function parseVersion(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim());

  if (match === null) {
    throw new Error(`Cannot read a version from "${version}".`);
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * @param {readonly number[]} actual
 * @param {readonly number[]} minimum
 */
export function atLeast(actual, minimum) {
  for (let index = 0; index < minimum.length; index += 1) {
    const difference = (actual[index] ?? 0) - (minimum[index] ?? 0);

    if (difference !== 0) {
      return difference > 0;
    }
  }

  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const found = {
    node: process.version,
    npm: execFileSync("npm", ["--version"], {
      encoding: "utf8",
      shell: process.platform === "win32",
    }),
  };
  const problems = Object.entries(MINIMUM)
    .filter(([tool, minimum]) => !atLeast(parseVersion(found[tool]), minimum))
    .map(([tool, minimum]) => `${tool} ${found[tool].trim()} is older than ${minimum.join(".")}`);

  console.log(`node ${found.node.trim()}, npm ${found.npm.trim()}`);

  if (problems.length > 0 && !process.argv.includes("--print")) {
    console.error(`npm Trusted Publishing is not available: ${problems.join("; ")}.`);
    process.exit(1);
  }
}

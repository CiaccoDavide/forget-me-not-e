import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANDROID_APPLICATION_ID, androidVersionCode } from "./androidVersion";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(androidVersionCode("1.46.0") === 1_046_000, "1.46.0 → 1046000");
assert(androidVersionCode("0.1.2") === 1_002, "0.1.2");
assert(androidVersionCode("2.0.0") === 2_000_000, "2.0.0");
assert(androidVersionCode("1.46.0-beta.1") === 1_046_000, "prerelease ignored");

let threw = false;
try {
  androidVersionCode("nope");
} catch {
  threw = true;
}
assert(threw, "rejects junk");

assert(
  ANDROID_APPLICATION_ID === "com.davidecondense.forgetmenote",
  "applicationId matches desktop identifier",
);

const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
  version: string;
};
const conf = JSON.parse(
  readFileSync(join(process.cwd(), "src-tauri/tauri.conf.json"), "utf8"),
) as { version: string; identifier: string };
assert(pkg.version === conf.version, "package.json and tauri.conf.json version match");
assert(conf.identifier === ANDROID_APPLICATION_ID, "tauri identifier === applicationId");

const expected = androidVersionCode(pkg.version);
const propsPath = join(process.cwd(), "src-tauri/gen/android/app/tauri.properties");
try {
  const props = readFileSync(propsPath, "utf8");
  const code = /tauri\.android\.versionCode=(\d+)/.exec(props)?.[1];
  const name = /tauri\.android\.versionName=(.+)/.exec(props)?.[1]?.trim();
  if (code != null) {
    assert(
      Number(code) === expected,
      `tauri.properties versionCode ${code} !== ${expected} from ${pkg.version}`,
    );
  }
  if (name != null) {
    assert(name === pkg.version, `tauri.properties versionName ${name} !== ${pkg.version}`);
  }
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
}

const gradle = readFileSync(
  join(process.cwd(), "src-tauri/gen/android/app/build.gradle.kts"),
  "utf8",
);
assert(
  gradle.includes(`applicationId = "${ANDROID_APPLICATION_ID}"`),
  "gradle applicationId",
);

console.log("androidVersion.selftest.ts: ok");

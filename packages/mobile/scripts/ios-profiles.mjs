// Gets an iPhone build's App Store provisioning profiles, so Xcode signs it with the Apple
// Distribution certificate from the secrets. Left to itself Xcode asks Apple to sign in the cloud,
// which only an App Store Connect key with the Admin role may do.
//
//   node packages/mobile/scripts/ios-profiles.mjs com.dwarsbit.binder com.dwarsbit.binder.share
//
// The app's bundle ID first, then its extensions'. Runs in the phone workflow (phone.yml), in the
// app's folder. It keeps one profile for each at Apple, "<bundle ID> releases", and makes a new one
// when the certificate or what the app may do has changed.
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createPrivateKey, sign, X509Certificate } from "node:crypto";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

const API = process.env.APPLE_API ?? "https://api.appstoreconnect.apple.com";
const EXPORT_OPTIONS = "src-tauri/gen/apple/ExportOptions.plist";

/** @param {string} message @returns {never} */
function stop(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

/** @param {string} name */
function setting(name) {
  return process.env[name] || stop(`${name} is missing`);
}

function bearer() {
  const iat = Math.floor(Date.now() / 1000);
  const part = (/** @type {object} */ value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${part({ alg: "ES256", kid: setting("APPLE_API_KEY"), typ: "JWT" })}.${part(
    {
      iss: setting("APPLE_API_ISSUER"),
      iat,
      exp: iat + 10 * 60,
      aud: "appstoreconnect-v1",
    },
  )}`;
  const signature = sign("sha256", Buffer.from(unsigned), {
    key: createPrivateKey(readFileSync(setting("APPLE_API_KEY_PATH"), "utf8")),
    dsaEncoding: "ieee-p1363",
  });
  return `${unsigned}.${signature.toString("base64url")}`;
}

const token = bearer();

/**
 * @param {string} method
 * @param {string} path
 * @param {{ query?: Record<string, string>, body?: unknown }} [options]
 * @returns {Promise<any>}
 */
async function call(method, path, { query, body } = {}) {
  const url = new URL(path, API);
  for (const [name, value] of Object.entries(query ?? {}))
    url.searchParams.set(name, value);
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    let why = text;
    try {
      why = JSON.parse(text)
        .errors.map((/** @type {any} */ e) => e.detail ?? e.title)
        .join(" ");
    } catch {
      // Not Apple's usual answer: show it as it is.
    }
    stop(`Apple answered ${res.status} to ${method} ${url.pathname}: ${why}`);
  }
  return text ? JSON.parse(text) : null;
}

/** The certificate in the `.p12` file, in base64 as Apple's API gives it. */
function certificate() {
  const folder = mkdtempSync(join(tmpdir(), "certificate-"));
  try {
    const file = join(folder, "distribution.p12");
    writeFileSync(file, Buffer.from(setting("IOS_CERTIFICATE"), "base64"));
    setting("IOS_CERTIFICATE_PASSWORD");
    // macOS's own openssl: it still reads the old encryption Xcode exports with.
    const pem = execFileSync(
      process.env.OPENSSL ?? "/usr/bin/openssl",
      // prettier-ignore
      ["pkcs12", "-in", file, "-clcerts", "-nokeys", "-passin", "env:IOS_CERTIFICATE_PASSWORD"],
      { encoding: "utf8" },
    );
    const x509 = new X509Certificate(pem.slice(pem.indexOf("-----BEGIN")));
    if (!x509.subject.includes("Apple Distribution"))
      stop("APPLE_DISTRIBUTION_CERTIFICATE isn't an Apple Distribution certificate");
    if (new Date(x509.validTo) < new Date())
      stop(`APPLE_DISTRIBUTION_CERTIFICATE expired on ${x509.validTo}`);
    return x509.raw.toString("base64");
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/** @param {string} content base64 */
async function certificateId(content) {
  const { data } = await call("GET", "/v1/certificates", { query: { limit: "200" } });
  const found = data.find(
    (/** @type {any} */ c) => c.attributes.certificateContent === content,
  );
  return (
    found?.id ??
    stop("Apple doesn't know APPLE_DISTRIBUTION_CERTIFICATE: was it revoked?")
  );
}

/**
 * The profile of one bundle ID, made when there is none that works.
 * @param {string} bundleId
 * @param {string} certificate its id at Apple
 * @returns {Promise<{ uuid: string, profileContent: string }>}
 */
async function profile(bundleId, certificate) {
  const name = `${bundleId} releases`;
  const { data } = await call("GET", "/v1/profiles", {
    query: { "filter[name]": name, include: "certificates", limit: "200" },
  });
  // The filter also finds names that only contain this one.
  for (const old of data) {
    if (old.attributes.name !== name) continue;
    const signsWithOurs = old.relationships.certificates.data?.some(
      (/** @type {any} */ c) => c.id === certificate,
    );
    if (
      signsWithOurs &&
      old.attributes.profileState === "ACTIVE" &&
      old.attributes.profileType === "IOS_APP_STORE" &&
      new Date(old.attributes.expirationDate) > new Date()
    )
      return old.attributes;
    await call("DELETE", `/v1/profiles/${old.id}`);
  }
  const bundles = await call("GET", "/v1/bundleIds", {
    query: { "filter[identifier]": bundleId, limit: "200" },
  });
  const bundle =
    bundles.data.find((/** @type {any} */ b) => b.attributes.identifier === bundleId) ??
    stop(`${bundleId} isn't registered at Apple`);
  const made = await call("POST", "/v1/profiles", {
    body: {
      data: {
        type: "profiles",
        attributes: { name, profileType: "IOS_APP_STORE" },
        relationships: {
          bundleId: { data: { type: "bundleIds", id: bundle.id } },
          certificates: { data: [{ type: "certificates", id: certificate }] },
        },
      },
    },
  });
  console.log(`Made the profile "${name}"`);
  return made.data.attributes;
}

const bundleIds = process.argv.slice(2);
if (!bundleIds.length) stop("Give the app's bundle ID, then its extensions'");

const ours = await certificateId(certificate());
const folder = join(homedir(), "Library/MobileDevice/Provisioning Profiles");
mkdirSync(folder, { recursive: true });
/** @type {string[]} */
const entries = [];
for (const [index, bundleId] of bundleIds.entries()) {
  const { uuid, profileContent } = await profile(bundleId, ours);
  writeFileSync(
    join(folder, `${uuid}.mobileprovision`),
    Buffer.from(profileContent, "base64"),
  );
  entries.push(`        <key>${bundleId}</key>\n        <string>${uuid}</string>`);
  // Tauri reads the app's own profile from the environment, and switches to signing by hand.
  if (index === 0 && process.env.GITHUB_ENV)
    appendFileSync(
      process.env.GITHUB_ENV,
      `IOS_MOBILE_PROVISION=${profileContent.replace(/\s/g, "")}\n`,
    );
  console.log(`${bundleId}: ${uuid}`);
}
// Tauri adds the method, the team and the certificate, and keeps the extensions' profiles.
writeFileSync(
  EXPORT_OPTIONS,
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>method</key>
    <string>app-store-connect</string>
    <key>provisioningProfiles</key>
    <dict>
${entries.join("\n")}
    </dict>
</dict>
</plist>
`,
);

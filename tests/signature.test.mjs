import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)).replace(/\/?$/, "/");
const read = (rel) => readFileSync(root + rel);
const LOGO_URL = "https://thespartancapitalgroup.com/wp-content/uploads/2026/12/scg-email-logo-2x.png";
const FAMILY = ["Spartan Strategies", "Vitarmis", "Spartan Advisory Solutions"];
const ADDRESS = "7550 S. Saginaw, Grand Blanc, MI 48439";
const DOWNLOAD_DIR = "/tmp/scg-signature-downloads";

const ASSET_SHA256 = {
  "assets/apple-touch-icon.png": "b22ed1692b2a0cf28e74c431f2a9c266f776f4aa30c40e80fa08510945d6163b",
  "assets/favicon-32.png": "f0ded25d69a5992a5673f86e94697abc8f662f5563933cf0a43e50fd19bf5bb8",
  "assets/scg-logo.svg": "0ac8736c7e3c11e88e5c5419b01667bcf2c7cdbc9c5154c03cfada4d30160efc",
  "assets/spartan-advisory-solutions-signature-logo-2x.png": "a68d332d784bd4d99f7a87459ad3426fa17d7299aa8142e343e9489e3ca723d5",
  "assets/spartan-capital-group-signature-logo-2x.png": "08cdf4d92d46a9b82886be754c59cbeeeb53f3e35181c0fa30cff07282a966fa",
  "assets/spartan-strategies-signature-logo-2x.png": "e8c4f53bb62f7f7ac689321b65f75cd8cc6ceb4604c444af6969d3f535046833",
  "assets/vitarmis-signature-logo-2x.png": "ac73a39212659c78ae61cf20c175f2c5c47489c2965a0a5b483176a62a7f821f",
  "email/talent-advantage/banner@2x.png": "0a89610e2eca461adb4338cc13277169914a209304055a7eb9b0e5408e8d5c1b",
  "email/talent-advantage/scg-logo.png": "08cdf4d92d46a9b82886be754c59cbeeeb53f3e35181c0fa30cff07282a966fa",
};

const KURTIS_TEXT = [
  "Kurtis C. Hine, Sr.",
  "Founder and CEO | Spartan Capital Group",
  ADDRESS,
  "Direct 248-525-4050 | Toll-free 800-340-9118",
  "Kurtis.Hine@thespartancapitalgroup.com",
  "thespartancapitalgroup.com | LinkedIn",
  "Spartan Strategies | Vitarmis | Spartan Advisory Solutions",
].join("\n");

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function assertEqual(actual, expected, label) {
  if (actual === expected) return;
  let i = 0;
  const n = Math.min(actual.length, expected.length);
  while (i < n && actual[i] === expected[i]) i++;
  throw new Error(
    label + " mismatch at " + i + " (actual " + actual.length + ", expected " + expected.length + ")\n" +
    "actual:   " + JSON.stringify(actual.slice(Math.max(0, i - 70), i + 90)) + "\n" +
    "expected: " + JSON.stringify(expected.slice(Math.max(0, i - 70), i + 90))
  );
}

function familyOrder(html, label) {
  const idx = FAMILY.map((name) => html.indexOf(name));
  if (idx.some((i) => i < 0) || idx[0] > idx[1] || idx[1] > idx[2]) {
    throw new Error(label + " family order is " + JSON.stringify(idx));
  }
}

function rejectBanned(text, label) {
  if (/pinnacle/i.test(text)) throw new Error(label + " names Pinnacle");
  if (/#05c1ed/i.test(text)) throw new Error(label + " uses the cyan accent");
  if (text.includes("\u2014") || text.includes("\u2013")) throw new Error(label + " contains an em or en dash");
}

function near(actual, expected, label) {
  if (Math.abs(actual - expected) > 1) throw new Error(label + " is " + actual + ", expected " + expected);
}

function checkStatic() {
  for (const [rel, hex] of Object.entries(ASSET_SHA256)) {
    const got = sha256(read(rel));
    if (got !== hex) throw new Error(rel + " hash changed: " + got);
  }
  read(".nojekyll");
  const page = read("index.html").toString("utf8");
  rejectBanned(page, "index.html");
  if (!page.includes(LOGO_URL)) throw new Error("generator is missing the hosted logo URL");
  if (!page.includes('rel="icon"') || !page.includes("assets/favicon-32.png")) throw new Error("favicon link was dropped");
  if (!page.includes("assets/apple-touch-icon.png")) throw new Error("apple touch icon was dropped");
  if (!page.includes('name="robots" content="noindex, nofollow"')) throw new Error("noindex tag was dropped");
  if (!page.includes(">SPARTAN CAPITAL GROUP<") && !page.includes('alt="Spartan Capital Group"')) throw new Error("page lost the full brand name");
  if (page.includes("OUR FAMILY OF COMPANIES")) throw new Error("family eyebrow is still in the generator");
  if (page.includes("North American Headquarters")) throw new Error("headquarters prefix is still in the generator");
  if (!page.includes('width="118" height="40"')) throw new Error("logo is not 118 by 40");
  if (!page.includes("https://vitarmis.com/")) throw new Error("Vitarmis link was dropped");
  if (!page.includes("tagline:false")) throw new Error("tagline is not off by default");
  for (const id of ["btnRich", "btnCode", "btnDl", "btnPlain", "themeLight", "themeDark"]) {
    if (!page.includes('id="' + id + '"')) throw new Error("missing control " + id);
  }
  familyOrder(page, "index.html");
  const fixture = read("tests/fixtures/kurtis-concept5.html").toString("utf8").trim();
  rejectBanned(fixture, "fixture");
  familyOrder(fixture, "fixture");
  if (fixture.includes("OUR FAMILY OF COMPANIES") || fixture.includes("PLACING PEOPLE FIRST") || fixture.includes("North American Headquarters")) {
    throw new Error("fixture still has a removed line");
  }
  if (!fixture.includes('src="' + LOGO_URL + '"')) throw new Error("fixture logo URL changed");
  if (!fixture.includes('width="118" height="40"')) throw new Error("fixture logo size changed");
  if (!fixture.includes('alt="Spartan Capital Group"')) throw new Error("fixture logo alt text changed");
  if (!fixture.includes(">Spartan Capital Group<")) throw new Error("fixture brand name changed");
  if (!fixture.includes(">" + ADDRESS + "<")) throw new Error("fixture address changed");
  if (!fixture.includes('href="https://vitarmis.com/"')) throw new Error("fixture Vitarmis link changed");
  if (!fixture.includes("background-color:#234F59")) throw new Error("fixture accent color changed");
  if (!fixture.includes("background-color:#CBCDCE")) throw new Error("fixture hairline color changed");
  if (!fixture.includes('height="16"')) throw new Error("fixture lost the 16px spacer above the hairline");
  if (!fixture.includes("padding:10px 0 0 0")) throw new Error("fixture lost the 10px space below the hairline");
  if (!fixture.includes("padding:12px 0 0 0")) throw new Error("fixture lost the 12px space above the logo");
}

function startServer() {
  const types = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml" };
  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith("/")) p += "index.html";
      const data = read(p.slice(1));
      res.writeHead(200, { "content-type": types[extname(p)] || "application/octet-stream" });
      res.end(data);
    } catch (e) {
      res.writeHead(404);
      res.end(String(e));
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function withPage(server, fn) {
  const port = server.address().port;
  const profile = "/tmp/sig-test-chrome-" + process.pid;
  rmSync(profile, { recursive: true, force: true });
  const chrome = spawn("/usr/bin/google-chrome", [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    "--hide-scrollbars", "--no-first-run", "--disable-extensions", "--remote-debugging-port=0",
    "--user-data-dir=" + profile, "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let dbg = "";
  const problems = [];
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Chrome did not open a DevTools port\n" + dbg)), 15000);
      chrome.stderr.on("data", (d) => {
        dbg += d;
        const m = dbg.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(t); resolve(m[1]); }
      });
    });
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let seq = 0;
    const pending = new Map();
    const queue = [];
    const waiting = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Runtime.exceptionThrown") problems.push("exception: " + JSON.stringify(msg.params.exceptionDetails || msg.params));
      if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning")) {
        const text = (msg.params.args || []).map((a) => a.value || a.description || "").join(" ");
        problems.push(msg.params.type + ": " + text);
      }
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); return; }
      if (!msg.method) return;
      const slot = waiting.findIndex((w) => w.pred(msg));
      if (slot >= 0) waiting.splice(slot, 1)[0].resolve(msg);
      else queue.push(msg);
    };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (msg) => {
        pending.delete(id);
        if (msg.error) reject(new Error(method + " " + JSON.stringify(msg.error)));
        else resolve(msg.result);
      });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      ws.send(JSON.stringify(payload));
    });
    const waitEvent = (pred, timeout = 10000) => {
      const idx = queue.findIndex(pred);
      if (idx >= 0) return Promise.resolve(queue.splice(idx, 1)[0]);
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timed out waiting for a browser event")), timeout);
        waiting.push({ pred, resolve: (msg) => { clearTimeout(t); resolve(msg); } });
      });
    };
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await call("Page.enable");
    await call("Runtime.enable");
    await call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1400, deviceScaleFactor: 1, mobile: false });
    await call("Page.navigate", { url: "http://127.0.0.1:" + port + "/index.html" });
    await waitEvent((m) => m.method === "Page.loadEventFired");
    const evaljs = async (expression) => {
      const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    await fn({ port, call, evaljs, send, problems });
    ws.close();
  } finally {
    chrome.kill();
  }
}

async function clickAndReadHint(evaljs, id) {
  return evaljs(`new Promise((resolve) => {
    const hint = document.getElementById("hint");
    const done = () => { obs.disconnect(); resolve(hint.textContent); };
    const obs = new MutationObserver(() => { if (hint.textContent) done(); });
    obs.observe(hint, { childList: true, characterData: true, subtree: true });
    document.getElementById(${JSON.stringify(id)}).click();
    setTimeout(done, 3000);
  })`);
}

async function shot(call, file) {
  const metrics = await call("Page.getLayoutMetrics");
  const size = metrics.cssContentSize || metrics.contentSize;
  const data = await call("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: size.width, height: Math.min(size.height, 2400), scale: 1 },
  });
  writeFileSync(file, Buffer.from(data.data, "base64"));
}

async function main() {
  checkStatic();
  const fixture = read("tests/fixtures/kurtis-concept5.html").toString("utf8").trim();
  rmSync(DOWNLOAD_DIR, { recursive: true, force: true });
  mkdirSync(DOWNLOAD_DIR, { recursive: true });
  const server = await startServer();
  try {
    await withPage(server, async ({ port, call, evaljs, send, problems }) => {
      await send("Browser.grantPermissions", {
        origin: "http://127.0.0.1:" + port,
        permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
      });
      await send("Browser.setDownloadBehavior", {
        behavior: "allow",
        downloadPath: DOWNLOAD_DIR,
        eventsEnabled: true,
      });

      const logo = await evaljs(`new Promise((resolve) => {
        const img = document.querySelector("#sig img");
        const finish = () => resolve({
          src: img.getAttribute("src"),
          width: img.naturalWidth,
          height: img.naturalHeight,
          boxW: img.getBoundingClientRect().width,
          boxH: img.getBoundingClientRect().height,
          alt: img.alt
        });
        if (img.complete) finish();
        else { img.addEventListener("load", finish, { once: true }); img.addEventListener("error", finish, { once: true }); }
      })`);
      if (logo.src !== LOGO_URL) throw new Error("preview logo src is " + logo.src);
      if (logo.width !== 236 || logo.height !== 80) throw new Error("logo natural size is " + logo.width + "x" + logo.height);
      if (Math.abs(logo.boxW - 118) > 1 || Math.abs(logo.boxH - 40) > 1) throw new Error("logo box is " + logo.boxW + "x" + logo.boxH);
      if (logo.alt !== "Spartan Capital Group") throw new Error("preview logo alt is " + logo.alt);

      if (await evaljs("document.getElementById('f-tagline').checked")) throw new Error("tagline is on by default");
      const html = await evaljs("sigTable(state, false)");
      const plain = await evaljs("sigText(state)");
      assertEqual(html, fixture, "kurtis html");
      assertEqual(plain, KURTIS_TEXT, "kurtis plain");
      if (await evaljs("sigFileName(state.name)") !== "kurtis-hine-scg-signature.html") throw new Error("unexpected file name");
      familyOrder(html, "output");
      rejectBanned(html, "output");
      for (const banned of ["OUR FAMILY OF COMPANIES", "PLACING PEOPLE FIRST", "North American Headquarters", "Pinnacle"]) {
        if (html.includes(banned)) throw new Error("signature still contains " + banned);
      }
      const doc = await evaljs("sigDoc(state)");
      if (!doc.includes("prefers-color-scheme: dark") || !doc.includes("[data-ogsc]")) throw new Error("downloaded document lost dark-mode CSS");
      if (!doc.includes(html)) throw new Error("downloaded document lost the signature table");

      const preview = await evaljs("document.getElementById('sig').innerText");
      for (const bit of ["Kurtis C. Hine, Sr.", "Founder and CEO", "Spartan Capital Group", ADDRESS, "Spartan Strategies", "Vitarmis", "Spartan Advisory Solutions", "Healthcare Talent"]) {
        if (!preview.includes(bit)) throw new Error("preview missing " + bit);
      }
      if (preview.includes("PLACING PEOPLE FIRST") || preview.includes("OUR FAMILY") || preview.includes("North American")) {
        throw new Error("preview still shows a removed line: " + preview);
      }

      const metrics = await evaljs(`(() => {
        const r = (el) => el.getBoundingClientRect();
        const name = r(document.querySelector("#sig .sig-name"));
        const accent = r(document.querySelector("#sig .sig-accent"));
        const rule = r(document.querySelector("#sig .sig-rule"));
        const logo = r(document.querySelector("#sig img"));
        const cell = (text) => r([...document.querySelectorAll("#sig td")].find((td) => td.childNodes.length === 1 && td.textContent.trim() === text));
        const strat = cell("Spartan Strategies");
        const advisory = cell("Spartan Advisory Solutions");
        const table = r(document.querySelector("#sig table"));
        return {
          accentFromName: accent.top - name.top,
          accentW: accent.width,
          accentH: accent.height,
          ruleH: rule.height,
          familyFromRule: strat.top - rule.bottom,
          logoFromFamily: logo.top - advisory.bottom,
          tableW: table.width,
          accentColor: getComputedStyle(document.querySelector("#sig .sig-accent")).backgroundColor,
          ruleColor: getComputedStyle(document.querySelector("#sig .sig-rule")).backgroundColor,
          linkColor: getComputedStyle(document.querySelector("#sig .sig-link")).color
        };
      })()`);
      near(metrics.accentFromName, 57, "accent offset");
      near(metrics.accentW, 40, "accent width");
      near(metrics.accentH, 2, "accent height");
      near(metrics.ruleH, 1, "hairline height");
      near(metrics.familyFromRule, 10, "space below hairline");
      near(metrics.logoFromFamily, 12, "space above logo");
      near(metrics.tableW, 440, "signature width");
      if (metrics.accentColor !== "rgb(35, 79, 89)") throw new Error("accent color " + metrics.accentColor);
      if (metrics.ruleColor !== "rgb(203, 205, 206)") throw new Error("hairline color " + metrics.ruleColor);
      if (metrics.linkColor !== "rgb(0, 118, 166)") throw new Error("link color " + metrics.linkColor);

      const richHint = await clickAndReadHint(evaljs, "btnRich");
      if (!richHint.startsWith("Copied")) throw new Error("rich copy hint: " + richHint);
      const clip = await evaljs(`(async () => {
        const items = await navigator.clipboard.read();
        const out = {};
        for (const item of items) for (const type of item.types) out[type] = await (await item.getType(type)).text();
        return out;
      })()`);
      if (!clip["text/html"] || !clip["text/html"].includes(LOGO_URL)) throw new Error("clipboard html missing logo");
      if (clip["text/plain"] !== KURTIS_TEXT) throw new Error("clipboard plain text mismatch");
      const codeHint = await clickAndReadHint(evaljs, "btnCode");
      if (codeHint !== "HTML copied.") throw new Error("html copy hint: " + codeHint);
      assertEqual(await evaljs("navigator.clipboard.readText()"), fixture, "copied html");
      const plainHint = await clickAndReadHint(evaljs, "btnPlain");
      if (plainHint !== "Plain-text signature copied.") throw new Error("plain copy hint: " + plainHint);
      const dlHint = await clickAndReadHint(evaljs, "btnDl");
      if (!dlHint.includes("kurtis-hine-scg-signature.html")) throw new Error("download hint: " + dlHint);
      const saved = DOWNLOAD_DIR + "/kurtis-hine-scg-signature.html";
      let downloaded = "";
      for (let i = 0; i < 20; i++) {
        try { downloaded = readFileSync(saved, "utf8"); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
      }
      if (!downloaded.includes(html) || !downloaded.includes("prefers-color-scheme: dark")) throw new Error("downloaded file is not the Concept 5 document");

      await evaljs("document.getElementById('themeDark').click()");
      const dark = await evaljs("getComputedStyle(document.querySelector('#sig .sig-name')).color");
      if (dark !== "rgb(241, 245, 246)") throw new Error("dark name color " + dark);
      await evaljs("document.getElementById('themeLight').click()");

      await evaljs("document.getElementById('btnBlank').click()");
      const disabled = await evaljs(`["btnRich","btnCode","btnDl","btnPlain"].every((id) => document.getElementById(id).disabled)`);
      if (!disabled) throw new Error("blank form left the copy buttons enabled");
      await evaljs("document.getElementById('btnKurtis').click()");
      assertEqual(await evaljs("sigTable(state, false)"), fixture, "reset kurtis");

      await evaljs(`(() => {
        const set = (id, value) => {
          const el = document.getElementById(id);
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        };
        set("f-name", "Tom & <Jen>");
        set("f-title", 'VP "East"');
        set("f-email", "tom.jen@thespartancapitalgroup.com");
        set("f-direct", "3135550199");
        set("f-secPhone", "");
        set("f-linkedin", "");
        set("f-location", "");
        const tag = document.getElementById("f-tagline");
        tag.checked = true;
        tag.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`);
      const escaped = await evaljs("sigTable(state, false)");
      if (!escaped.includes("Tom &amp; &lt;Jen&gt;")) throw new Error("name was not escaped");
      if (!escaped.includes("VP &quot;East&quot;")) throw new Error("title was not escaped");
      if (!escaped.includes("PLACING PEOPLE FIRST")) throw new Error("tagline did not turn on");
      if (escaped.includes("Toll-free") || escaped.includes("LinkedIn") || escaped.includes(ADDRESS)) throw new Error("optional rows stayed in the signature");
      if (!escaped.includes("tel:+13135550199")) throw new Error("direct phone was not linked");
      familyOrder(escaped, "escaped");
      rejectBanned(escaped, "escaped");
      await evaljs("document.getElementById('btnKurtis').click()");

      await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      const mobile = await evaljs(`(() => {
        const form = document.querySelector("section[aria-label='Your details']").getBoundingClientRect();
        const preview = document.querySelector("section[aria-label='Preview and actions']").getBoundingClientRect();
        return {
          previewBelow: preview.top >= form.bottom - 2,
          scroll: document.documentElement.scrollWidth,
          inner: window.innerWidth,
          nav: getComputedStyle(document.querySelector(".nav")).display
        };
      })()`);
      if (!mobile.previewBelow) throw new Error("mobile layout is still side by side");
      if (mobile.scroll > mobile.inner + 1) throw new Error("mobile page overflows: " + JSON.stringify(mobile));
      if (mobile.nav !== "none") throw new Error("mobile still shows the mail sidebar");
      await shot(call, "/tmp/concept5-mobile.png");

      await call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1400, deviceScaleFactor: 1, mobile: false });
      const desktop = await evaljs(`(() => {
        const form = document.querySelector("section[aria-label='Your details']").getBoundingClientRect();
        const preview = document.querySelector("section[aria-label='Preview and actions']").getBoundingClientRect();
        return { sideBySide: preview.left >= form.right - 2 && Math.abs(preview.top - form.top) < 8 };
      })()`);
      if (!desktop.sideBySide) throw new Error("desktop layout did not sit the preview beside the form");
      await shot(call, "/tmp/concept5-desktop.png");

      const noisy = problems.filter((line) => !/Download is starting|favicon/i.test(line));
      if (noisy.length) throw new Error("console problems:\n" + noisy.join("\n"));
    });
  } finally {
    server.close();
  }
  console.log("signature tests passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

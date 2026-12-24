// The content security policy the page carries. GitHub Pages serves this site and sends no
// headers of its own, so the policy lives in a <meta> tag - and nothing else in the build would
// notice if it were dropped or loosened.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];

describe("the page's content security policy", () => {
  it("is in the page", () => {
    assert.ok(policy, "index.html carries a Content-Security-Policy meta tag");
  });

  it("keeps the simulator to its own code", () => {
    assert.ok(policy.includes("default-src 'self'"));
    // The page has no inline script and evaluates nothing.
    assert.ok(policy.includes("script-src 'self'"));
    assert.ok(!policy.includes("'unsafe-eval'"));
    assert.ok(!/script-src[^;]*'unsafe-inline'/.test(policy));
    assert.ok(policy.includes("object-src 'none'"));
    assert.ok(policy.includes("base-uri 'self'"));
    assert.ok(policy.includes("form-action 'self'"));
  });

  it("allows the inline style attributes the charts set, and no outside host at all", () => {
    assert.ok(/style-src[^;]*'unsafe-inline'/.test(policy));
    assert.ok(!policy.includes("http://"), "nothing is allowed over plain HTTP");
    assert.ok(!/https:\/\//.test(policy), "no outside host is named: everything is served here");
  });

  it("matches what the page actually loads", () => {
    // Any <script src> or <link rel=stylesheet> pointing elsewhere would need naming in the policy.
    for (const [, url] of html.matchAll(/<script[^>]+src="([^"]+)"/g)) assert.ok(!url.startsWith("http"), `script from ${url}`);
    for (const [, url] of html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)) assert.ok(!url.startsWith("http"), `stylesheet from ${url}`);
  });
});

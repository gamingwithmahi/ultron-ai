"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/landing.html"), "utf8");
const css = fs.readFileSync(path.join(root, "public/landing.css"), "utf8");
const js = fs.readFileSync(path.join(root, "public/landing.js"), "utf8");

test("landing page exposes the decorative Matrix and orbital layers", () => {
  assert.match(html, /<canvas[^>]+id="matrix-rain"[^>]*aria-hidden="true"/);
  assert.match(html, /class="hero-visual"/);
  assert.match(html, /class="visual-core"><span>U<\/span><\/div>/);
  for (const orbit of ["orbit-a", "orbit-b", "orbit-c"]) {
    assert.match(html, new RegExp('class="visual-orbit ' + orbit + '"'));
  }
});

test("each orbital ring has five independent twinkle points", () => {
  for (const orbit of ["orbit-a", "orbit-b", "orbit-c"]) {
    const match = html.match(new RegExp('class="visual-orbit ' + orbit + '"[^>]*>([\\s\\S]*?)<\\/div>'));
    assert.ok(match, orbit + " markup exists");
    assert.equal((match[1].match(/class="orbit-star star-[1-5]"/g) || []).length, 5, orbit + " has five stars");
  }
  assert.match(css, /@keyframes star-twinkle/);
  assert.match(css, /animation-delay:/);
  assert.match(css, /box-shadow:[^;]*#fff/);
});

test("landing motion respects reduced-motion preferences and mobile sizing", () => {
  assert.ok(css.includes("prefers-reduced-motion:reduce"));
  assert.ok(css.includes("max-width:620px"));
  assert.match(js, /prefers-reduced-motion:\s*reduce/);
  assert.match(js, /document\.hidden/);
});

test("decorative landing scripts do not use dynamic code execution or collect data", () => {
  assert.ok(!js.includes("eval(") && !js.includes("new Function(") && !js.includes("debugger;"));
  assert.ok(!js.includes("fetch(") && !js.includes("XMLHttpRequest") && !js.includes("sendBeacon"));
});

"use strict";
// Which close events hide the window, with stand-ins for Zotero and its window.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.join(__dirname, "../addon/bootstrap.js"), "utf8");

function fakeWindow() {
  const base = { visibility: true, QueryInterface: () => base };
  const win = new EventTarget();
  return Object.assign(win, { closed: false, base, docShell: { treeOwner: base } });
}

/** A Zotero start in env: its plugin with the window open and a tray running. */
function startZotero(env) {
  const win = fakeWindow();
  const context = vm.createContext({
    ChromeUtils: { importESModule: () => ({ Subprocess: {} }) },
    Ci: {},
    Services: { env: { get: (k) => env[k] || "", set: (k, v) => (env[k] = v) } },
    Zotero: { getMainWindows: () => [win], getMainWindow: () => win },
  });
  const Tray = vm.runInContext(SOURCE + "; Tray", context);
  const tray = new Tray("", true);
  tray.attach(win);
  tray.onMessage("ready");
  return { tray, win };
}

const send = (target, type) => !target.dispatchEvent(new Event(type, { cancelable: true, bubbles: true }));

for (const type of ["close", "DOMWindowClose"]) {
  test(`${type} hides the window instead of closing it`, () => {
    const { win } = startZotero({});
    assert.equal(send(win, type), true);
    assert.equal(win.base.visibility, false);
  });

  test(`${type} closes the window while Zotero quits`, () => {
    const { tray, win } = startZotero({});
    tray.observe(null, "quit-application-granted");
    assert.equal(send(win, type), false);
    assert.equal(win.base.visibility, true);
  });
}

test("a page inside the window that closes itself does not hide the window", () => {
  const { win } = startZotero({});
  const event = new Event("DOMWindowClose", { cancelable: true });
  Object.defineProperty(event, "target", { value: new EventTarget() });
  win.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
  assert.equal(win.base.visibility, true);
});

test("only the launcher's start is hidden, not a restart from inside Zotero", () => {
  const env = { ZOTERO_TRAY_START_HIDDEN: "1" };
  assert.equal(startZotero(env).win.base.visibility, false);
  assert.equal(startZotero(env).win.base.visibility, true);
});

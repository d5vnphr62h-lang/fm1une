import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Fm1DiagnosticConsole } from '../fm1-diag-console.js';

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(name) { this.values.add(name); }
  remove(name) { this.values.delete(name); }
  contains(name) { return this.values.has(name); }
  toggle(name, force) {
    const next = force === undefined ? !this.values.has(name) : Boolean(force);
    if (next) this.values.add(name); else this.values.delete(name);
    return next;
  }
}

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.classList = new FakeClassList();
    this.style = { cssText: '' };
    this.hidden = false;
    this.textContent = '';
    this.files = [];
    this.parentNode = null;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  append(...children) { children.forEach((child) => this.appendChild(child)); }
  remove() {
    this.removed = true;
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
  }
  click() { return this.listeners.click?.({ target: this }); }
}

test('diagnostic console starts collapsed, opens in a reserved layout, and hides without losing logs', async (t) => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const container = new FakeElement('body');
  const documentElement = new FakeElement('html');
  globalThis.document = {
    body: container,
    documentElement,
    createElement: (tag) => new FakeElement(tag)
  };
  let resizeEvents = 0;
  globalThis.window = {
    dispatchEvent(event) { if (event?.type === 'resize') resizeEvents += 1; }
  };
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  });

  const diagnostics = new Fm1DiagnosticConsole({ container, presetUrls: [] });
  const root = diagnostics.mount();
  const toggle = root.children.find((node) => node.id === 'fm1-diag-toggle');
  const panel = root.children.find((node) => node.id === 'fm1-diag-console');
  const hide = panel.children[0].children.find((node) => node.textContent === 'Hide');

  assert.ok(toggle, 'a compact DIAG toggle is available');
  assert.equal(panel.hidden, true, 'the diagnostic panel is collapsed by default');
  assert.equal(documentElement.classList.contains('fm1-diag-open'), false);

  diagnostics.log('TEST', true, 'keep this result');
  toggle.click();
  assert.equal(panel.hidden, false, 'the panel opens');
  assert.equal(root.classList.contains('open'), true);
  assert.equal(documentElement.classList.contains('fm1-diag-open'), true, 'the FM-1 layout is told to reserve space');
  assert.equal(toggle.attributes['aria-expanded'], 'true');
  assert.equal(resizeEvents, 1, 'opening triggers a viewport recalculation');

  await hide.click();
  assert.equal(panel.hidden, true, 'Hide collapses rather than destroys the console');
  assert.equal(root.removed, undefined, 'the console remains mounted');
  assert.equal(diagnostics.logs.some((line) => line.includes('keep this result')), true, 'results survive collapse');
  assert.equal(documentElement.classList.contains('fm1-diag-open'), false, 'the full-size FM-1 layout is restored');
  assert.equal(toggle.attributes['aria-expanded'], 'false');
  assert.equal(resizeEvents, 2, 'closing triggers a viewport recalculation');

  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.match(app, /classList\.contains\('fm1-diag-open'\)/, 'FM-1 fit logic reads diagnostic dock state');
  assert.match(app, /const rail=!diagOpen\?0:/, 'FM-1 fit logic reserves panel space');
  assert.match(css, /#fm1-diag-root\.open/, 'diagnostics use a docked layout when expanded');
  assert.match(css, /orientation:portrait/, 'portrait mode uses a bottom dock');

  await diagnostics.unmount();
  assert.equal(documentElement.classList.contains('fm1-diag-open'), false);
  assert.equal(root.removed, true);
});

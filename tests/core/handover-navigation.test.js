import test from "node:test";
import assert from "node:assert/strict";
import { showHandoverView } from "../../js/features/nursing-handover/navigation.js";

function item(key, value) {
  const classes = new Set();
  const attributes = {};
  return {
    dataset: { [key]: value },
    hidden: false,
    classList: {
      toggle(name, enabled) {
        if (enabled) classes.add(name);
        else classes.delete(name);
      },
      contains(name) { return classes.has(name); }
    },
    setAttribute(name, value) { attributes[name] = value; },
    removeAttribute(name) { delete attributes[name]; },
    hasAttribute(name) { return Object.hasOwn(attributes, name); },
    getAttribute(name) { return attributes[name]; }
  };
}

function setup() {
  return {
    tabs: ["prepare", "receive", "history", "overview"].map(value => item("view", value)),
    panels: ["prepare", "receive", "history", "overview"].map(value => item("panel", value))
  };
}

test("navigation activates exactly the selected panel and tab", () => {
  const { tabs, panels } = setup();
  showHandoverView({
    viewName: "history",
    tabs,
    panels,
    onReceive: () => Promise.resolve(),
    onHistory: () => Promise.resolve(),
    onOverview: () => Promise.resolve(),
    onError: () => {}
  });

  assert.deepEqual(panels.map(panel => panel.hidden), [true, true, false, true]);
  assert.deepEqual(panels.map(panel => panel.classList.contains("is-visible")), [false, false, true, false]);
  assert.deepEqual(tabs.map(tab => tab.classList.contains("is-active")), [false, false, true, false]);
  assert.equal(tabs[2].getAttribute("aria-current"), "page");
  assert.equal(tabs[1].hasAttribute("aria-current"), false);
});

test("navigation loads only the workflow belonging to the selected view", () => {
  const { tabs, panels } = setup();
  const calls = [];
  const load = name => () => {
    calls.push(name);
    return Promise.resolve();
  };
  showHandoverView({
    viewName: "receive",
    tabs,
    panels,
    onReceive: load("receive"),
    onHistory: load("history"),
    onOverview: load("overview"),
    onError: () => {}
  });
  assert.deepEqual(calls, ["receive"]);
});

test("unknown view leaves current UI and workflows untouched", () => {
  const { tabs, panels } = setup();
  const before = panels.map(panel => panel.hidden);
  let loads = 0;
  showHandoverView({
    viewName: "unknown",
    tabs,
    panels,
    onReceive: () => { loads += 1; return Promise.resolve(); },
    onHistory: () => { loads += 1; return Promise.resolve(); },
    onOverview: () => { loads += 1; return Promise.resolve(); },
    onError: () => {}
  });
  assert.deepEqual(panels.map(panel => panel.hidden), before);
  assert.equal(loads, 0);
});

test("view loader failures are passed to the existing workflow error handler", async () => {
  const { tabs, panels } = setup();
  const failure = new Error("load failed");
  let reported;
  showHandoverView({
    viewName: "overview",
    tabs,
    panels,
    onReceive: () => Promise.resolve(),
    onHistory: () => Promise.resolve(),
    onOverview: () => Promise.reject(failure),
    onError: error => { reported = error; }
  });
  await Promise.resolve();
  assert.equal(reported, failure);
});

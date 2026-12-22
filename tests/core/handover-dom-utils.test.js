import test from "node:test";
import assert from "node:assert/strict";
import { setText, setNotice, emptyMessage, addText, showWorkflowError, reportAuditFailure, getSection } from "../../js/features/nursing-handover/dom-utils.js";

function withDocument(elements, callback) {
  const original = globalThis.document;
  globalThis.document = {
    getElementById: id => elements[id] || null,
    createElement: tag => ({
      tagName: tag,
      className: "",
      textContent: "",
      children: [],
      classList: {
        values: new Set(),
        toggle(name, enabled) {
          if (enabled) this.values.add(name);
          else this.values.delete(name);
        }
      },
      appendChild(child) { this.children.push(child); },
      replaceChildren(child) { this.children = child ? [child] : []; }
    })
  };
  try { callback(); }
  finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
}

test("setText updates only an existing element", () => {
  const element = { textContent: "" };
  withDocument({ status: element }, () => {
    setText("status", "Ready");
    setText("missing", "Ignored");
  });
  assert.equal(element.textContent, "Ready");
});

test("setNotice updates text and error state", () => {
  const element = {
    textContent: "",
    classList: { toggle(name, enabled) { this.error = enabled; } }
  };
  setNotice(element, "Check required fields", true);
  assert.equal(element.textContent, "Check required fields");
  assert.equal(element.classList.error, true);
});

test("emptyMessage replaces content with a safe text paragraph", () => {
  const container = { children: ["old"], replaceChildren(child) { this.children = [child]; } };
  withDocument({}, () => emptyMessage(container, "<unsafe>"));
  assert.equal(container.children.length, 1);
  assert.equal(container.children[0].tagName, "p");
  assert.equal(container.children[0].textContent, "<unsafe>");
  assert.equal(container.children[0].className, "handover-empty-inline");
});

test("addText creates a text-only node and appends it", () => {
  const parent = { children: [], appendChild(child) { this.children.push(child); } };
  withDocument({}, () => {
    const node = addText(parent, "strong", "heading", "Verified");
    assert.equal(parent.children[0], node);
    assert.equal(node.tagName, "strong");
    assert.equal(node.className, "heading");
    assert.equal(node.textContent, "Verified");
  });
});

test("workflow errors show a safe recovery message", () => {
  const status = { textContent: "" };
  const originalError = console.error;
  console.error = () => {};
  try {
    withDocument({ "handover-data-status": status }, () => showWorkflowError(new Error("internal detail")));
  } finally {
    console.error = originalError;
  }
  assert.equal(status.textContent, "A handover action could not be completed. Please refresh and try again.");
  assert.equal(status.textContent.includes("internal detail"), false);
});

test("audit failures clearly distinguish saved clinical action from missing audit event", () => {
  const status = { textContent: "" };
  const originalError = console.error;
  console.error = () => {};
  try {
    withDocument({ "handover-data-status": status }, () => reportAuditFailure(new Error("audit unavailable")));
  } finally {
    console.error = originalError;
  }
  assert.match(status.textContent, /clinical action was saved/);
  assert.match(status.textContent, /audit event could not be recorded/);
});

test("getSection returns the matching clinical panel and safely handles missing headings", () => {
  const first = { querySelector: () => ({ textContent: "Medication Handover " }) };
  const second = { querySelector: () => ({ textContent: "IV Fluids" }) };
  const noHeading = { querySelector: () => null };
  const original = globalThis.document;
  globalThis.document = {
    querySelectorAll(selector) {
      assert.equal(selector, "#handover-view-prepare .handover-panel");
      return [noHeading, first, second];
    }
  };
  try {
    assert.equal(getSection("Medication Handover"), first);
    assert.equal(getSection("Not a section"), undefined);
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});

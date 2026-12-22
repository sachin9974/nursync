import test from "node:test";
import assert from "node:assert/strict";
import { createEventBus } from "../../js/core/event-bus.js";

test("subscribes, emits, and unsubscribes", () => {
  const bus = createEventBus();
  const received = [];
  const unsubscribe = bus.on("staff.profile.updated", value => received.push(value));
  assert.equal(bus.emit("staff.profile.updated", { id: "staff-1" }), 1);
  unsubscribe();
  assert.equal(bus.emit("staff.profile.updated", { id: "staff-2" }), 0);
  assert.deepEqual(received, [{ id: "staff-1" }]);
});

test("once listener runs only once, including recursive emission", () => {
  const bus = createEventBus();
  let calls = 0;
  bus.once("workflow.completed", () => {
    calls += 1;
    bus.emit("workflow.completed");
  });
  bus.emit("workflow.completed");
  assert.equal(calls, 1);
});

test("off removes only the selected listener", () => {
  const bus = createEventBus();
  const calls = [];
  const first = () => calls.push("first");
  const second = () => calls.push("second");
  bus.on("attendance.checked-in", first);
  bus.on("attendance.checked-in", second);
  assert.equal(bus.off("attendance.checked-in", first), true);
  assert.equal(bus.off("attendance.checked-in", first), false);
  assert.equal(bus.emit("attendance.checked-in"), 1);
  assert.deepEqual(calls, ["second"]);
});

test("listener removal during emission prevents a later invocation", () => {
  const bus = createEventBus();
  const calls = [];
  let removeSecond;
  bus.on("demo.event", () => {
    calls.push("first");
    removeSecond();
  });
  removeSecond = bus.on("demo.event", () => calls.push("second"));
  assert.equal(bus.emit("demo.event"), 1);
  assert.deepEqual(calls, ["first"]);
});

test("continues notifying listeners and reports listener errors", () => {
  const bus = createEventBus();
  let laterListenerCalled = false;
  bus.on("demo.failure", () => { throw new Error("listener failed"); });
  bus.on("demo.failure", () => { laterListenerCalled = true; });
  assert.throws(() => bus.emit("demo.failure"), AggregateError);
  assert.equal(laterListenerCalled, true);
});

test("clear removes one event or all events", () => {
  const bus = createEventBus();
  let calls = 0;
  bus.on("one", () => calls++);
  bus.on("two", () => calls++);
  bus.clear("one");
  assert.equal(bus.emit("one"), 0);
  assert.equal(bus.emit("two"), 1);
  bus.clear();
  assert.equal(bus.emit("two"), 0);
  assert.equal(calls, 1);
});

test("validates event names and listeners", () => {
  const bus = createEventBus();
  assert.throws(() => bus.on("", () => {}), TypeError);
  assert.throws(() => bus.on("valid.event", null), TypeError);
  assert.throws(() => bus.emit("  "), TypeError);
});

test("exposes immutable event and listener diagnostics", () => {
  const bus = createEventBus();
  const listener = () => {};
  assert.equal(bus.listenerCount("demo.event"), 0);
  bus.on("demo.event", listener);
  bus.on("demo.event", () => {});
  bus.on("other.event", () => {});
  assert.equal(bus.listenerCount("demo.event"), 2);
  assert.deepEqual(bus.eventNames(), ["demo.event", "other.event"]);
  assert.throws(() => bus.eventNames().push("fake.event"), TypeError);
  bus.off("demo.event", listener);
  assert.equal(bus.listenerCount("demo.event"), 1);
  bus.clear("demo.event");
  assert.equal(bus.listenerCount("demo.event"), 0);
  assert.deepEqual(bus.eventNames(), ["other.event"]);
});

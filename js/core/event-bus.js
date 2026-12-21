/**
 * Lightweight in-process event bus for decoupling NurSync feature modules.
 *
 * This bus is synchronous and memory-only. Do not use it for persistence,
 * cross-tab messaging, clinical record transport, or durable workflows.
 * Event names should be namespaced (for example: "staff.profile.updated").
 */

function assertEventName(eventName) {
  if (typeof eventName !== "string" || !eventName.trim()) {
    throw new TypeError("Event name must be a non-empty string.");
  }
}

function assertListener(listener) {
  if (typeof listener !== "function") {
    throw new TypeError("Event listener must be a function.");
  }
}

export function createEventBus() {
  const listeners = new Map();

  function on(eventName, listener) {
    assertEventName(eventName);
    assertListener(listener);

    let eventListeners = listeners.get(eventName);
    if (!eventListeners) {
      eventListeners = new Set();
      listeners.set(eventName, eventListeners);
    }

    eventListeners.add(listener);
    return () => off(eventName, listener);
  }

  function once(eventName, listener) {
    assertEventName(eventName);
    assertListener(listener);

    let unsubscribe;
    const onceListener = payload => {
      unsubscribe();
      return listener(payload);
    };

    unsubscribe = on(eventName, onceListener);
    return unsubscribe;
  }

  function off(eventName, listener) {
    assertEventName(eventName);
    assertListener(listener);

    const eventListeners = listeners.get(eventName);
    if (!eventListeners) return false;

    const removed = eventListeners.delete(listener);
    if (eventListeners.size === 0) listeners.delete(eventName);
    return removed;
  }

  function emit(eventName, payload) {
    assertEventName(eventName);

    const eventListeners = listeners.get(eventName);
    if (!eventListeners?.size) return 0;

    // Snapshot protects iteration when listeners subscribe/unsubscribe mid-event.
    const currentListeners = [...eventListeners];
    const errors = [];
    let delivered = 0;

    for (const listener of currentListeners) {
      // A listener removed earlier in this same emission must not run.
      if (!listeners.get(eventName)?.has(listener)) continue;

      try {
        listener(payload);
        delivered += 1;
      } catch (error) {
        errors.push(error);
      }
    }

    if (errors.length) {
      throw new AggregateError(errors, `One or more listeners failed for "${eventName}".`);
    }

    return delivered;
  }

  function clear(eventName) {
    if (eventName === undefined) {
      listeners.clear();
      return;
    }

    assertEventName(eventName);
    listeners.delete(eventName);
  }

  return Object.freeze({ on, once, off, emit, clear });
}

export const nursyncEvents = createEventBus();

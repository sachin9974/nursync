import { buildDueCountdownViewModel } from "./handover-utils.js";

function updateDueCountdown(element) {
  const view = buildDueCountdownViewModel(element.dataset.dueCountdown || "");
  element.classList.remove("is-due-soon", "is-overdue");
  if (view.className) element.classList.add(view.className);
  element.textContent = view.text;
}

export function attachDueCountdown(control) {
  if (control.dataset.dueTimerAttached === "true") return;
  const timer = document.createElement("span");
  timer.className = "handover-due-countdown";
  timer.dataset.dueCountdown = control.value || "";
  control.insertAdjacentElement("afterend", timer);
  control.dataset.dueTimerAttached = "true";

  const refresh = () => {
    timer.dataset.dueCountdown = control.value || "";
    updateDueCountdown(timer);
  };
  control.addEventListener("input", refresh);
  control.addEventListener("change", refresh);
  refresh();
}

function refreshDueCountdowns(root) {
  root.querySelectorAll("[data-due-countdown]").forEach(updateDueCountdown);
}

// Pause the one-second refresh while the tab is hidden to avoid background work.
export function startDueCountdownRefresh(root = document, intervalMs = 1000) {
  let intervalId = null;
  const stop = () => {
    if (intervalId !== null) clearInterval(intervalId);
    intervalId = null;
  };
  const start = () => {
    stop();
    refreshDueCountdowns(root);
    if (root.visibilityState !== "hidden") {
      intervalId = setInterval(() => refreshDueCountdowns(root), intervalMs);
    }
  };
  const onVisibilityChange = () => {
    if (root.visibilityState === "hidden") stop();
    else start();
  };
  root.addEventListener("visibilitychange", onVisibilityChange);
  start();
  return () => {
    stop();
    root.removeEventListener("visibilitychange", onVisibilityChange);
  };
}

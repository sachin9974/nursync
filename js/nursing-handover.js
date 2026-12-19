const tabs = Array.from(document.querySelectorAll(".handover-tab[data-view]"));
const panels = Array.from(document.querySelectorAll(".handover-view[data-panel]"));

function showHandoverView(viewName) {
  const target = panels.find(panel => panel.dataset.panel === viewName);
  if (!target) return;

  panels.forEach(panel => {
    const active = panel === target;
    panel.hidden = !active;
    panel.classList.toggle("is-visible", active);
  });

  tabs.forEach(tab => {
    const active = tab.dataset.view === viewName;
    tab.classList.toggle("is-active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
}

tabs.forEach(tab => {
  tab.addEventListener("click", () => showHandoverView(tab.dataset.view));
});

document.querySelectorAll("[data-open-view]").forEach(button => {
  button.addEventListener("click", () => showHandoverView(button.dataset.openView));
});

showHandoverView("overview");

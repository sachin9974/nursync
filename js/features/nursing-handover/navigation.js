export function showHandoverView({ viewName, tabs, panels, onReceive, onHistory, onOverview, onError }) {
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

  if (viewName === "receive") onReceive().catch(onError);
  if (viewName === "history") onHistory().catch(onError);
  if (viewName === "overview") onOverview().catch(onError);
}

export function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

export function setNotice(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

export function emptyMessage(container, message) {
  if (!container) return;
  const paragraph = document.createElement("p");
  paragraph.className = "handover-empty-inline";
  paragraph.textContent = message;
  container.replaceChildren(paragraph);
}

export function addText(parent, tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value;
  parent.appendChild(node);
  return node;
}

export function showWorkflowError(error) {
  console.error("Nursing Handover workflow error:", error);
  setText("handover-data-status", "A handover action could not be completed. Please refresh and try again.");
}

export function reportAuditFailure(error) {
  console.error("Nursing Handover audit event could not be saved:", error);
  setText("handover-data-status", "The clinical action was saved, but its audit event could not be recorded. Please notify your Nursing Supervisor.");
}

export function getSection(title) {
  return Array.from(document.querySelectorAll("#handover-view-prepare .handover-panel"))
    .find(section => section.querySelector("h3")?.textContent.trim() === title);
}

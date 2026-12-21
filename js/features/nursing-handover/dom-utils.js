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

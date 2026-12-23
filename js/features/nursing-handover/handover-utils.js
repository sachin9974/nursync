export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

export function toLocalDateTimeValue(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0,16);
}

export function buildDueCountdownViewModel(raw, now = Date.now()) {
  const dueAt = new Date(raw || "").getTime();
  if (!raw || !Number.isFinite(dueAt)) {
    return { className: "", text: "Set due date and time to start timer." };
  }

  const remaining = dueAt - now;
  if (remaining <= 0) {
    const elapsed = Math.floor(Math.abs(remaining) / 1000);
    const hours = Math.floor(elapsed / 3600);
    const minutes = Math.floor((elapsed % 3600) / 60);
    const seconds = elapsed % 60;
    return {
      className: "is-overdue",
      text: `OVERDUE · ${String(hours).padStart(2,"0")}h ${String(minutes).padStart(2,"0")}m ${String(seconds).padStart(2,"0")}s`
    };
  }

  const totalMinutes = Math.floor(remaining / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return {
    className: remaining <= 72 * 60 * 60 * 1000 ? "is-due-soon" : "",
    text: `Time remaining · ${days ? `${days}d ` : ""}${hours}h ${minutes}m`
  };
}

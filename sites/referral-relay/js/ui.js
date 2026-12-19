// Small helpers the clinic's screens share: build elements without HTML strings, draw
// the interface's line icons, and format times. Text always goes in as text, never as
// markup, so nothing a site returns can turn into page code.

/**
 * Builds elements and icons.
 */
export class UI {
  /**
   * The icons' paths, drawn on a 24 by 24 grid with a 1.8 stroke.
   */
  static ICONS = {
    apps: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    arrow: "M5 12h14M13 6l6 6-6 6",
    back: "M19 12H5M11 6l-6 6 6 6",
    bed: "M3 7v11M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-8v5M7 12a1.5 1.5 0 1 0 0-.01",
    bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0",
    chat: "M4 5h16v11H9l-5 4z",
    check: "M5 12.5l4.5 4.5L19 7.5",
    check_circle: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l3 3 5-6",
    chevron: "M9 6l6 6-6 6",
    chevron_down: "M6 9l6 6 6-6",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    code: "M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14",
    copy: "M8 8h11v12H8zM5 16V4h11",
    doc: "M6 3h8l4 4v14H6zM14 3v4h4",
    download: "M12 4v11M7 10l5 5 5-5M5 20h14",
    help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01",
    key: "M14.5 9.5a4.5 4.5 0 1 1-1.3-3.2 4.5 4.5 0 0 1 1.3 3.2zM12.7 12.7L20 20M17 17l2-2",
    moon: "M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
    list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
    lock: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
    pin: "M12 21s-6-5.7-6-11a6 6 0 0 1 12 0c0 5.3-6 11-6 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    play: "M8 5l11 7-11 7z",
    plus: "M12 5v14M5 12h14",
    print: "M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4 4",
    send: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
    share: "M18 8a3 3 0 1 0 0-.01M6 15a3 3 0 1 0 0-.01M18 22a3 3 0 1 0 0-.01M8.6 13.5l6.8-4M8.6 16.5l6.8 4",
    shield: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z",
    slash: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8",
    warn: "M12 4l9 16H3zM12 10v4M12 17v.01",
    x: "M6 6l12 12M18 6L6 18",
    x_circle: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6",
  };

  /**
   * Build an element.
   *
   * :param tag: The tag name, with optional classes after dots, such as "p.lead".
   * :param attrs: Attributes. "on" + event name adds a listener; "dataset" an object of
   *   data attributes; true sets a boolean attribute; false, null and undefined are left out.
   * :param children: Text, elements, or arrays of them. null and false are left out.
   * :return: The element.
   */
  static h(tag, attrs = {}, ...children) {
    const [name, ...classes] = tag.split(".");
    const el = document.createElement(name);
    if (classes.length) {
      el.className = classes.join(" ");
    }
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === false || value === null || value === undefined) {
        continue;
      }
      if (key.startsWith("on") && typeof value === "function") {
        el.addEventListener(key.slice(2), value);
      } else if (key === "dataset") {
        Object.assign(el.dataset, value);
      } else if (key === "class") {
        el.className = [el.className, value].filter(Boolean).join(" ");
      } else if (value === true) {
        el.setAttribute(key, "");
      } else {
        el.setAttribute(key, String(value));
      }
    }
    UI.append(el, children);
    return el;
  }

  /**
   * Append children to an element.
   *
   * :param el: The element.
   * :param children: Text, elements, or arrays of them.
   */
  static append(el, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) {
        continue;
      }
      el.append(typeof child === "string" || typeof child === "number" ? String(child) : child);
    }
  }

  /**
   * Draw an icon. Icons are decoration: the text next to them says what they mean.
   *
   * :param name: A key of ICONS.
   * :param size: The size in pixels.
   * :return: The svg element.
   */
  static icon(name, size = 16) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "icon");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", UI.ICONS[name] || "");
    svg.append(path);
    return svg;
  }

  /**
   * The badge tones (css/site.css, "Badges"). The label always says the status, so
   * colour is never the only signal.
   */
  static BADGE_TONES = ["cobalt", "danfo", "grey", "ink", "timeout", "plain"];

  /**
   * Draw a status badge: a small dot, then the label, on a tinted pill.
   *
   * :param label: The status, in words.
   * :param tone: One of BADGE_TONES.
   * :param attrs: More attributes, as h() takes them.
   * :return: The badge.
   */
  static badge(label, tone, attrs = {}) {
    const el = UI.h("span.badge", attrs);
    UI.setBadge(el, label, tone);
    return el;
  }

  /**
   * Change a badge already on the page, keeping its other attributes.
   *
   * :param el: The badge.
   * :param label: The status, in words.
   * :param tone: One of BADGE_TONES.
   */
  static setBadge(el, label, tone) {
    for (const name of UI.BADGE_TONES) {
      el.classList.toggle(name, name === tone);
    }
    el.replaceChildren(UI.h("span.badge-dot", {"aria-hidden": "true"}), UI.h("span.badge-label", {}, label));
  }

  /**
   * Format seconds as "08:31", or "1:02:05" past an hour.
   *
   * :param seconds: The seconds.
   * :return: The text.
   */
  static clock(seconds) {
    const pad = (n) => String(n).padStart(2, "0");
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const rest = seconds % 60;
    return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
  }

  /**
   * Offer text as a file to download.
   *
   * :param name: The file name.
   * :param type: The MIME type.
   * :param text: The file's text.
   */
  static download(name, type, text) {
    const url = URL.createObjectURL(new Blob([text], {type: type}));
    const link = UI.h("a", {href: url, download: name});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(URL.revokeObjectURL.bind(URL, url), 1000);
  }

  /**
   * Quote a value for a CSV cell.
   *
   * :param value: The value.
   * :return: The cell.
   */
  static csvCell(value) {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }
}

export const h = UI.h;
export const icon = UI.icon;
export const badge = UI.badge;

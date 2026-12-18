// Holds kept in this browser, and the time helpers, shared by the sites that hold
// something for a referral: the hospitals (beds) and the blood bank (units). Copied into
// each such site's shared/desk/ by scripts/sync-shared.ts. It touches no page.

/**
 * Keeps the holds this browser knows about. In a browser they live in localStorage on
 * this site's origin, so the page and the partner window share them. Under Node, and
 * where storage is blocked, they live in memory for the life of the process.
 */
export class HoldStore {
  /**
   * The holds kept in memory, by storage key, when localStorage cannot be used.
   */
  static memory = new Map();

  /**
   * Create a store for one site.
   *
   * :param key: The storage key, such as "IKT-holds-v1".
   * :param first: The number of the first hold reference.
   */
  constructor(key, first = 4821) {
    this.key = key;
    this.first = first;
  }

  /**
   * Give localStorage when this browser lets the site use it.
   *
   * :return: The storage, or null.
   */
  static storage() {
    try {
      const storage = globalThis.localStorage;
      if (storage && typeof storage.getItem === "function") {
        return storage;
      }
    } catch {
      // A browser that blocks storage throws on access.
    }
    return null;
  }

  /**
   * Read the saved holds and the next reference number.
   *
   * :return: An object with holds (a list) and next (a number).
   */
  load() {
    const storage = HoldStore.storage();
    let text = null;
    if (storage) {
      try {
        text = storage.getItem(this.key);
      } catch {
        text = null;
      }
    } else {
      text = HoldStore.memory.get(this.key) || null;
    }
    if (!text) {
      return {holds: [], next: this.first};
    }
    try {
      const saved = JSON.parse(text);
      return {
        holds: Array.isArray(saved.holds) ? saved.holds : [],
        next: Number.isInteger(saved.next) ? saved.next : this.first,
      };
    } catch {
      return {holds: [], next: this.first};
    }
  }

  /**
   * Save the holds and the next reference number.
   *
   * :param data: An object with holds and next.
   */
  save(data) {
    const text = JSON.stringify(data);
    const storage = HoldStore.storage();
    if (storage) {
      storage.setItem(this.key, text);
    } else {
      HoldStore.memory.set(this.key, text);
    }
  }

  /**
   * Forget every hold. Tests call it between cases.
   */
  clear() {
    this.save({holds: [], next: this.first});
  }
}

/**
 * Dates and times in a site's own time zone, worked out from the clock each time.
 */
export class DeskTime {
  /**
   * Format a time of day in a time zone, such as "15:02".
   *
   * :param ms: The time in milliseconds.
   * :param timeZone: The IANA time zone, such as "Africa/Lagos".
   * :return: The time of day.
   */
  static timeOfDay(ms, timeZone) {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: timeZone,
    }).format(new Date(ms));
  }

  /**
   * Give today's date in a time zone, as the actions take it and with its
   * weekday.
   *
   * :param ms: The time in milliseconds.
   * :param timeZone: The IANA time zone, such as "Africa/Lagos".
   * :return: An object with iso, such as "2026-12-18", and text, such as "Fri, 18 Dec 2026".
   */
  static dateOf(ms, timeZone) {
    const date = new Date(ms);
    const parts = {};
    const format = new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: timeZone,
    });
    for (const part of format.formatToParts(date)) {
      parts[part.type] = part.value;
    }
    const text = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: timeZone,
    }).format(date);
    return {
      iso: `${parts.year}-${parts.month}-${parts.day}`,
      text: text.replace(/^(\w+) /, "$1, "),
    };
  }
}

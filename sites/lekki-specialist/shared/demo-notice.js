// Adds the real Lagos time and the "See how it works" button to the demo notice, which
// every page of every site shows first in <body>. The notice's sentence is plain HTML,
// so it reads without this script.
// Source: shared/demo-notice.js. `bun run sync` copies it into each site.
//
//   <p class="demo-notice" role="note" data-how="tour">  the clinic: starts its walkthrough
//   <p class="demo-notice" role="note">                  a partner: links to the clinic
//
// The time is decoration, hidden from screen readers so they never read it every second.

/**
 * The demo notice's time tiles and button.
 */
export class DemoNotice {
  /**
   * The clinic's address, locally and once deployed (sites.config.ts; a test keeps them
   * in step).
   */
  static CLINIC = {dev: "http://127.0.0.1:8080/", live: "https://referral-relay.pages.dev/"};

  /**
   * The event the clinic listens for to start its walkthrough.
   */
  static HOW_EVENT = "demo-notice:how";

  /**
   * Give the clinic's address for this page: the local one on this machine.
   *
   * :param hostname: The page's host name.
   * :return: The address.
   */
  static clinicUrl(hostname) {
    return hostname === "localhost" || hostname === "127.0.0.1" ? DemoNotice.CLINIC.dev : DemoNotice.CLINIC.live;
  }

  /**
   * Give the time in Lagos as hours, minutes and seconds, each two digits.
   *
   * :param date: The moment.
   * :return: [hours, minutes, seconds].
   */
  static lagosTime(date) {
    const parts = new Intl.DateTimeFormat("en-GB", {timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"}).formatToParts(date);
    const part = (type) => (parts.find((item) => item.type === type) || {value: "00"}).value;
    return [part("hour"), part("minute"), part("second")];
  }

  /**
   * Build the notice's extras and keep the time ticking.
   *
   * :param notice: The .demo-notice element.
   */
  static start(notice) {
    if (!notice || notice.dataset.ready) {
      return;
    }
    notice.dataset.ready = "true";
    // The label and sentence become one item, so the tiles and button can sit beside it.
    const text = document.createElement("span");
    text.className = "demo-notice-text";
    text.append(...notice.childNodes);
    const time = document.createElement("span");
    time.className = "demo-time";
    time.setAttribute("aria-hidden", "true");
    const digits = ["Hours", "Minutes", "Seconds"].map((label) => {
      const tile = document.createElement("span");
      const value = document.createElement("b");
      const name = document.createElement("small");
      name.textContent = label;
      tile.append(value, name);
      time.append(tile);
      return value;
    });
    const tour = notice.dataset.how === "tour";
    const how = document.createElement(tour ? "button" : "a");
    how.className = "demo-how";
    how.textContent = "See how it works";
    if (tour) {
      how.type = "button";
      how.addEventListener("click", () => document.dispatchEvent(new CustomEvent(DemoNotice.HOW_EVENT)));
    } else {
      how.href = DemoNotice.clinicUrl(location.hostname);
    }
    notice.append(text, time, how);
    const tick = () => {
      DemoNotice.lagosTime(new Date()).forEach((value, i) => {
        digits[i].textContent = value;
      });
      // Wake just after the next whole second, so the seconds never skip or stall.
      setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    tick();
  }
}

if (typeof document !== "undefined") {
  DemoNotice.start(document.querySelector(".demo-notice"));
}

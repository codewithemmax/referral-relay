// Adds up what the desk's model calls used, from the runtime's own trace: how many calls,
// how many tokens, and whether the demo script answered them. A partner's agent runs in
// this page on the clinic's model, so the calls inside a call to a partner count towards
// that partner's ledger entry. It only reads the trace; it changes nothing the agent sees.

/**
 * Model calls and tokens, by trace span.
 */
export class TraceCost {
  /**
   * Make an empty count.
   */
  constructor() {
    this.parents = new Map();
    this.tokens = new Map();
    this.calls = 0;
    this.total = 0;
    this.mock = true;
  }

  /**
   * Give the tokens a model call's usage reports.
   *
   * :param usage: The provider's usage object, or null.
   * :return: The count, 0 when the provider gave none.
   */
  static tokensOf(usage) {
    if (!usage || typeof usage !== "object") {
      return 0;
    }
    const total = Number(usage.total_tokens);
    if (Number.isFinite(total) && total > 0) {
      return total;
    }
    const parts = Number(usage.prompt_tokens || 0) + Number(usage.completion_tokens || 0);
    return Number.isFinite(parts) ? parts : 0;
  }

  /**
   * Read one trace event.
   *
   * :param detail: The event's detail: phase, kind, id, parent, usage, mock.
   */
  observe(detail) {
    if (!detail || !detail.id) {
      return;
    }
    if (detail.phase === "start") {
      this.parents.set(detail.id, detail.parent || null);
      return;
    }
    if (detail.phase !== "end" || detail.kind !== "model_call") {
      return;
    }
    const used = TraceCost.tokensOf(detail.usage);
    this.calls += 1;
    this.total += used;
    if (!detail.mock) {
      this.mock = false;
    }
    // Count it towards each span it ran inside, so a partner's entry gets its share.
    let at = detail.parent || this.parents.get(detail.id) || null;
    for (let depth = 0; at && depth < 64; depth += 1) {
      this.tokens.set(at, (this.tokens.get(at) || 0) + used);
      at = this.parents.get(at) || null;
    }
  }

  /**
   * Give the tokens used inside a span.
   *
   * :param id: The span's id.
   * :return: The count.
   */
  tokensUnder(id) {
    return this.tokens.get(id) || 0;
  }

  /**
   * Give the events of one span and everything that ran inside it, for its trace file.
   *
   * :param events: The trace's events.
   * :param id: The span's id.
   * :return: The events, oldest first.
   */
  static subtree(events, id) {
    const inside = new Set([id]);
    const parents = new Map();
    for (const event of events) {
      if (event.id && event.phase === "start") {
        parents.set(event.id, event.parent || null);
      }
    }
    const within = (span) => {
      for (let at = span, depth = 0; at && depth < 64; depth += 1) {
        if (inside.has(at)) {
          return true;
        }
        at = parents.get(at) || null;
      }
      return false;
    };
    return events.filter((event) => event.id && within(event.id));
  }
}

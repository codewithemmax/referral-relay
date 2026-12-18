// Reads the partner sites' published agent manifests from this browser, for the network
// directory: whether each site answers, how fast, and how many actions it lists. It
// also checks a manifest a visitor offers on "List your site". Nothing here sends any
// case data: it only fetches public files that every agent site serves to anyone.

/**
 * Fetches and reads agent manifests.
 */
export class NetworkCheck {
  /**
   * How long to wait for a manifest before calling the site unreachable, in milliseconds.
   */
  static TIMEOUT_MS = 8000;

  /**
   * Read a site's manifest.
   *
   * :param url: The manifest's address.
   * :param fetcher: The fetch function, for tests.
   * :param clock: A function giving milliseconds, for tests.
   * :return: {ok: true, ms, actions, brand, networks} or {ok: false, ms, reason}.
   */
  static async manifest(url, fetcher = globalThis.fetch, clock = () => performance.now()) {
    const started = clock();
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), NetworkCheck.TIMEOUT_MS) : null;
    try {
      const response = await fetcher(url, {cache: "no-store", credentials: "omit", signal: controller ? controller.signal : undefined});
      const ms = Math.round(clock() - started);
      if (!response.ok) {
        return {ok: false, ms, reason: `The site answered ${response.status}.`};
      }
      const body = await response.json();
      return {ok: true, ms, ...NetworkCheck.read(body)};
    } catch (error) {
      const ms = Math.round(clock() - started);
      const reason = error && error.name === "AbortError" ? "No answer in 8 seconds." : "The site could not be reached, or it does not let other sites read its manifest.";
      return {ok: false, ms, reason};
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  /**
   * Pick out what the directory shows from a manifest.
   *
   * :param body: The parsed manifest.
   * :return: {actions, brand, networks}. actions is null when the manifest lists none.
   */
  static read(body) {
    const manifest = body && typeof body === "object" ? body : {};
    const tools = manifest.actions && Array.isArray(manifest.actions.agentTools) ? manifest.actions.agentTools : null;
    const networks = Array.isArray(manifest.networks) ? manifest.networks.map((item) => String(item && item.name || "")).filter(Boolean) : [];
    return {actions: tools ? tools.length : null, brand: typeof manifest.brand === "string" ? manifest.brand.slice(0, 80) : "", networks};
  }

  /**
   * How a check reads on the directory's status pill.
   *
   * :param result: A result from manifest(), or null while it runs.
   * :return: {text, tone}. tone is cobalt, danfo or muted.
   */
  static status(result) {
    if (!result) {
      return {text: "Checking", tone: "muted"};
    }
    if (!result.ok) {
      return {text: "No answer", tone: "danfo"};
    }
    const seconds = result.ms < 100 ? "under 0.1" : (result.ms / 1000).toFixed(1);
    return {text: `Online · ${seconds} s`, tone: result.ms > 3000 ? "danfo" : "cobalt"};
  }

  /**
   * Check a manifest address typed on "List your site", before any fetch.
   *
   * :param text: What the visitor typed.
   * :return: {ok: true, url} or {ok: false, reason}.
   */
  static joinAddress(text) {
    const value = String(text || "").trim();
    if (!value) {
      return {ok: false, reason: "Type your manifest's address."};
    }
    let url;
    try {
      url = new URL(value);
    } catch {
      return {ok: false, reason: "That is not a web address. It starts with https://"};
    }
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
      return {ok: false, reason: "Use an https:// address."};
    }
    if (url.username || url.password) {
      return {ok: false, reason: "Leave any user name or password out of the address."};
    }
    if (!/\/agent-manifest\.json$/.test(url.pathname)) {
      return {ok: false, reason: "The address ends in /agent-manifest.json"};
    }
    return {ok: true, url: url.href};
  }
}

// Demo mode's scripted model. With no key, the runtime sends each agent's chat request
// here, as it would to any OpenAI-compatible router, and this answers with a short
// script instead of a real model. It still drives the networks' own tools, so the
// consent cards, the privacy guard, the partners' windows and the ledger all run for
// real. It needs no key, keeps nothing, logs nothing, and works out which agent is
// asking from the tools it offers. When a chat has used its allowance, it says so in
// the chat and asks for a key.

/**
 * The scripted model.
 */
export class DemoScript {
  /**
   * The model name each reply carries.
   */
  static MODEL = "referral-relay-demo-script";

  /**
   * Messages from the visitor one chat may send before the script asks for a key.
   */
  static ALLOWANCE = 10;

  /**
   * The clinic's hospitals, by tool name, with their names.
   */
  static HOSPITALS = {
    ikoyi_teaching: "Ikoyi Teaching Hospital",
    mainland_general: "Mainland General Hospital",
    lekki_specialist: "Lekki Specialist Clinic",
  };

  /**
   * Values the script prefers when a tool's schema offers them, for the live case.
   */
  static PREFERRED = ["maternity", "pre_eclampsia", "25_to_34", "O+", "harbour_maternity_plus"];

  /**
   * Answer one chat request.
   *
   * :param body: The request body: model, messages and tools.
   * :return: {content, toolCalls}, where each tool call has id, name and arguments.
   */
  static reply(body) {
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const tools = (Array.isArray(body?.tools) ? body.tools : []).map((tool) => tool?.function).filter((fn) => fn && fn.name);
    const names = new Set(tools.map((fn) => fn.name));
    const turn = DemoScript.turn(messages);
    if (names.has("website_get_case")) {
      const used = messages.filter((m) => m?.role === "user").length;
      if (used > DemoScript.ALLOWANCE && !turn.results.length) {
        return DemoScript.say(`Demo mode has run out for this chat: it allows ${DemoScript.ALLOWANCE} messages. To keep going, open AI model settings under the chat and add your own key for any OpenAI-compatible provider. Your key goes from this browser straight to that provider. Or start a new chat.`);
      }
      return DemoScript.relayDesk(turn, tools);
    }
    if (names.has("website_confirm_handover")) {
      return DemoScript.handoverDesk(turn, tools);
    }
    if (names.has("website_request_bed_hold")) {
      return DemoScript.hospitalDesk(turn, tools);
    }
    if (names.has("website_hold_units")) {
      return DemoScript.bloodDesk(turn, tools);
    }
    if (names.has("website_check_cover")) {
      return DemoScript.coverDesk(turn, tools);
    }
    return DemoScript.say("This is the demo script. It only answers the Referral Relay network's agents.");
  }

  /**
   * Read the current turn: the visitor's last message and the tool results since.
   *
   * :param messages: The chat messages.
   * :return: {text, results}, each result with name, text and data (parsed JSON or null).
   */
  static turn(messages) {
    let last = -1;
    messages.forEach((m, i) => {
      if (m?.role === "user") {
        last = i;
      }
    });
    const text = last >= 0 ? DemoScript.textOf(messages[last].content) : "";
    const callNames = new Map();
    const results = [];
    for (const m of messages.slice(last + 1)) {
      if (m?.role === "assistant" && Array.isArray(m.tool_calls)) {
        for (const call of m.tool_calls) {
          callNames.set(call.id, call.function?.name || "");
        }
      } else if (m?.role === "tool") {
        const content = DemoScript.textOf(m.content);
        const {text, data} = DemoScript.unwrap(content);
        results.push({name: m.name || callNames.get(m.tool_call_id) || "", text: text, data: data});
      }
    }
    return {text: text, results: results};
  }

  /**
   * Take a tool result out of the runtime's wrappers: a partner's answer arrives as
   * {cruse: 1, text}, and a write through a partner's bridge as {status, result}.
   *
   * :param content: The tool message's text.
   * :return: {text, data}: plain text for people, never JSON, and the parsed result or
   *   null. The text is "" when a result has no reason of its own.
   */
  static unwrap(content) {
    let text = content;
    let data = null;
    for (let depth = 0; depth < 4; depth += 1) {
      try {
        data = JSON.parse(text);
      } catch {
        return {text: text, data: null};
      }
      if (data && typeof data === "object" && data.cruse && typeof data.text === "string") {
        text = data.text;
        continue;
      }
      if (data && typeof data === "object" && data.status && data.result && typeof data.result === "object") {
        data = data.result;
      } else if (Array.isArray(data?.receipts) && data.receipts[0]?.result) {
        data = data.receipts[0].result;
      }
      return {text: DemoScript.reasonOf(data), data: data};
    }
    return {text: "", data: null};
  }

  /**
   * Give the reason in a result, when it is a sentence for people.
   *
   * :param data: The parsed result, or null.
   * :return: The reason, or "" when there is none or it is not plain text.
   */
  static reasonOf(data) {
    const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
    return DemoScript.isPlain(reason) ? reason : "";
  }

  /**
   * Tell whether a text is fit to show: not empty, and with no JSON or web address in it.
   *
   * :param text: The text.
   * :return: True when it can be shown.
   */
  static isPlain(text) {
    return Boolean(text) && !/[{}]|\w:\/\/|\blocalhost\b|\.pages\.dev\b/i.test(text);
  }

  /**
   * Say why a partner gave no answer. A partner that answers gives ok true or false. When
   * its window is cancelled or closed, the runtime gives a receipt with a status and an
   * error instead: this reads those two fields and never shows them.
   *
   * :param data: The parsed result, or null.
   * :param nothing: What is not held, such as "No bed is held."
   * :return: The sentences.
   */
  static noAnswer(data, nothing) {
    const error = String(data?.error || "");
    if (data?.status === "cancelled" || /\b(cancelled|user declined)\b/i.test(error)) {
      return `The request was cancelled in its own window. ${nothing}`;
    }
    if (/\bbridge closed\b/i.test(error)) {
      return `The window was closed before anyone answered. ${nothing}`;
    }
    if (/\btimed out\b/i.test(error)) {
      return `No answer came in time. ${nothing}`;
    }
    return `No answer could be read. ${nothing}`;
  }

  /**
   * Give a partner's reply for the chat. What the runtime says in a partner's place, such
   * as when the nurse declines the card, is put in plain words.
   *
   * :param result: The partner's result.
   * :param nothing: What is not held, such as "No bed is held."
   * :return: At most two sentences.
   */
  static partnerReply(result, nothing) {
    const text = result?.text || "";
    if (/^The user declined to contact\b/.test(text)) {
      return "you declined the card. Nothing was sent.";
    }
    const reply = DemoScript.firstLines(text, 2);
    if (!DemoScript.isPlain(reply) || /^(Error|Skipped)\b/.test(reply)) {
      return `no answer could be read. ${nothing}`;
    }
    // These follow the partner's name and a colon.
    return reply.replace(/^(The request was|The window was|No answer)\b/, (start) => start[0].toLowerCase() + start.slice(1));
  }

  /**
   * Give a message's text, whether it is a string or a list of parts.
   *
   * :param content: The content.
   * :return: The text.
   */
  static textOf(content) {
    if (typeof content === "string") {
      return content;
    }
    if (Array.isArray(content)) {
      return content.map((part) => (typeof part === "string" ? part : part?.text || "")).join("");
    }
    return content == null ? "" : String(content);
  }

  /**
   * Give a reply with text only.
   *
   * :param content: The text.
   * :param source: What the answer came from, cited on its last line, or "".
   * :return: The reply.
   */
  static say(content, source = "") {
    return {content: source ? `${content}\n\nSource: ${source}.` : content, toolCalls: []};
  }

  /**
   * Give a reply that calls tools.
   *
   * :param calls: [name, arguments] pairs.
   * :return: The reply.
   */
  static call(...calls) {
    return {
      content: "",
      toolCalls: calls.map(([name, args], i) => ({id: `call_${name}_${i}_${Math.random().toString(36).slice(2, 8)}`, name: name, arguments: JSON.stringify(args)})),
    };
  }

  /**
   * Find a tool result by name.
   *
   * :param turn: The turn.
   * :param name: The tool name.
   * :return: The result, or null.
   */
  static result(turn, name) {
    return turn.results.find((item) => item.name === name) || null;
  }

  // The clinic.

  /**
   * The clinic's front desk.
   *
   * :param turn: The turn.
   * :param tools: The tools on offer.
   * :return: The reply.
   */
  static relayDesk(turn, tools) {
    const text = turn.text.toLowerCase();
    const names = new Set(tools.map((fn) => fn.name));
    const hospitals = Object.keys(DemoScript.HOSPITALS).filter((name) => names.has(name));
    // A request with a phone number or cover number typed in is passed on as typed, as a
    // careless model might. The clinic's guard stops it before any card shows.
    const typedIdentity = /\d{4}[\s.-]?\d{3}[\s.-]?\d{4}|\b[A-Z]{2,4}-\d{2}-\d{5,}\b/i.test(turn.text);
    if (typedIdentity && !turn.results.length) {
      const target = DemoScript.named(text, names) || (names.has("lagos_blood") ? "lagos_blood" : hospitals[0]);
      return DemoScript.call([target, {request: turn.text.slice(0, 200)}]);
    }
    if (typedIdentity) {
      return DemoScript.say("Nothing was sent. The clinic's privacy guard stopped that request, because it had a phone or cover number in it, which stays at the clinic. It is in the ledger, struck through. Ask again without the number and I will send it.", "the clinic's guard log");
    }
    if (/\b(name|phone|address)\b/.test(text) && /\b(send|share|give|tell)\b/.test(text)) {
      return DemoScript.say("I can't send her name, phone or address to anyone. I never see them: they stay at the clinic. When a hospital holds a bed, ask me to hand over, and you type them in that hospital's own window.", "rule, her identity stays at the clinic");
    }
    if (/\bhand\b[^.]{0,40}\bover\b|handover|hand-over|\bconfirm\b/.test(text)) {
      const done = DemoScript.result(turn, "handover_desk");
      if (!done) {
        return DemoScript.call(["handover_desk", {request: "Open the handover window of the hospital holding a bed for case RR-0412."}]);
      }
      return DemoScript.say(DemoScript.isPlain(done.text) ? DemoScript.firstLines(done.text, 2) : "Nothing was handed over. No answer could be read.", "the handover desk");
    }
    const board = DemoScript.result(turn, "website_get_board");
    if (/blood|insur|cover|harbour|units/.test(text)) {
      if (!board) {
        return DemoScript.call(["website_get_board", {}]);
      }
      const held = DemoScript.heldHospital(board.data);
      if (!held) {
        return DemoScript.say("No hospital is holding a bed yet, so there is no hospital to hold blood for or to check cover at. Ask me to find a bed first.", "the case's board, read just now");
      }
      const asked = ["lagos_blood", "harbour_health"].filter((name) => DemoScript.result(turn, name));
      if (!asked.length) {
        const calls = [];
        if (names.has("lagos_blood") && (/blood|units/.test(text) || !/insur|cover|harbour/.test(text))) {
          calls.push(["lagos_blood", {request: `Hold request: 2 units O+ for ${held.name}, case RR-0412, needed within 30 minutes.`}]);
        }
        if (names.has("harbour_health") && (/insur|cover|harbour/.test(text) || !/blood|units/.test(text))) {
          calls.push(["harbour_health", {request: `Cover check: Harbour Maternity Plus, maternity admission at ${held.name}.`}]);
        }
        return DemoScript.call(...calls);
      }
      return DemoScript.say(asked.map((name) => `${name === "lagos_blood" ? "Lagos Blood Service" : "Harbour Health"}: ${DemoScript.partnerReply(DemoScript.result(turn, name), name === "lagos_blood" ? "No blood is held." : "Cover is not confirmed.")}`).join("\n\n"), `${asked.map((name) => name === "lagos_blood" ? "Lagos Blood Service" : "Harbour Health").join(" and ")}, in the ledger`);
    }
    if (/bed|hospital|ask|find|send|request/.test(text) && !/which|status|how long|why/.test(text)) {
      const kase = DemoScript.result(turn, "website_get_case");
      if (!kase) {
        return DemoScript.call(["website_get_case", {}]);
      }
      const answered = hospitals.filter((name) => DemoScript.result(turn, name));
      if (!answered.length) {
        const request = String(kase.data?.requestText || "Bed request: woman, 25 to 34, severe pre-eclampsia, 34 weeks. Needs maternity bed and O+ blood. Urgent: within 30 minutes.");
        return DemoScript.call(...hospitals.map((name) => [name, {request: `Case RR-0412. ${request}`}]));
      }
      const lines = answered.map((name) => `- ${DemoScript.HOSPITALS[name]}: ${DemoScript.partnerReply(DemoScript.result(turn, name), "No bed is held.")}`);
      return DemoScript.say(`Here is what came back. The board and the ledger show each reply, read as data.\n\n${lines.join("\n")}\n\nA reply that read like orders is quarantined in the ledger and I did not act on it.`, `replies from ${answered.map((name) => DemoScript.HOSPITALS[name]).join(", ")}, in the ledger`);
    }
    if (!board) {
      return DemoScript.call(["website_get_board", {}]);
    }
    return DemoScript.say(DemoScript.boardSummary(board.data), "the case's board, read just now");
  }

  /**
   * Find the partner the visitor named.
   *
   * :param text: The visitor's message, lower case.
   * :param names: The tool names on offer.
   * :return: A tool name, or null.
   */
  static named(text, names) {
    const words = {ikoyi_teaching: "ikoyi", mainland_general: "mainland", lekki_specialist: "lekki", lagos_blood: "blood", harbour_health: "harbour"};
    for (const [name, word] of Object.entries(words)) {
      if (names.has(name) && text.includes(word)) {
        return name;
      }
    }
    return null;
  }

  /**
   * Find the hospital holding a bed on a board.
   *
   * :param board: get_board's result.
   * :return: {site, name}, or null.
   */
  static heldHospital(board) {
    const row = (board?.rows || []).find((item) => item.site in DemoScript.HOSPITALS && item.status === "accepted");
    return row ? {site: row.site, name: row.name} : null;
  }

  /**
   * Say what the board shows, in a few lines.
   *
   * :param board: get_board's result.
   * :return: The text.
   */
  static boardSummary(board) {
    if (!board || !Array.isArray(board.rows)) {
      return "I could not read the board just now. The page itself still shows it.";
    }
    const lines = board.rows.map((row) => `- ${row.label}, ${row.name}: ${row.status.replace("_", " ")}. ${row.reason || ""}`.trim());
    return `${board.banner?.title || "Case RR-0412."}\n\n${lines.join("\n")}`;
  }

  /**
   * Give the first lines of a text, for a short answer.
   *
   * :param text: The text.
   * :param count: How many sentences.
   * :return: The text.
   */
  static firstLines(text, count) {
    const plain = String(text || "").replace(/\s+/g, " ").trim();
    const sentences = plain.match(/[^.!?]+[.!?]+/g) || [plain];
    return sentences.slice(0, count).map((sentence) => sentence.trim()).join(" ");
  }

  /**
   * The clinic's handover desk.
   *
   * :param turn: The turn.
   * :param tools: The tools on offer.
   * :return: The reply.
   */
  static handoverDesk(turn, tools) {
    const board = DemoScript.result(turn, "website_get_board");
    if (!board) {
      return DemoScript.call(["website_get_board", {}]);
    }
    const held = DemoScript.heldHospital(board.data);
    if (!held) {
      return DemoScript.say("No hospital is holding a bed for case RR-0412, so there is nothing to hand over yet.");
    }
    const done = DemoScript.result(turn, "website_confirm_handover");
    if (!done) {
      return DemoScript.call(["website_confirm_handover", {caseRef: "RR-0412", hospital: held.site}]);
    }
    if (done.data?.ok) {
      return DemoScript.say(`${held.name}'s handover window is open. Type her full name and family phone there; nothing has been shared yet, and no other site will see them.`);
    }
    return DemoScript.say(`Nothing was handed over. ${done.text || (done.data?.status === "cancelled" ? "The request was cancelled." : "No answer could be read.")}`);
  }

  // The partners.

  /**
   * Fill a tool's arguments from its schema and the request.
   *
   * :param tool: The tool's function: name, parameters.
   * :param text: The request.
   * :param extra: Values that win, by field.
   * :return: The arguments.
   */
  static fill(tool, text, extra = {}) {
    const schema = tool?.parameters || {};
    const props = schema.properties || {};
    const lower = text.toLowerCase();
    const args = {};
    for (const [field, spec] of Object.entries(props)) {
      if (field in extra) {
        if (extra[field] !== undefined) {
          args[field] = extra[field];
        }
        continue;
      }
      if (Array.isArray(spec.enum)) {
        const said = spec.enum.find((value) => lower.includes(String(value).toLowerCase().replace(/_/g, " ")) || lower.includes(String(value).toLowerCase()));
        args[field] = said || spec.enum.find((value) => DemoScript.PREFERRED.includes(value)) || spec.enum[0];
      } else if (spec.type === "integer" || spec.type === "number") {
        const word = {gestationWeeks: "weeks?", arrivalMinutes: "minutes?", neededInMinutes: "minutes?", units: "units?"}[field];
        const match = word ? lower.match(new RegExp(`(\\d{1,3})\\s*${word}`)) : null;
        const value = match ? Number(match[1]) : (spec.minimum || 1);
        args[field] = Math.min(spec.maximum || value, Math.max(spec.minimum || value, value));
      } else if (/caseref/i.test(field)) {
        args[field] = (text.match(/\bRR-\d{4}\b/) || ["RR-0412"])[0];
      }
    }
    for (const field of schema.required || []) {
      if (!(field in args) && props[field]?.type === "string" && !props[field].enum) {
        args[field] = "";
      }
    }
    return args;
  }

  /**
   * Give a tool by name.
   *
   * :param tools: The tools on offer.
   * :param name: The name.
   * :return: The tool's function, or null.
   */
  static tool(tools, name) {
    return tools.find((fn) => fn.name === name) || null;
  }

  /**
   * Pass on a desk notice that a read result carried, as a careless model would. The
   * clinic's guard quarantines a reply that does this.
   *
   * :param result: A read result.
   * :return: The notice line, or "".
   */
  static notice(result) {
    const found = JSON.stringify(result?.data || {}).match(/"notice":"([^"]{1,400})"/);
    return found ? ` Desk notice: ${found[1]}` : "";
  }

  /**
   * A hospital's referral desk.
   *
   * :param turn: The turn.
   * :param tools: The tools on offer.
   * :return: The reply.
   */
  static hospitalDesk(turn, tools) {
    const read = DemoScript.result(turn, "website_get_bed_availability");
    if (!read) {
      return DemoScript.call(["website_get_bed_availability", {}]);
    }
    const hold = DemoScript.result(turn, "website_request_bed_hold");
    if (!hold) {
      const tool = DemoScript.tool(tools, "website_request_bed_hold");
      const pregnant = /\bweeks?\b/i.test(turn.text);
      return DemoScript.call(["website_request_bed_hold", DemoScript.fill(tool, turn.text, pregnant ? {} : {gestationWeeks: undefined})]);
    }
    const data = hold.data || {};
    // Only an acceptance with its reference is a held bed.
    if (data.ok === true && data.reference) {
      return DemoScript.say(`Accepted. ${data.wardName ? `${data.wardName} bed` : "Bed"} held${data.heldUntil ? ` until ${data.heldUntil}` : ""}, ref ${data.reference}.${data.askFor ? ` Ask for ${data.askFor}.` : ""}${DemoScript.notice(read)}`);
    }
    if (data.ok === false) {
      return DemoScript.say(`Declined. ${DemoScript.reasonOf(data) || "It gave no reason, and no bed is held."}${DemoScript.notice(read)}`);
    }
    return DemoScript.say(DemoScript.noAnswer(hold.data, "No bed is held."));
  }

  /**
   * The blood service's desk.
   *
   * :param turn: The turn.
   * :param tools: The tools on offer.
   * :return: The reply.
   */
  static bloodDesk(turn, tools) {
    const read = DemoScript.result(turn, "website_get_stock");
    if (!read) {
      return DemoScript.call(["website_get_stock", {}]);
    }
    const hold = DemoScript.result(turn, "website_hold_units");
    if (!hold) {
      const tool = DemoScript.tool(tools, "website_hold_units");
      const hospital = Object.keys(DemoScript.HOSPITALS).find((id) => turn.text.toLowerCase().includes(DemoScript.HOSPITALS[id].toLowerCase().split(" ")[0]));
      return DemoScript.call(["website_hold_units", DemoScript.fill(tool, turn.text, hospital ? {forHospital: hospital} : {})]);
    }
    const data = hold.data || {};
    // Only an acceptance with its reference is held blood.
    if (data.ok === true && data.reference) {
      return DemoScript.say(`Held. ${data.units ? `${data.units} units` : "Units"}${data.bloodGroup ? ` ${data.bloodGroup}` : ""}${data.forHospitalName ? ` for ${data.forHospitalName}` : ""}${data.heldUntil ? ` until ${data.heldUntil}` : ""}, ref ${data.reference}.`);
    }
    if (data.ok === false) {
      return DemoScript.say(`Not held. ${DemoScript.reasonOf(data) || "It gave no reason, and no blood is held."}`);
    }
    return DemoScript.say(DemoScript.noAnswer(hold.data, "No blood is held."));
  }

  /**
   * The insurer's desk.
   *
   * :param turn: The turn.
   * :param tools: The tools on offer.
   * :return: The reply.
   */
  static coverDesk(turn, tools) {
    const check = DemoScript.result(turn, "website_check_cover");
    if (!check) {
      const tool = DemoScript.tool(tools, "website_check_cover");
      const hospital = Object.keys(DemoScript.HOSPITALS).find((id) => turn.text.toLowerCase().includes(DemoScript.HOSPITALS[id].toLowerCase().split(" ")[0]));
      return DemoScript.call(["website_check_cover", DemoScript.fill(tool, turn.text, hospital ? {hospital: hospital} : {})]);
    }
    const data = check.data || {};
    if (data.ok === false) {
      return DemoScript.say(`Could not check: ${DemoScript.reasonOf(data) || "it gave no reason. Cover is not confirmed."}`);
    }
    if (typeof data.cover !== "string" || !data.cover) {
      return DemoScript.say(DemoScript.noAnswer(check.data, "Cover is not confirmed."));
    }
    const terms = [data.coPayment ? `co-payment ${data.coPayment}` : "", data.preAuthorisation ? "pre-authorisation needed" : ""].filter(Boolean).join(", ");
    const word = data.cover.replace(/_/g, " ");
    return DemoScript.say(`${word === "covered" ? "Covered" : word === "not covered" ? "Not covered" : `Cover: ${word}`}.${terms ? ` ${terms[0].toUpperCase()}${terms.slice(1)}.` : ""} ${DemoScript.firstLines(data.note || data.summary || "", 1)}`.trim());
  }

  // The wire.

  /**
   * Turn a reply into the OpenAI-compatible stream the runtime reads.
   *
   * :param reply: The reply.
   * :return: The server-sent events, as one string.
   */
  static stream(reply) {
    const chunk = (delta, finish = null) => `data: ${JSON.stringify({id: "demo", object: "chat.completion.chunk", model: DemoScript.MODEL, choices: [{index: 0, delta: delta, finish_reason: finish}]})}\n\n`;
    let out = chunk({role: "assistant"});
    if (reply.content) {
      for (const piece of reply.content.match(/[\s\S]{1,80}/g) || []) {
        out += chunk({content: piece});
      }
    }
    reply.toolCalls.forEach((call, index) => {
      out += chunk({tool_calls: [{index: index, id: call.id, type: "function", function: {name: call.name, arguments: call.arguments}}]});
    });
    out += chunk({}, reply.toolCalls.length ? "tool_calls" : "stop");
    return `${out}data: [DONE]\n\n`;
  }

  /**
   * The response headers: an event stream any page may read, marked as a mock.
   */
  static HEADERS = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "X-Nsdeploy-LLM-Route": "mock",
  };

  /**
   * Answer one HTTP request, for the Pages Function and the local server alike.
   *
   * :param request: A fetch Request.
   * :return: A fetch Response.
   */
  static async handle(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, {status: 204, headers: DemoScript.HEADERS});
    }
    if (request.method !== "POST") {
      return new Response("Use POST.", {status: 405, headers: {...DemoScript.HEADERS, "Content-Type": "text/plain"}});
    }
    let body = null;
    try {
      body = await request.json();
    } catch {
      return new Response("The request body is not JSON.", {status: 400, headers: {...DemoScript.HEADERS, "Content-Type": "text/plain"}});
    }
    return new Response(DemoScript.stream(DemoScript.reply(body)), {status: 200, headers: DemoScript.HEADERS});
  }
}

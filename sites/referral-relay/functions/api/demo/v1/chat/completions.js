// Demo mode's model, as a Cloudflare Pages Function at /api/demo/v1/chat/completions.
// The manifest's llm_router.base_url names /api/demo/v1 with mock: true, so the runtime
// sends a visitor's chat here only when they have no key. A visitor with a key goes to
// their own provider instead: no key ever comes here. Nothing is stored or logged.
import { DemoScript } from "../../../../_lib/demo-script.js";

export const onRequest = (context) => DemoScript.handle(context.request);

# Infographic Decoder

Upload any AI/tech infographic (the kind that floods LinkedIn) and get it translated
into plain English, with jargon defined and claims credibility-checked.

This is a static, client-side app — no backend, no server, no build step.
It runs entirely in the visitor's browser and calls their own AI provider directly.

## How it works

Each visitor pastes their **own** API key (Claude or Gemini) into the Settings panel.
The key is saved only in their browser's `localStorage` and every request goes
straight from their browser to the provider's API — it never touches any server
of yours, and you never see or pay for anyone else's usage.

This is the standard "bring your own key" (BYOK) pattern:
- **Claude**: uses Anthropic's documented `anthropic-dangerous-direct-browser-access`
  header, which is exactly what that header exists for.
- **Gemini**: Google's `generateContent` endpoint supports direct browser calls natively.
- **OpenAI is intentionally not included** — its API does not reliably support
  direct browser calls (no CORS), so it would need a backend proxy to work here.
  If you want OpenAI support, that's a "graduate to a real backend" step, not a
  drop-in addition to this static version.

## Running it locally

No install needed. Just open `index.html` in a browser, or serve the folder:

```
npx serve .
```

## Hosting on GitHub Pages

1. Push this folder to a GitHub repo.
2. In the repo, go to **Settings → Pages**.
3. Under "Build and deployment," set Source to **Deploy from a branch**, pick
   `main` (or your default branch) and `/ (root)`, then save.
4. Your app will be live at `https://<your-username>.github.io/<repo-name>/`
   within a minute or two.

Any static host works the same way — Netlify, Vercel, Cloudflare Pages, or
just a plain web server. There's nothing to configure server-side.

## Security notes, honestly

- A key typed into a browser field and used in client-side JavaScript can be seen
  by anyone who opens their own browser's dev tools — this is true of any BYOK
  static app, not specific to this one. Each visitor is only ever exposing *their
  own* key to *themselves*.
- Nothing here transmits a key anywhere except the provider's own API domain.
- If you ever want to hide usage behind your own account instead of visitors'
  keys, that requires a real backend (a small serverless function that holds
  your key and proxies the request) — at that point you're also responsible for
  managing your own costs and rate limits, unlike the current no-cost-to-you setup.

## Customizing

- Brand colors and fonts live at the top of `style.css` as CSS variables
  (`--navy`, `--brass`, etc.).
- The analysis prompt is the `SYSTEM_PROMPT` constant in `script.js` — edit it to
  change tone, add categories, or tune how strict the credibility checks are.
- Default model IDs are in the `PROVIDERS` object in `script.js`. Visitors can
  override the model per-provider from the Settings panel's "Advanced" section
  without touching code.

## Files

```
index.html   structure
style.css    brand styling
script.js    provider logic, image handling, UI
```

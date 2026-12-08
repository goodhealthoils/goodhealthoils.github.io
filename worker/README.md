# Chat helper setup

The chat bubble has three parts, and all of them are free:
- **The bubble** (`assets/js/chat.js`). Turn it on with `chat.enabled: true` in `content/site.yml`.
- **The AI answers** (this folder). A Cloudflare Worker that uses Cloudflare's free Workers AI allowance. It learns from
  `chat-knowledge.txt`, which `build.py` rebuilds from `content/` every time the site publishes. Promo updates teach
  the bot automatically.
- **"Message Stephne"**. Sends an email through Web3Forms (free plan).

## One-time setup (Stephne)
1. **Web3Forms:** go to web3forms.com, enter stephne@goodhealthoils.com, and copy the Access Key it emails you. This key
   is meant to be public, so it's safe to put in `site.yml` as `chat.form_key`.
2. **Cloudflare:** create a free account at dash.cloudflare.com.
   - Copy your **Account ID** (Workers & Pages > Overview, right side).
   - Create an API token: My Profile > API Tokens > Create Token > "Edit Cloudflare Workers" template.
3. **GitHub:** in the repository, go to Settings > Secrets and variables > Actions > New repository secret, and add:
   - `CLOUDFLARE_API_TOKEN` = the token
   - `CLOUDFLARE_ACCOUNT_ID` = the Account ID
4. Run the "Publish chat helper" action (Actions tab > Run workflow). Its log shows the Worker address, ending in
   `.workers.dev`. Put that address in `site.yml` as `chat.ai_url`, then set `chat.enabled: true`.

## Good to know
- If the free daily AI allowance runs out, the bubble offers "Message Stephne" instead, until the allowance resets.
- The model is set in `wrangler.toml` (`MODEL`). A smaller model makes the free allowance go further.
- The bot's rules (voice, no health claims, dōTERRA spelling, OwnerID links) are in `src/index.js` under `instructions`.
  As a safety net, every answer also gets the dōTERRA spelling and `?OwnerID=88739` on doterra.com links.
- Test offline with `node worker/test.mjs` (run `python build.py` first).

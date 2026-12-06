# Pairing the project with Crowdin

Crowdin is a translation platform, not a code host. "Pairing" here means giving
the app read access to your Crowdin project so `/admin` can preview the latest
Vietnamese translations. The app does **not** write back to Crowdin.

## What the current integration does

- Fetches source strings and VI translations through the Crowdin API.
- Matches them to TextMap keys by identifier or unique source text.
- Shows changed / new / unchanged / ambiguous entries in `/admin`.
- Writes nothing: no Crowdin changes, no local data changes.

The Crowdin editor URL cannot be scraped. It needs an authenticated browser
session, so the API token is the supported route.

## 1. Create a Crowdin personal token

1. Sign in at <https://crowdin.com>.
2. Open your avatar menu → **Settings** → **API**.
3. Create a new personal access token.
4. Grant read access to projects and translations
   (`project.translation:read` is required for translations).
5. Copy the token once. Do not paste it into chat or commit it.

## 2. Put the token in `.env`

In Termux:

```bash
cd ~/ScarletTide-Wiki
cp .env.example .env
```

Edit `.env` and set:

```env
CROWDIN_API_TOKEN=your_token_here
CROWDIN_LANGUAGE_ID=vi
```

Leave `CROWDIN_PROJECT_ID` empty for now. `.env` is ignored by Git.

## 3. Find your Crowdin project ID

```bash
npm run crowdin:check
```

The script lists every project visible to the token:

```text
Projects visible to this token:
  123456  Scarlet Tide ZeroERA  sca-tid-zeroera
```

The first number is the numeric project ID. Add it to `.env`:

```env
CROWDIN_PROJECT_ID=123456
```

If the list is empty or the request is unauthorized, check that the token has
project read access.

## 4. Verify the translation feed

```bash
npm run crowdin:check
```

Expected output includes source-string count, translation count, matched keys,
changed entries, and a few samples. Nothing is written.

## 5. Use the preview in the app

```bash
npm run dev
```

Open <http://127.0.0.1:5173/admin> and use **Sync preview from Crowdin**.
The panel shows the same diff as the CLI.

## 6. Configure the hosted site

For Netlify, add the same variables under
**Site configuration → Environment variables**:

```env
CROWDIN_API_TOKEN=...
CROWDIN_PROJECT_ID=...
CROWDIN_LANGUAGE_ID=vi
```

Then redeploy. Keep the token private; use a separate token per environment if
possible.

## What is still missing

Applying fetched translations to the live site is not implemented. That needs
an authenticated staging/commit workflow, or Crowdin OTA / webhook delivery.
The current integration is an on-demand, read-only preview.

## If a token leaks

Revoke it immediately in Crowdin → Settings → API, then create a new one and
update `.env` and the hosting environment variables.

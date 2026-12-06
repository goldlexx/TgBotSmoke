# Display name only — not executed
Approved default name: НЕ КУРЮ / I DON'T SMOKE
Future alcohol bot: НЕ ПЬЮ / I DON'T DRINK

No username, description, short description, command, webhook, token or internal bot heading change. Bot API methods getMyName / setMyName are separate from username and messages. The name is 25 characters, within the 64-character maximum. Payload: telegram-name.json.

## Before a separately authorized metadata release
Use the existing authorized local environment only. Do not copy any token into chat, repo, CLI args, logs or CI. Read getMe to confirm bot identity, and getMyName with omitted language_code, ru, en, and all other supported two-letter ISO 639-1 language codes. There is no API list of localized names; getMyName may fall back to default when no localized name exists. Rate-limit reads, respect 429 retry_after, and keep a local private snapshot of effective values and any unverified codes. If enumeration fails, report incomplete verification instead of claiming universal name coverage. No API read or write was executed by this commit.

## Future authorized application
1. setMyName with exactly the JSON payload in telegram-name.json (no language_code) sets the default.
2. Read getMyName for every previously verified language; for any code returning a different display name, call setMyName with {"name":"","language_code":"<that code>"} to remove the override. Verify again. If a valid locale cannot be verified or reset, stop and report it. Existing overrides already equal to the approved name need no write.
3. Check getMe.username unchanged, verify default and every supported locale, and inspect Telegram clients in Russian and English. Telegram clients may cache metadata. Do not call setMyDescription, setMyShortDescription, setMyCommands, setWebhook or modify BotFather settings.
4. Save effective old names for rollback. If restoration is explicitly authorized, restore prior default and recreate only differing effective old names. getMyName alone cannot tell an explicit override equal to the old default from fallback, so exact prior override topology cannot be reconstructed; effective names can.
Official documentation: https://core.telegram.org/bots/api#setmyname and https://core.telegram.org/bots/api#getmyname .

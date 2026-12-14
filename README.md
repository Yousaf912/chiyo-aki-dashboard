# Chiyo Aki Dashboard (Website data)

A local dashboard for the "Website data" workflow. Click **Run workflow**, n8n reads the dealer website, matches your stock, saves the result to Google Sheets, and the dashboard shows it.

The dashboard includes the **Website data** and **Find customers** workflows, saved results, customer lists, and settings.

## 1. Set up n8n (once)
1. In n8n: **Import from file** -> `n8n/website-data-workflow.json`.
2. Open these 3 Google Sheets nodes, choose your credential and sheet:
   - **Read Our Stock Sheet** - your stock sheet (as before).
   - **Append Result Row** - a sheet tab named `Website data`.
   - **Read Results Sheet** - the same `Website data` tab.
3. In the `Website data` tab, paste the headers from `n8n/google-sheet-headers.csv` into row 1 (one per column).
4. Check the Gemini nodes still use your Gemini credential.
5. Turn the workflow **Active** (top right). The webhooks are `/webhook/website-data-run` and `/webhook/website-data-results`.

To test only one link in n8n, use **Manual Test** and edit the **Test Link** node (saving to the sheet is off there).

## 2. Start the dashboard
```
copy .env.example .env      (Windows: copy, Mac/Linux: cp)
docker compose up --build
```
Open http://localhost:3200

If n8n is not on the same PC, change `N8N_BASE_URL` in `.env`. Try the screens without n8n by setting `DEMO_MODE=1`.

## Notes
- Prices are never written by the AI. Messages contain `[ADD PRICE]`; edit them in the **Our offer** tab, then copy, open WhatsApp or email.
- One run at a time. A run can take a few minutes.
- Each result is stored in one sheet row (split over `result_1..4`). Very large vehicle lists are shortened, with a warning.
- The dashboard keeps run history in `./data`.
"# chiyo-aki-dashboard" 


## Find customers menu

Two screens: **Find customers** (search a country) and **All customers** (the saved list, with one page per customer and a "Find website data" button that opens the Website data form already filled in).

### Set up (once)
1. In n8n: **Import from file** -> `n8n/find-customers-workflow.json`. It contains 3 webhooks: `find-regions`, `find-customers-run`, `customers-list`.
2. The 3 Google Sheets nodes are filled with your "Jamaica Dealers" sheet. Check they point to the right sheet and credential.
3. In row 1 of that sheet, add 3 columns after `status`: `country`, `found_at`, `run_id`.
4. Switch the workflow **Active**.
5. In the dashboard open **Settings** and paste your Serper key. It is stored only in `./data/settings.json` on this computer.

The `.env` paths must match those webhook paths. Production paths (`/webhook/...`) work while the workflow is active. Test paths (`/webhook-test/...`) work only after clicking **Execute workflow** for that webhook in n8n, and only for one request per listen. The run path in the supplied workflow is `find-customers-run` (without a trailing `m`).

### How a search works
- Type a country and press **Find regions**. Gemini lists its cities and regions. Tick the ones you want, or add your own.
- Search queries are optional. If empty, Gemini writes them for your business.
- **Find new customers** skips your dealers (if you pasted names) and everything already in the sheet. **Only my dealers** looks up contacts for the names you paste.
- Finding contacts takes about 10 to 20 seconds per customer, so 60 customers takes roughly 15 minutes.

### Security note
Never paste a key into an n8n Code node or share it in a chat. If a key was shared anywhere, create a new one at serper.dev and paste the new one in Settings.

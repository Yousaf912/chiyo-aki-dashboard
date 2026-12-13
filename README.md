# Chiyo Aki Dashboard (Website data)

A local dashboard for the "Website data" workflow. Click **Run workflow**, n8n reads the dealer website, matches your stock, saves the result to Google Sheets, and the dashboard shows it.

Only the **Website data** menu is built (Run workflow, Results, dealer detail tabs). Other menus show "Coming soon".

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

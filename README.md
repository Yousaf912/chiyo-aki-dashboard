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

## WhatsApp sales AI menu

A WhatsApp-style inbox: chat list on the left, the conversation in the middle, what the AI knows about the customer on the right.

### How it works
1. Open a dealer in **Website data > Results**, go to **Our offer**, check the number, replace `[ADD PRICE]` and press **Open WhatsApp**.
2. The dashboard opens the chat with that number and the offer already in the type bar. Press **Send**.
3. The dealer page now shows **Offer sent** and **Open chat** instead of "Send offer" and the message box.
4. When the customer answers on WhatsApp, your Sales AI workflow replies. In the chat header, **AI replies** switches the AI on or off for that one customer. When it is off the customer's messages still appear, but the AI does not answer; you can type your own replies.

### Set up (once, about 10 minutes)
1. **Sales AI workflow.** In n8n import the separate file `sales-ai-workflow-v3.json` (not stored in this folder because it contains your WAHA key; keep it out of GitHub). It is your "Chiyo Sales AI v2" with the chat logging added (nothing in your sales logic was changed). Pick your credentials again if n8n asks, then click **Execute workflow** on *Manual Trigger (run once)* one time. This creates the chat tables next to `customer_profiles`. Then **Publish**. If you keep v2 active as well, switch v2 off, or both will answer.
2. **Dashboard API workflow.** Import `n8n/whatsapp-dashboard-api.json`. Pick your Postgres credential in its Postgres nodes, run *Manual Trigger (run once)* once, and **Publish**.
3. **WAHA key.** In the dashboard open **Settings > WhatsApp (WAHA) key**, paste your WAHA API key and press Save. The dashboard sends it to n8n (webhook `wa-config`), which stores it in Postgres; both workflows read it from there. You never paste it inside n8n. Do this after both workflows are published.
4. In WAHA, the webhook for message events must point to `http://host.docker.internal:5678/webhook/waha-incoming` (already the case for v2).
5. Rebuild the dashboard: `docker compose up -d --build`.

### What changed in the Sales AI workflow (v3)
- Replies go to the person who wrote in, not to one fixed test number. To test with one number only, type it in *Test Config > reply_chat_id*.
- Every message is saved in Postgres (`chat_messages`, `chat_meta`), so any number of customers and messages work at the same time.
- If a customer sends several messages in a row, the workflow waits 8 seconds (node *Wait For More Messages*) and answers once, to all of them.
- Per-customer AI switch: `chat_meta.ai_enabled`, controlled from the dashboard.
- A message you send from the dashboard is also added to the AI's memory, so it knows what was already offered.

### Notes
- Chats are keyed by the WhatsApp id (for example `18765550199@c.us`). Customers that WhatsApp shows only as a hidden id (`@lid`) get their own chat; they cannot be matched to a phone number.
- Demo mode (`DEMO_MODE=1`) shows sample chats and simulates a customer reply; nothing is sent.
- Webhook paths can be changed with `N8N_WA_CHATS_PATH`, `N8N_WA_MESSAGES_PATH`, `N8N_WA_SEND_PATH`, `N8N_WA_AI_PATH`, `N8N_WA_READ_PATH`.

### Webhook links (all paths)
**A. Dashboard to n8n** (the dashboard calls these; they are the `N8N_WA_*` lines in `.env`, base `http://host.docker.internal:5678`). They all belong to the workflow *WhatsApp dashboard API* and work only after it is **Published**:

| Webhook node | Method | Path | Used for |
|---|---|---|---|
| Chats Webhook | GET | `/webhook/wa-chats` | chat list |
| Messages Webhook | GET | `/webhook/wa-messages?customerId=...` | one chat and profile |
| Send Webhook | POST | `/webhook/wa-send` | send a message |
| AI Switch Webhook | POST | `/webhook/wa-ai` | AI replies on or off |
| Read Webhook | POST | `/webhook/wa-read` | mark chat as read |
| Config Webhook | POST | `/webhook/wa-config` | WAHA key from Settings |

**B. WAHA to n8n** (the one WhatsApp link). In WAHA, set the session webhook to the **Sales AI v3** workflow:
- URL: `http://host.docker.internal:5678/webhook/waha-incoming` (use this when WAHA runs in Docker on the same PC; otherwise use your n8n address)
- Event: `message` only
- Method: POST

Your Sales AI workflow keeps its own webhook path `waha-incoming`; it is unchanged. In WAHA this is set in the session config (`webhooks: [{ url, events: ["message"] }]`) or in the WAHA dashboard under the session's Webhooks.

**C. n8n to WAHA** (sending): `http://host.docker.internal:3000/api/sendText` with the key from Settings. This is already inside both workflows.

If a call says "n8n does not know the webhook", the workflow is not Published, or the path in `.env` differs. After editing `.env` run `docker compose up -d`.

### If the AI does not answer
Open **Settings > WhatsApp links and check > Check WhatsApp connection**. It tells you which link is missing. The usual causes:
1. The Sales AI **v3** workflow is not Published, or the old **v2** is still Published (both use `/webhook/waha-incoming`, only one can). Unpublish v2.
2. WAHA does not call n8n. In WAHA the session webhook must be `http://host.docker.internal:5678/webhook/waha-incoming` (WAHA in Docker) or `http://localhost:5678/webhook/waha-incoming` (WAHA directly on the PC), event `message`.
3. The AI switch for that customer is Off in the chat header.
4. Open n8n > the Sales AI v3 workflow > Executions. No new execution after you message = WAHA is not calling n8n (point 2). An execution with an error = open it and read the red node.

While the AI writes its answer, the customer sees "typing..." in WhatsApp (nodes *Start Typing* and *Stop Typing* in the v3 workflow).

## Stock upload (Stock menu)
Upload your weekly stock file (PDF, Excel .xlsx or CSV, up to 12 MB) on the **Stock** page and choose:
- **Add to current stock**: new vehicles are added below the existing rows; vehicles already in the sheet are skipped.
- **Replace all stock**: the Google Sheet is cleared (header row stays) and only the new vehicles remain. You must tick a confirmation. The old rows are saved as a backup file in the `data` folder (last 5 are kept).

Set up: import `n8n/stock-upload-workflow.json`, select your Google Sheets and Gemini credentials, check that *Read Existing Stock* points to your stock sheet (it uses the same sheet as the sales AI inventory tool), and Publish. The workflow reads the sheet's own column names; if the sheet has no vehicle rows yet, it uses the default list in node *Prepare Chunks* (edit it to match your sheet). Scanned (image) PDFs cannot be read: export Excel or CSV. Nothing is changed in the sheet if no vehicles are found. Path: `N8N_STOCK_UPLOAD_PATH` (default `/webhook/stock-upload`).

### Stock list (view and edit the stock)

Stock now has two sub-menus: **Upload stock** and **Stock list**. The list shows the Google Sheet as a table. Click any cell to change it (for example a price), use **Add vehicle** to add a row, the bin icon to remove one, then **Save changes**. Search filters by any column. Before every save the dashboard keeps a backup copy of the previous list in `data/stock-backup-*.json` (the last 5 are kept). The same workflow file provides the two webhooks: `stock-list` (GET) and `stock-save` (POST); paths `N8N_STOCK_LIST_PATH` and `N8N_STOCK_SAVE_PATH`. Import the new `n8n/stock-upload-workflow.json` (it replaces the old one: delete the old workflow first), select your Google Sheets credential in all Google Sheets nodes and Publish.

### Sales AI behaviour (workflow v4)

- Prices are mentioned only when the customer asks about price.
- When a customer names a price, says a competitor is cheaper by an amount or asks for a discount, the AI says the offer was sent to management and does not ask permission.
- Dealers asking for dealer prices get a clear yes and an invitation to contact you for a better price.
- Payment methods stated: bank wire transfer, credit card and PayPal.
- Alerts to you have a quiet period per kind (table `chat_alerts`): the same kind for the same customer is sent only once per period (3 to 72 hours). Small talk no longer creates alerts.
- Website: set `COMPANY_WEBSITE` at the top of node *Strategy Picker*. While it is empty the AI gives the LinkedIn company page when asked for a website.

## Deleting a chat
Open a chat and press the bin icon. It deletes the messages, the AI's chat memory and the saved customer profile (the AI forgets the customer completely). A customer who opted out keeps only the opt-out flag. Requires the updated *WhatsApp dashboard API* workflow (webhook `wa-delete`, `N8N_WA_DELETE_PATH`).

## Sales AI improvements in this version
Found by testing the chat: mid-sentence line breaks removed; no greeting in every reply; "other dealers are cheaper" is now a price objection (not a trust question); "not interested" always asks why and alerts you; the AI no longer invents management decisions, real-time facts (weather) or wholesale programs; unrealistic offers (like 8000 for a 36,900 vehicle) are answered plainly with cheaper options instead of being "submitted to management"; photos requests alert you; next steps are explained; the Honda Fit question no longer overwrites the customer's wanted vehicle; the same alert is sent at most once per 6 hours per customer; if a customer sends messages while the AI is writing, only one combined answer is sent. Company links are in the Brain prompt (and in `n8n/company-links.md`).


## Japan price (CNF) calculator

Menu **Japan price (CNF)**. It follows the notebook pages step by step:

1. Base price in yen.
2. Auction fee (40,000 yen by default, changeable per vehicle).
3. Team fee (also called supplier or partner fee), worked out from the base price with the fee table: up to 0.5 million yen 60,000; 0.5 to 1 million 80,000; 1 to 2 million 120,000; 2 to 3 million 150,000; 3 to 4 million 6% of the base price; 4 to 5 million 7.5%; above 5 million 10%. The table can be edited and saved on the screen; a base price exactly on a limit uses the lower row.
4. Freight: type the vehicle name and model (and year) and press **Find size**. The size comes from a web search and can be changed. mm are converted to metres, length x width x height gives the m³, times 180 USD per m³ (changeable) gives the freight in USD, which is converted to yen with today's USD to yen rate.
5. Total in yen (base + auction + team + freight) is converted back to USD, your profit % is added, and the result is the CNF price in USD.

The calculation runs in the browser, so it updates as you type. n8n is only used for two lookups: today's USD to yen rate (free public sources, no key) and the vehicle size (Serper key from Settings, Gemini). Import `n8n/cnf-lookup-workflow.json`, select your Gemini credential in *Gemini - Dimensions* and Publish. Paths: `N8N_CNF_RATE_PATH` and `N8N_CNF_DIMENSIONS_PATH`.

How the size is checked: a number is kept only if it really appears in the search results, and the result is marked "Confirmed" only when two different websites give the same size. Otherwise the screen asks you to check it. Other sizes found (older or other versions) are shown as buttons.

## Social media search (SearXNG)

Find customers has two more pages: **Social media search** (pick country, vehicles from your stock, platforms and how
recent the posts must be) and **Social media leads** (the saved list with post link and post date).
The search runs in n8n (`n8n/social-leads-workflow.json`) through a free SearXNG search engine on your PC
(folder `searxng`, step-by-step guide in `searxng/README.md`). Leads are saved to the tab `Social leads` of the
"Jamaica Dealers" spreadsheet (header line in `n8n/social-leads-headers.csv`). Settings: `SEARXNG_URL`,
`N8N_SOCIAL_RUN_PATH`, `N8N_SOCIAL_LEADS_PATH` in `.env`.
Facebook and Instagram are never opened directly: only what the search engine already shows is used,
and many posts show no date there, those are marked "Not shown".

## Market research menu

Type a country (and the vehicles you want to push, default "Indian vehicles") and the dashboard builds a saved report with tabs:
**Import rules and taxes**, **Market and demand**, **Money and logistics**, **Indian vehicles**, **Sales playbook** and **Sources**.

How the workflow (`n8n/market-research-workflow.json`, webhook `market-research`) works, one tab per call:
1. Searches broadly, searches government sites of that country (`site:gov.xx`), then finds the official websites in the results and searches inside them.
2. Reads the official pages first and keeps the parts about the topic.
3. Gemini writes the tab using only the numbered sources. It may not use its own memory.
4. Code (not the AI) rates every statement: **official + cross-checked**, **official**, **not official (1 or 2 sites)**, or **check** (a number is not in the source text). Statements without a source are dropped. Missing answers go into "Not found".
5. The Sales playbook tab is written last and uses the checked facts of the other tabs.

Settings: `N8N_MARKET_PATH` in `.env`, SearXNG (free) or Serper (Settings page) as the search provider, Gemini credential in the two Gemini nodes (the second, "Gemini - Research Backup", runs only if the first model fails or returns nothing).
Reports are saved in `data/market-reports.json`. A government website is recognised automatically; add other official sites (a central bank, a port authority) in the form.
Limits: PDF files are not read (only their search text), and websites that block n8n cannot be read. Always confirm duty rates with the customs authority before quoting them to a customer.

## Facebook reposts menu

You cannot read the company's Facebook page (no access to its token), so this menu works from what you give it: **the company's photo or video and its caption**. The AI turns the long caption into a short, clean post about the vehicle, and you publish it on **your** page.

### How to use it
1. Open **Facebook reposts**. Under **New post** choose the **photo or video** (photo up to 15 MB, video up to 200 MB; leave it empty for a text-only post).
2. Paste the **company caption** as it is.
3. Enter your **country or region** (for example Dubai, Kenya, Australia) and the **phone number** to show on the post. Both are remembered.
4. Press **Write post**. The draft appears below with your photo or video. Edit the text if you like.
5. Press **Publish**. **Write again** rewrites it (for example after changing the region). **Discard** deletes the draft and its file.

### What the post looks like
```
🚙 2026 Kia Sorento Hybrid
Electrified strength, refined to impress

✔ 1.6L turbo hybrid
✔ 6-speed automatic
✔ Premium SUV

📞 +971 55 123 4567

#KiaSorentoDubai #KiaSorento #Kia #CarsForSaleDubai #DubaiCars #KiaSorentoForSale
```
Short, about the vehicle and its specifications. Phone numbers, e-mails, links, social media lines, hashtags and company details of the original caption are removed before the AI sees it, and again from its answer. **More options** has a list of words to always remove (default: the Chiyo Aki names) and the Ollama model.

### Keywords and hashtags
For your region the workflow looks up what people actually search for (Google search suggestions, free, no key) about that vehicle, for example "kia sorento hybrid price dubai". The most searched phrases become the hashtag candidates and the AI picks the best six. These are search-based hashtags, **not live Facebook hashtag rankings** (Facebook does not publish those). If the search is unavailable the post still works with basic hashtags.

### Set up (once) - nothing is typed inside n8n
1. In n8n: **Import from file** -> `n8n/facebook-post-maker-workflow.json`, then switch the workflow **Active** (Publish).
2. In the dashboard open **Settings > Facebook reposts**: enter **your page ID**, **your page access token** and the **Ollama address**, then **Save settings**. The dashboard sends the Ollama address to n8n and makes its own secret key; you never type it.
3. Press **Check Facebook connection**. Each line says OK or Problem with the reason (wrong token, Ollama not running, model missing, keyword search blocked).
4. If n8n runs in Docker and Ollama on the PC, keep the Ollama address `http://host.docker.internal:11434` and run `ollama pull llama3.2` once.

Your page token needs `pages_manage_posts`, `pages_read_engagement` and `pages_show_list`. It is saved only on this computer (`data/settings.json`) and is **never sent to n8n**; the browser only sees its last 4 characters. Photos and videos are kept in `data/fbmedia/` until you discard the draft. If you import the workflow again later, press **Send to n8n again** in Settings.

### Notes
- Webhook paths: `/webhook/fbpost-make`, `fbpost-config`, `fbpost-check` (change the start with `N8N_POST_PATH`, default `/webhook/fbpost`). Once set up, every call needs the dashboard's key.
- Demo mode (`DEMO_MODE=1`) writes simple sample posts without n8n; nothing is posted.

## Car video menu

Type a vehicle (make, model, year, optional variant, country). The menu finds its details and pictures, writes a short caption, and can make a **vertical video (1080 x 1920) with an energetic English male voiceover** for Facebook Reels.

### How to use it
0. **Once:** open **Banner and last screen** at the top of the page (press Edit). Upload your **company logo** and **your photo**, and type company name, your name, role, email or website, WhatsApp number, the last-screen headline and up to three tick points. Press **Save banner details**. They are used in every video. The phone number is also used in captions.
1. Open **Car video**, fill the form and press **Find details and pictures** (one to two minutes). The box **Details or caption of this vehicle** is optional: paste a caption or spec list and the AI takes the facts from it (shown with the source "your details") and still searches the web. Prices, phone numbers, emails and links in your text are ignored.
2. **Details to use**: tick the lines you want. **Confirmed by 2 sites** means two different websites state it; **1 source** means check it yourself. Details come from Wikipedia and web search; they are read from the text with fixed patterns (engine, power, torque, gearbox, drive, range, seats, screen, main features), so nothing is invented. Add your own lines if you like.
3. **Pictures**: the best matches are ticked first (exterior shots, then two interior ones). Pictures of other model years, logos, icons and toys are pushed down, and sharper pictures rank higher. Each shows **Exterior** or **Interior**. Tick the ones to use and put them in order. **Free licence** (Wikimedia Commons, author and licence shown) can be used; **Check rights** pictures come from other websites: use them only with permission. You can also **upload your own** (best quality, no rights problem).
4. **Script**: one line per scene. The first line is the opening, then one line per detail, and the last line is the call to action ("Want the full details? Comment CAMRY or message us on WhatsApp."). Edit any line. **Write voiceover and caption again** rewrites both from the ticked details.
5. **Caption** looks like this:
```
Smart, dependable and ready to drive 🚗
5 facts about the 2026 Toyota Camry:
⚡ 2.5L hybrid engine
⚡ 225 hp
...
Looking for a 2026 Toyota Camry in Jamaica? Comment CAMRY or WhatsApp +92 ... for the full details.
#ToyotaCamry #Toyota ...
```
6. Choose **Post caption and pictures** (one Facebook post), or **Make video**: watch it, **Download MP4** or **Publish as Reel**.

### Video designs (choose one for every video)
Under **Post or make a video** pick **Video design**:
- **Design 1: Bold headlines**: dark background, big condensed headlines, your brand colour as the accent.
- **Design 2: Showroom**: background in your **logo colour**, white label bars, pictures in a white frame with moving road dashes, a subtitle at the bottom, and **numbers that count up** on screen (for example 0 to 225 HP, 0 to 2.5 L) with a rising counting sound and a soft ding when the number lands. Its last screen shows your logo, the vehicle name, the question and COMMENT bars, the WhatsApp bar and your line of text. **No price is ever shown.**
- **Design 3: Infographic**: background in the **opposite colour of your logo** (orange logo gives blue), your logo colour for accent bars. Headlines are typed in with a label bar that wipes across. The scene is chosen from each script line: power, torque and acceleration get a white card with a counting number and a **gauge whose needle swings**; range and speed get a big counting number with a **ruler** and a picture that slides along it; battery size gets a **battery pack that fills**; seats, airbags, gears and doors get **numbered tiles** (with a shield for airbags); gearbox lines get **turning gears**; safety lines get a **shield with a tick**; the opening line slides your picture in with speed streaks; every other line shows your picture in a white frame with road dashes. Subtitles appear a few words at a time with the voice. Sounds: typing clicks when a bar is typed, a rising counting sound and a bell when a number lands, a whoosh at every cut. No price is shown. It needs an FFmpeg that can draw SVG pictures (the Docker image has it; the page shows a check). In the sample video the voice covers every other sound, so the clicks, bell and whoosh are made to match the on-screen moves, and music is still optional (`data/music/`).
- **Design 4: Smart**: reads every line of the script, works out what it is about and builds the scene from **animated icons** chosen for those topics (up to three per line, each with a caption). About 35 icons: pistons moving (engine), spinning turbine (turbo), electric motor, hybrid and plug-in hybrid, battery filling, charging plug with bolts, fuel pump, road with moving lines (range), speedometer needle, torque and energy-recovery arrows, meshing gears (gearbox), four-wheel-drive wheels, snowflake, drive-mode dial, brake disc, airbags, safety shield, camera with waves, headlights with beams, screen, wifi, wireless charging, heated seat, fan, sunroof, wheel, cargo, wrench (warranty), sound, smart key, size arrows, wind over the car, leaf. Numbers in the line count up above the icons. It also works out the kind of vehicle from the whole script (**petrol, diesel, hybrid, plug-in hybrid or electric**) and shows it as a badge on the first scene; the icons follow it (an electric car gets a motor, not an engine, and no turbo or fuel pump; a petrol car gets no charging plug). Lines it finds nothing in show your picture in a frame. Dark background with your logo colour on the icons, the car picture blurred behind them. No price is shown. To add an icon, add it to `server/design-icons4.js` and a word list entry to `TOPICS` in `server/design-smart.js`.
The brand colour is taken from the logo you upload (or type one under **Brand colour**). More designs can be added later; the list is in `server/videomaker.js` (`DESIGNS`).

### What the video looks like (Design 1)
Every script line is one scene with a big headline (the last words in orange), a moving picture in a frame, the vehicle name on top, a progress bar, and a **banner** at the bottom (your photo, name, role, email and company logo; switch it off per video with "Banner with your photo and logo"). The voice reads each line, so text and voice always match; soft whooshes mark the cuts. The **last screen** shows your logo, your photo and name, three green tick points, the headline (for example WANT ONE?), an orange **COMMENT "MODEL"** button and a green **WhatsApp +number** button. Optional background music: put an MP3 in `data/music/` (use music you may use).

### Set up
- Everything from "Facebook reposts" above (workflow, Settings).
- **Import the new `n8n/facebook-post-maker-workflow.json` again** (52 nodes), make it **Active**, then press **Send to n8n again** in Settings > Facebook reposts.
- **Rebuild the dashboard image once**: `docker compose up -d --build`. The image includes FFmpeg, fonts, the headline font Anton and the free **Piper** voice *Ryan* (a male US English voice, about 120 MB, downloaded during the build; needs internet then). If a download fails the build still works: without Anton a plain bold font is used, and without the voice you can make videos with the voiceover switched off. The page shows what is missing.
- A faster, more energetic voice: set `PIPER_SPEED=0.8` (smaller is faster) in `.env`. Another voice: set `PIPER_MODEL`.
- Details and pictures come from Wikipedia, **SearXNG** (`SEARXNG_URL`, default `http://host.docker.internal:8888`) and Wikimedia Commons. If SearXNG is down, details still come from Wikipedia when it has an article for that model and year.
- Projects, pictures and videos are in `data/carvideo/` (the newest 20 are kept). Your page token stays on this computer and is never sent to n8n.

### Good to know
- Always read the details before posting. If Wikipedia and the web have nothing for a very new model, add the lines yourself and press **Write voiceover and caption again**.
- Pictures from other websites are downloaded only from public https addresses (never from your own network).
- Webhook paths: `/webhook/fbpost-carresearch`, `/webhook/fbpost-carscript`.
- Demo mode shows example details and pictures; it cannot make a video.

### Car video cannot reach Gemini
If the Car video screen says "n8n could not reach Google Gemini (The DNS server returned an error ...)", n8n inside Docker cannot look up Google's address. It is not your credential. Test: `docker exec -it n8n nslookup generativelanguage.googleapis.com` (or `docker exec -it n8n wget -qO- https://generativelanguage.googleapis.com`). To fix it, add DNS servers to the n8n service in the compose file that starts n8n, then run `docker compose up -d`:

```yaml
    dns:
      - 8.8.8.8
      - 1.1.1.1
```

Also try: turn off a VPN, restart Docker Desktop, or in Docker Desktop > Settings > Resources > Network turn off "Enable IPv6" if it is on.

## Photo studio menu (make your car pictures professional, free)
**Photo studio** is its own menu in the sidebar, with its own screen. You add pictures of your cars and it makes them look professional. Everything runs on your computer and costs nothing. It is separate from Car video: download the results and upload them in Car video, a Facebook post, or anywhere else.

How to use it:
1. **Add your pictures** (choose several at once, or drop them on the box). JPG, PNG or WEBP, up to 15 MB each; the newest 60 are kept.
2. **Choose the look**: Auto (light cars on a dark showroom, dark or colourful cars on white), White studio, Dark showroom, Brand colour (the colour of your logo) or Clean only (keeps your background). Choose the shape (Facebook post 4:5, wide 16:9, square, or the original shape) and whether to put **your logo on the number plate** and/or a small logo in the corner.
3. Press **Make all pictures professional**. Look at **Before and After** for each picture and press **Download**.

What it does to each picture:
- Fixes light, colour, noise and sharpness gently, so the car keeps its real colour.
- Finds the **number plate** and puts your **logo** on it, with the same size, angle and light as the plate. If the box is in the wrong place, press **Move plate box**, drag it over the plate, and press **Apply and make again**. Your box is remembered for that picture.
- Cuts the car out and places it on a generated studio background. The shadow and the reflection follow the line where the tyres touch the floor (also in 3/4 views, where the near tyre is lower than the far one), so the car sits on the floor instead of floating.
- Keeps only the car: text, logos and other graphics around it (for example in a poster) are removed.
- Makes the windows dark glass, so the street or buildings that show through the glass in your photo are gone (a tickbox, on by default).
- Pictures that are not a clear outside view of a whole car (interior, details, a car cut off by the edge) only get the light and colour fix, and the screen says why.
- Your originals are never changed.

**Set up (once):** the studio is a second container, `photo-studio`. Run `docker compose up -d --build`. The first build downloads the free cut-out model (rembg, about 170 MB) and needs internet; if that download fails, the studio still works with a basic cut-out and the screen says so. The first picture after starting takes up to a minute, the next ones a few seconds each. If the container is not running, the screen says so and a basic light and colour fix is made with FFmpeg (no cut-out, no logo on the plate).

**Good to know**
- Upload your logo first (Car video > Banner and last screen). A PNG with a transparent background looks best on the plate. The same logo is used here.
- Number plates are found automatically on front and rear views; on side views none is expected. The plate finder is least sure on a white plate on a white car; the screen then says "not with full certainty", so check the box.
- Cut-outs of cars with very reflective glass, roof racks or cluttered backgrounds can be rough. Look at After before you use it, and use the original when it is not good.
- Pictures and results are in `data/photostudio/`. The studio address is `STUDIO_URL` (default `http://photo-studio:8000`, set in `docker-compose.yml`).

### Car poster and more backgrounds (Photo studio menu)

- **Make poster** (button on every picture): type the make, car name, optional version, package banner and engine line, choose a badge (Available in stock, Just arrived, Coming soon, Ready for export, Sold), and write up to four features. Paste a description or a feature list and press **Fill the features**: the icons are chosen from the same icon library as the "Smart" video design (you can change any icon). Pick a background colour, check the company name, tagline, phones and websites (filled from your brand settings, then remembered) and press **Make the poster**. The poster is 1620 x 2025 px (4:5) and has your logo on top, the car cut out of your picture, and no price. It needs the photo-studio container and a picture where the whole car can be cut out.
- **Backgrounds**: besides white, dark and brand colour there are ten more: soft grey, sky blue, warm beige, mint, lavender, peach (light) and graphite, navy, wine, forest (dark). Shadows and reflections follow the background.
- After updating run `docker compose up -d --build` (the photo-studio container downloads the Poppins fonts for posters; without internet during the build a plain bold font is used).


## Poster designs and ready-made backgrounds (Photo studio menu)

In **Make poster** you now choose a **Poster design**:

- **Photo or colour scene**: your car on one of the **36 ready-made background pictures** (City, Mountain, Showroom, Desert, Coast) or on a colour. Each picture has its own settings, so the car stands on the road or the floor, at a believable size, with a shadow (and a soft reflection on glossy floors). You can still add your own pictures; for those, set the "ground height" slider.
- **Orange diagonal**, **Minimal white**, **Neon glass**, **Eco green**, **Blueprint callouts**: finished designs with their own background. The car name, package, engine line, badge, 4 features with icons, logo, company, phones and websites come from the form. No price is ever shown.

Rebuild after updating: `docker compose up -d --build` (the studio container has new files: `pdesigns.py`).
The ready-made pictures are in `server/assets/backgrounds/` (with `index.json`: ground height, crop, size, reflection for each).

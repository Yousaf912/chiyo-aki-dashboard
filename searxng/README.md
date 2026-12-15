# SearXNG: free search for the Social media search

SearXNG is a free search engine that runs on your own PC in Docker. The dashboard and n8n ask it
questions like `site:facebook.com "Toyota Aqua" Kingston Jamaica` and it returns the pages found.

You need: Docker Desktop (you already have it for n8n). Nothing to buy, no account.

## Step 1. Start SearXNG

1. Open this folder (`searxng`) in File Explorer.
2. Click the address bar, type `powershell`, press Enter. A blue window opens in this folder.
3. Type this and press Enter:

       docker compose up -d

   The first time it downloads about 200 MB. Wait until it says `Started`.

## Step 2. Check that it works

1. Open `http://localhost:8888` in your browser. You see a search page. Search for `toyota aqua jamaica`.
   You should see results.
2. Open this address (it is the one the workflow uses):

       http://localhost:8888/search?q=toyota+aqua&format=json

   You should see text starting with `{"query": ...`. If you see "403 Forbidden", see Problems below.

## Step 3. Tell the dashboard where it is

The default is already right for Docker Desktop on Windows: `SEARXNG_URL=http://host.docker.internal:8888`
(it is in `.env.example`). If you use a `.env` file, make sure it has this line, then restart the dashboard:

    docker compose up -d --build

## Step 4. Test it from the dashboard

Dashboard > Find customers > **Social media search** > press **Test SearXNG**.
Green message = the dashboard can reach it. Red message = it tells you what to fix.

## Step 5. Prepare Google Sheets

1. Open your **Jamaica Dealers** spreadsheet.
2. Add a new tab (the + at the bottom) and name it exactly: `Social leads`
3. Open `n8n/social-leads-headers.csv`, copy the single line, and paste it into cell A1 of that tab
   (use Data > Split text to columns if it all lands in A1).

## Step 6. Import the workflow into n8n

1. n8n > Workflows > Import from file > `n8n/social-leads-workflow.json`.
2. Open the nodes **Read Existing Leads**, **Append Leads** and **Read Social Leads**. In each one choose your
   Google Sheets credential (the same one the Find customers workflow uses).
3. Click **Publish**.

## Step 7. Run your first search

Social media search > country Jamaica > pick 3 or 4 vehicles > Facebook + Instagram > last 30 days >
**Start search**. A small first run (3 models) takes 2 to 5 minutes. Then open **Social media leads**.
Each lead has the post link and the date of the post. If a search page does not show a date, it says "Not shown".

## How to judge if SearXNG is good enough

After the first runs, check 10 leads: do the post links open? Are they dealers? Are they recent?
If most results are poor or empty, we switch the same workflow to Serper (paid) later; nothing else changes.

## Problems

| What you see | What to do |
|---|---|
| `403 Forbidden` on the JSON address | The `settings.yml` in this folder was not used. Run `docker compose down`, check that the file is next to `docker-compose.yml`, then `docker compose up -d`. |
| Page does not open | Run `docker compose ps`. If it is not running: `docker compose logs searxng`. |
| "port is already allocated" | Something else uses port 8888. In `docker-compose.yml` change `8888:8080` to `8890:8080`, and set `SEARXNG_URL=http://host.docker.internal:8890`. |
| Search works in the browser but returns 0 results later | The engines (Bing, DuckDuckGo...) sometimes block for a few minutes. Wait and test again. Do not run many searches in a row. |
| n8n says connection refused | In the workflow the address is sent by the dashboard. Check `SEARXNG_URL` and that you restarted the dashboard. |
| Start again after a PC restart | It starts by itself with Docker Desktop (`restart: unless-stopped`). |

Stop it: `docker compose down`. Update it: `docker compose pull` then `docker compose up -d`.

The same SearXNG is also used by the **Market research** menu (Search with: SearXNG). No extra setup.

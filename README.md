# Secret Santa – GitHub Pages + Google Sheets

Play Secret Santa online with friends. The website runs free on **GitHub Pages**, and all data is saved in a **Google Sheet** (one tab per table, like Excel). Photos are saved in **Google Drive**.

- Login with name + username + password
- Friend requests by friend ID → make a group → host starts the shuffle
- Each player sees **only their own person**. Tasks show "From your Secret Santa"; the giver's name is never sent
- Photo proof for tasks
- On gift day the Santa reveals themselves to their own person only
- **Try demo**: a 3-player trial (Arun, Priya, Karthik) that runs in the browser — works even before the Google Sheet is set up

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The website |
| `core.js` | Game rules (used by the demo and the backend) |
| `config.js` | Put your Google Apps Script URL here |
| `apps-script/Code.gs`, `apps-script/Core.gs` | Backend code to paste into Google Apps Script |

---

## Step 1 – Put the website on GitHub (get your link)

1. Sign in at **github.com** → top-right **+** → **New repository**.
2. Name: `secret-santa` → **Public** → **Create repository**.
3. Click **uploading an existing file**. Drag in `index.html`, `style.css`, `app.js`, `core.js`, `config.js`, `README.md` (and the `apps-script` folder if you like) → **Commit changes**.
4. Repository **Settings** → **Pages** → *Source*: **Deploy from a branch** → Branch: **main**, folder **/(root)** → **Save**.
5. Wait 1–2 minutes. Your link appears at the top of the Pages screen:
   `https://YOUR-USERNAME.github.io/secret-santa/`

Open it → **Start trial game** works straight away (demo mode).

## Step 2 – Make the Google Sheet database

1. Go to **sheets.google.com** → new blank sheet → name it `Secret Santa DB`.
2. Menu **Extensions** → **Apps Script**.
3. Delete the code in `Code.gs` and paste everything from `apps-script/Code.gs`.
4. Click **+** next to *Files* → **Script** → name it `Core` → paste everything from `apps-script/Core.gs`.
5. Click **Save** (disk icon).
6. In the function list at the top choose **setup** → **Run**. Google asks for permission → **Review permissions** → your account → **Advanced** → **Go to project (unsafe)** → **Allow**.
   (It is your own script; Google shows this for every new script.)
7. Back in the sheet you now see tabs: Users, Sessions, Friends, Groups, Members, Assignments, Tasks, Reveals. A Drive folder **Secret Santa Photos** is created too.

## Step 3 – Publish the backend

1. In Apps Script: **Deploy** → **New deployment** → gear icon → **Web app**.
2. *Execute as*: **Me**. *Who has access*: **Anyone**.
3. **Deploy** → copy the **Web app URL** (ends with `/exec`).

## Step 4 – Connect website to the sheet

1. On GitHub open `config.js` → pencil icon (Edit).
2. Paste your URL:
   ```js
   window.SANTA_API_URL = 'https://script.google.com/macros/s/XXXX/exec';
   ```
3. **Commit changes**. Wait a minute, then reload your GitHub Pages link.
4. Now **Login / Create account** appears. Share the link with friends.

## Changing the backend later

If you edit the Apps Script code: **Deploy** → **Manage deployments** → pencil → *Version*: **New version** → **Deploy**. The URL stays the same.

## Good to know

- Passwords are stored as salted hashes, not plain text.
- The sheet owner (you) can open the **Assignments** tab and see all pairs. Players cannot.
- Photos are shared "anyone with the link can view" so they show inside the game.
- Google Apps Script free limits are fine for friend groups and small offices.

Made by AKIMS TECHNOLOGIES PRIVATE LIMITED — https://akimstechnologies.com/

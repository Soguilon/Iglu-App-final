# IGLÚ — Sales, Attendance, Employee & Branch Management

A static HTML/CSS/JavaScript web app backed by Google Sheets through a Google
Apps Script Web App API. No PHP, no Node backend, no database server —
Apps Script is only the API/database bridge.

```
IGLÚ Website (HTML/CSS/JS) → Google Apps Script Web App (API) → Google Sheets
```

---

## 1. Create the Google Sheet

1. Go to [Google Sheets](https://sheets.google.com) and create a new blank spreadsheet.
2. Name it (e.g. "IGLÚ Database").

## 2. Add the Apps Script project

1. In the sheet, open **Extensions → Apps Script**.
2. Delete the default `Code.gs` content.
3. Create the following files in the Apps Script editor and paste the matching
   file from the `apps-script/` folder of this project into each:
   - `Code.gs`
   - `Setup.gs`
   - `Auth.gs`
   - `Branches.gs`
   - `Employees.gs`
   - `Attendance.gs`
   - `Transactions.gs`
   - `Analytics.gs`
4. Save the project (e.g. name it "IGLÚ API").

## 3. Run `setupSheets()` once

1. In the Apps Script editor toolbar, select the function dropdown and choose
   `setupSheets`.
2. Click **Run**. The first time, Google will ask you to authorize the script
   — approve it (it only touches this spreadsheet).
3. Check the execution log — it will list which sheets were created
   (`Branches`, `Employees`, `Attendance`, `Transactions`) and which already
   existed. This is safe to run again later; it will never delete or
   overwrite existing data.

You do **not** need to run this again. The website never calls it
automatically.

## 4. Deploy the Apps Script Web App

1. In the Apps Script editor, click **Deploy → New deployment**.
2. Click the gear icon next to "Select type" and choose **Web app**.
3. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone
4. Click **Deploy**, authorize again if asked, and copy the **Web app URL**
   (it looks like `https://script.google.com/macros/s/XXXXXXXX/exec`).

Whenever you edit the Apps Script code afterward, use **Deploy → Manage
deployments → Edit (pencil) → New version → Deploy** so the live URL picks
up your changes.

## 5. Configure the Web App URL in the website

Open `script.js` and set:

```js
const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec',
  ...
};
```

Save the file.

## 6. Add the logo and favicon

Place these two files (not included in this ZIP) into the `assets/` folder:

```
assets/iglulogo.png
assets/iglu.ico
```

The app works fine even before these are added — the logo image simply
won't render until then.

## 7. Host on GitHub Pages

1. Create a new GitHub repository and push the contents of this project
   (`index.html`, `styles.css`, `script.js`, `assets/`, etc.) to it.
2. In the repo, go to **Settings → Pages**.
3. Set the source branch (usually `main`) and root folder, then save.
4. GitHub will give you a URL like `https://yourusername.github.io/Iglu/`.

The `apps-script/` folder does not need to be uploaded to GitHub Pages —
it only exists as reference source for the Apps Script project itself
(step 2 above).

## 8. Admin login

```
Username: Iglu@dmin
Password: 1614
```

Logging in as admin opens the **Admin Dashboard**.

## 9. Creating branches

From the Admin Dashboard, go to **Branches → Add Branch**, enter a branch
name and location, and save. It appears immediately in the branch list.

## 10. Adding employees

Go to **Employees → Add Employee**, fill in the employee's name, username,
password, and select their branch, then save.

## 11. Employee login

The employee can now log in on the same login screen using the **Employee**
tab with the username/password you created. This opens the **Employee
Dashboard** with access to **Cashier** and **Attendance** only.

## 12. Using Attendance (Time In / Time Out)

The employee taps **Time In** at the start of their shift and **Time Out**
at the end. The same attendance record is updated on Time Out — a new
Time In is required to start a new record.

## 13. Using the Cashier

The employee fills in one or more items (product type, price, grams, size),
selects a discount (None / Senior Citizen / PWD), chooses a payment method
(Cash or GCash), and completes the sale. Every successful sale is written to
the `Transactions` sheet and instantly reflected in Admin's Today's/Weekly/
Monthly/Yearly Sales and Analytics.

---

## Troubleshooting

**"Network error" or nothing loads:**
- Confirm `CONFIG.API_URL` in `script.js` matches your deployed Web App URL
  exactly, ending in `/exec`.
- Confirm the deployment's "Who has access" is set to **Anyone**.
- Confirm you redeployed (**New version**) after any code change — editing
  the script alone does not update the live URL.

**"Missing sheet" errors:**
- Run `setupSheets()` once from the Apps Script editor (see step 3).

**Employee login fails:**
- Confirm the employee's **Status** column in the `Employees` sheet is
  `Active`.
- Confirm username/password match exactly (case-sensitive).

**Time Out says "Currently not timed in" unexpectedly:**
- Check the `Attendance` sheet — the active record's `Employee ID`,
  `Branch ID`, and `Status` (`ACTIVE`) must match what Time Out is
  searching for. This should not happen in normal operation, since Time In
  and Time Out both use the employee's authenticated session identifiers.

**Sales figures show ₱0.00 with no data:**
- This is expected and correct behavior when there are truly no
  transactions yet for that period — it is not a bug.

---

## Architecture notes

- Apps Script is **only** an API/database bridge — it never serves HTML or
  UI. `doGet`/`doPost` in `Code.gs` dispatch a JSON `action` to the matching
  handler and return a JSON envelope (`{ success, data, message }`).
- Role and branch access are enforced **server-side** in `Auth.gs`
  (`requireAdmin_`, `requireEmployeeOwnsBranch_`), not just hidden in the UI.
- All dates/times use `Asia/Manila` throughout the backend.
- The frontend runs exactly one 5-second `setInterval` sync loop
  (`script.js` → `startSync`) guarded by an `isRefreshing` flag to prevent
  overlapping requests, and it never calls `location.reload()`.
- Sales comparison meters are custom HTML/CSS bars (no Chart.js), with
  widths computed as `(value / maximumValue) * 100`.

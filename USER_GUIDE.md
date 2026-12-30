<p align="center">
  <img src="client/public/logo-full.png" alt="Phyat Paing Logo" width="160" />
</p>

# Phyat Paing (ဖြတ်ပိုင်း) — User Guide

Welcome to **Phyat Paing**, an AI-powered bill and receipt organizer built for Myanmar households, families, and small businesses. This guide walks you through every feature — from scanning your first bill to organizing nested folders, tracking due dates, upgrading your plan, messaging admins, and using the Admin Portal.

> Looking for developer architecture docs in Burmese? See [learn/README.md](learn/README.md).
> Back to project overview: [README.md](README.md).

---

## Table of Contents

1. [Getting Started (Sign Up & Sign In)](#1-getting-started-sign-up--sign-in)
2. [Uploading & Scanning Bills](#2-uploading--scanning-bills)
3. [Dashboard Overview](#3-dashboard-overview)
4. [Managing Bills & Nested Folders](#4-managing-bills--nested-folders)
5. [Calendar & Due Dates](#5-calendar--due-dates)
6. [Spending Analytics](#6-spending-analytics)
7. [Settings & Profile](#7-settings--profile)
8. [Plan, Daily Quota & Upgrading](#8-plan-daily-quota--upgrading)
9. [Support & Messaging Admins](#9-support--messaging-admins)
10. [Admin & Superadmin Guide](#10-admin--superadmin-guide)
11. [Troubleshooting & FAQ](#11-troubleshooting--faq)

---

## 1. Getting Started (Sign Up & Sign In)

![Phyat Paing Login Page](slides/screenshots/01-login.png)

1. Open the app (for example `https://phyat-paing.vercel.app/` or `http://localhost:5173` locally).
2. Switch to **Sign Up** to create a new account.
   - Use a valid email address.
   - Choose a password that is **at least 8 characters long** and includes **at least one number**.
3. Switch to **Sign In** with your registered email and password.
   - After **5 consecutive failed login attempts**, your account is temporarily locked for **15 minutes** for your protection.
   - If you are locked out, wait 15 minutes or ask an admin to unlock your account.
4. Click **Sign Out** at the bottom of the left sidebar anytime to end your session.

---

## 2. Uploading & Scanning Bills

![Upload Bill Page](slides/screenshots/04-upload.png)

Open **Upload Bill** from the sidebar (or tap the **+** button on mobile).

### Supported Files & Languages
- **Formats:** JPEG, PNG, WebP, GIF, BMP, TIFF (up to **10 MB** per image).
- **Myanmar & English bills:** Handles YESB electricity bills, YCDC water bills, MPT/Ooredoo/MyTel bills, and retail receipts — including Myanmar numerals (`၀–၉`) and due-date keywords such as `နောက်ဆုံးပေးဆောင်ရန်ရက်စွဲ` and `နောက်ဆုံးရက်`.
- **Automatic currency conversion:** Foreign currencies (`USD`, `EUR`, `GBP`, `JPY`, `THB`) are detected automatically and converted to `MMK` for storage, then shown in your chosen display currency.

### How to Upload
1. Check the **Plan & Quota Strip** at the top to see how many uploads you have left today.
2. *(Optional)* Choose a destination folder under **Save to folder**, or click **New Folder** / **New Subfolder** right from the upload screen.
3. Drag and drop one or more bill images onto the drop zone (or click to browse).
4. **Background uploads:** You can navigate to other pages while bills are being scanned. Watch progress in the floating card at the bottom-right corner and dismiss it once finished.

### Tips for Accurate Scanning
- Ensure the **total amount** and **due date** are clearly visible, upright, and well lit.
- Avoid blurry, heavily cropped, or blank photos — unreadable images are rejected before saving so they don't clutter your account.

---

## 3. Dashboard Overview

![Dashboard Page](slides/screenshots/02-dashboard.png)

Your **Dashboard** (`/`) gives you an at-a-glance view of your bills:

- **Summary Cards:** Total Bills, Monthly Spending, Unpaid Bills, and Upcoming Due Bills.
- **Budget Alert Banners:** Appear automatically when you reach **80%+** (warning) or exceed **100%** (over budget) of your monthly or category limit.
- **Category Tabs:** Quickly filter recent bills by `All`, `Electricity`, `Water`, `Internet`, `Phone`, or `Shopping`.
- **Quick Actions:** Click a bill's **Click to Pay** badge to mark it paid, or use the top search bar to find a bill by name.

---

## 4. Managing Bills & Nested Folders

![Bills Page with Folder Tree](slides/screenshots/03-bills.png)

Open **Bills** (`/bills`) for the 2-column workspace: **Folder Tree** on the left (collapsible drawer on mobile) and your **Bills Table** on the right.

### Organizing with Nested Folders
- Click **+ New** in the **Folders** panel to create a root folder with a name and color label.
- Hover over any folder to **Add Subfolder** (up to **5 levels deep**), **Edit** (rename, recolor, or move), or **Delete**.
- Select **All Bills** to see everything, **Unfiled** to see bills not inside any folder, or any folder to focus on it.
- Click **Add existing bills** inside a folder to move multiple bills into it at once, or click **Upload Here** to jump straight to `/upload?folderId=...`.
- **Safe Deletion:** Deleting a folder removes the folder and its subfolders, **but never deletes your bills** — contained bills are safely moved back to **Unfiled**.

### Managing Bills
- **Month Switcher:** Use the `<` / `>` arrows or month dropdown to browse historical months.
- **Filter & Search:** Narrow down by category, payment status, or keyword.
- **Paid Counter:** Shows neutral color at `0/N`, amber when partially paid, and green once all bills in view are paid.
- **Due Date Indicator:** Overdue unpaid bills are highlighted clearly; bills without a detected due date show **No due date**.
- **Edit / Delete:** Update title, amount, category, due date, folder assignment, recurring schedule (`monthly`, `quarterly`, `yearly`), or replace the bill image. Deleting a bill removes both the record and its stored image.
- **Export CSV:** Download a spreadsheet of your bills for bookkeeping.

---

## 5. Calendar & Due Dates

![Calendar Page](slides/screenshots/06-calendar.png)

Open **Calendar** (`/calendar`) to track upcoming payments visually:

- **Month & Year Picker:** Click the month/year header to jump quickly across any month (`Jan`–`Dec`) and year. Badges on the month grid show bill counts and overdue items.
- **Day Details:** Click any date to inspect bills due that day and toggle their paid/unpaid status.
- **Upcoming Panel:** Lists bills due over the next 30 days alongside overdue alerts.

---

## 6. Spending Analytics

![Analytics Page](slides/screenshots/05-analytics.png)

Open **Analytics** (`/analytics`) to understand where your money goes:

- **Period Switcher:** Switch between **Week**, **Month**, **Quarter**, and **Year** views.
- **KPI Cards:** Total Spent, Average Bill, Paid Bills, and Overdue Bills with period comparisons.
- **Monthly Spending Chart:** Compare monthly totals at a glance.
- **Spending by Category:** See exact totals and percentages across Electricity, Water, Internet, Phone, Shopping, and Other.
- **Insights:** Highlights your top spending category, overdue status, and completion percentage.

---

## 7. Settings & Profile

| Settings | Profile |
| :---: | :---: |
| ![Settings Page](slides/screenshots/07-settings.png) | ![Profile Page](slides/screenshots/08-profile.png) |

### Settings (`/settings`)
- **Currency:** Choose your display currency (`MMK`, `USD`, `EUR`, `GBP`, `JPY`, `THB`).
- **Plan & Quota:** View your current plan, live daily upload/folder usage, and compare available plans (details below).
- **Appearance:** Switch between **System**, **Light**, and **Dark** themes (applies immediately and saves to your account).
- **Budget Alerts:** Enable/disable alerts and set monthly or per-category spending limits.
- **Security:** Change your password (requires current password; new password must be 8+ chars with at least 1 number).
- **Export:** Download all bills as a CSV file.

### Profile (`/profile`)
- Upload or remove your profile avatar image (up to 5 MB).
- Update your **Display Name** and view your **Member Since** date.
- Check your **Plan & Quota** summary row and click **View details →** to open **Settings → Plan & Quota**.
- Review account statistics (Total Bills, Paid, Unpaid, Total Spent).

---

## 8. Plan, Daily Quota & Upgrading

Open **Settings → Plan & Quota** (`/settings?tab=plan`) to monitor your usage and limits:

- **Daily AI Uploads Bar:** Shows how many bills you uploaded today out of your daily limit (resets daily at **00:00 UTC**).
  - Normal usage appears in **primary blue**, **75%–99%** turns **amber**, and **100%** turns **red**.
  - Staff accounts (`Admin` / `Superadmin`) and plans with limit `0` have **Unlimited** uploads.
- **Folders & Bills Bar:** Tracks your current folder count against your plan's limit plus total bills tracked.
- **Quota Source Badges:** Shows whether your limit comes from your plan default or a **Custom Quota** set by an admin.
- **Available Plans Grid:** Compares all active tiers (`Free`, `Pro`, `Business`, or custom plans configured by your admin).

### How to Request a Plan Upgrade
1. Go to **Settings → Plan & Quota**.
2. Find the plan you want under **Available Plans** and click **Request \<Plan\>** (for example **Request Pro**).
3. You'll be taken straight to **Support & Requests** with the upgrade form pre-filled.
4. *(Optional)* Add your **KBZPay / WavePay transfer reference** in the message and attach a **payment receipt screenshot**.
5. Click **Submit Request**. Once an admin approves it, your new plan and daily quota apply immediately.

---

## 9. Support & Messaging Admins

Open **Support** (`/support`) from the left sidebar (or **More → Support** on mobile) to communicate directly with the admin team.

### Creating a Request
Click **+ New Request** and choose a type:
- **Plan Upgrade** — request a move to another active plan (optionally attach a payment receipt screenshot).
- **Quota Increase** — request a custom daily upload limit (`0` = unlimited, or `1–1000`).
- **Bug Report** — report an issue with an optional screenshot.
- **General Question** — ask anything else.

> Duplicate pending upgrade requests for the same plan are blocked so your inbox stays clean.

### Threaded Conversations & Notifications
- Filter your list by **All**, **Open**, or **Resolved**.
- Click any ticket to read replies, open attached images in full screen, and send follow-up messages (with optional image attachments).
- When an admin replies or approves/declines a request, a **numeric unread badge** appears beside **Support** in the sidebar. Opening that ticket clears the badge immediately.
- Replies to a **Resolved** ticket automatically reopen it. **Rejected** requests are closed; open a new request if you need further help.

---

## 10. Admin & Superadmin Guide

The **Admin Portal** is completely separate from the regular user app for security.

- **Admin Login URL:** `/admin/login` (uses its own separate admin session/cookie)
- **Portal URL:** `/admin`

### Role Hierarchy (`Superadmin` > `Admin` > `User`)

| Capability | User | Admin | Superadmin |
| :--- | :---: | :---: | :---: |
| Use app, own bills, folders, read-only plan, support | Yes | Yes | Yes |
| View Admin Overview, Users list & Inbox | No | Yes | Yes |
| Suspend / Ban / Unlock / Delete regular users | No | Yes | Yes |
| Edit Plan & Quota for regular users | No | Yes | Yes |
| Reply to tickets & approve/reject user requests | No | Yes | Yes |
| Manage `Admin` accounts or staff upgrade requests | No | No | Yes |
| Promote / demote users (`User` ↔ `Admin`) | No | No | Yes |
| Manage API Tokens & Vision AI Provider Keys | No | No | Yes |
| Edit Pricing Plans & Site Settings | No | Read-only | Yes |

### Admin Tabs
1. **Overview:** Total users, bills, tracked volume, 7-day upload chart, system health checks (MongoDB, Cloudinary, Gemini, Groq, OpenRouter), and a clickable **Support Inbox** summary row showing pending requests and unread counts.
2. **Users:**
   - Filter by status (`All`, `Active`, `Suspended`, `Banned`, `Locked`), role (`All Roles`, `User`, `Admin`, `Superadmin`), or search by name/email.
   - Click any user's **Plan & Quota** button (with pencil icon) to open the **Edit Plan & Quota** modal: select a plan, switch between **Plan Default** and **Custom Override** (`0` = unlimited, presets `10` / `50` / `100`), and review the effective quota summary.
   - Suspend, ban (with optional reason — immediately logs the user out), unlock locked accounts, or delete spam accounts (cascades bills, folders, and support tickets).
   - *(Superadmin only)* Switch user roles inline between `User` and `Admin`. (`Superadmin` accounts can only be configured via environment variables.)
3. **Inbox:**
   - Review all user support tickets and upgrade/quota requests.
   - Filter by status, type (`Upgrade`, `Quota`, `Bug`, `General`), or search by email/subject.
   - View attached KBZPay/WavePay payment proofs in full size.
   - Use **Approve & Apply** (with an optional note) to instantly update the user's plan/quota and mark the ticket resolved, or **Reject** to decline without changing their plan.
4. **API Tokens** *(Superadmin only)*:
   - Configure runtime **Vision AI provider keys** (Gemini, Groq, OpenRouter) stored AES-256-GCM encrypted — takes effect immediately without restarting the server.
   - Generate hashed **Service API Tokens** (plaintext shown once at creation) and revoke them anytime.
5. **Pricing:**
   - Configure plan names, taglines, MMK/USD prices, daily upload limits, folder limits, features, highlight badge, and active status. *(Admins see read-only; Superadmins can edit and save.)*
6. **Settings:**
   - Toggle **Allow New Registrations** and **Maintenance Mode** (blocks non-admin uploads with a custom message).
   - Set site name, default currency, global daily upload limit, max file size, and public announcement banner.

---

## 11. Troubleshooting & FAQ

| Issue | What to Do |
| :--- | :--- |
| **"Daily upload limit reached"** | Wait until **00:00 UTC** for the daily reset, or go to **Settings → Plan & Quota** and request a higher plan / quota increase. |
| **Bill image rejected (`422`)** | Re-upload a clearer, brighter photo where the total amount and bill name are readable. |
| **File too large or unsupported type** | Upload a JPEG, PNG, WebP, GIF, BMP, or TIFF image under **10 MB** (SVG and PDF files are not accepted). |
| **Account locked after failed logins** | Wait **15 minutes** and retry, or contact an admin to unlock your account. |
| **Account suspended or banned** | Your access is restricted by an admin; contact your administrator if you believe this was a mistake. |
| **Uploads temporarily paused** | The site is in **Maintenance Mode** — check back shortly once maintenance finishes. |
| **Unread badge didn't clear** | Refresh the page once; opening any unread ticket in **Support** (or **Admin → Inbox**) clears the badge immediately. |
| **I deleted a folder — are my bills gone?** | No. Deleting a folder only removes the folder structure and moves its bills safely to **Unfiled** under **Bills**. |
| **Amounts look different from my paper bill** | Foreign currencies are converted to MMK using live exchange rates and displayed in the currency selected in **Settings → Currency**. |

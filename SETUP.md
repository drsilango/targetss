# TargetSS - setup guide

TargetSS has three parts:

| Part | Where | What it is |
|---|---|---|
| Admin website | `https://targetss.in/` (`index.html`, `admin/`) | You and your team add questions, mocks, notes, library items, plans; see students and payments |
| Student app (PWA) | `https://targetss.in/app/` (`app/`) | Students install it on their phone from the browser; works full-screen with its own icon |
| Backend | Supabase (free tier is enough to start) | Logins, database, security rules, Razorpay payment functions |

`targetss.co.in` can simply forward to `https://targetss.in/app/` so you can print the shorter student link.

Out of the box everything runs in **demo mode** (data saved in the browser only, demo admin `admin@targetss.in` / `admin123`, payments simulated). Going live takes the steps below.

---

## 1. Supabase (backend) - about 15 minutes

1. Go to supabase.com, create a free account and a **New project** (region: **Mumbai, ap-south-1**). Save the database password somewhere safe.
2. Open **SQL Editor -> New query**, paste all of `supabase/schema.sql`, press **Run**.
3. New query again, paste all of `supabase/seed.sql`, **Run**. This loads the 8 topics, 3 plans, 20 starter questions, 3 notes and 2 mock tests.
4. **Authentication -> URL Configuration**
   - Site URL: `https://targetss.in/app/`
   - Redirect URLs: add `https://targetss.in/**`
5. **Project Settings -> API**: copy the **Project URL** and the **anon public** key.

## 2. Connect the website

Open `shared/config.js` and fill in:

```js
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJ...',
SUPPORT_EMAIL: '...',
SUPPORT_WHATSAPP: '91XXXXXXXXXX',
```

The anon key is meant to be public; the security rules in `schema.sql` decide who sees what (free questions for everyone signed in, the rest only with an active plan; content editing only for admins).

**Once live, empty the starter file.** The GitHub repo is public, so replace the question and note text in `shared/seed.js` with empty lists (keep the `export const ... = []` lines) after step 1.3. The live app never loads that file, but anyone could read it on GitHub.

## 3. Make yourself admin

1. Open `https://targetss.in/app/` and **Create account** with your email.
2. In Supabase SQL Editor run:
   ```sql
   update public.profiles set is_admin = true where email = 'your@email.com';
   ```
3. Sign in at `https://targetss.in/` - you now have the admin console. Repeat for any team member.

## 4. Razorpay payments

1. Create a Razorpay account and finish KYC. Start in **Test mode**.
2. Razorpay Dashboard -> Account and Settings -> **API Keys** -> generate a Key ID and Key Secret.
3. Deploy the two payment functions. Easiest route, from a terminal on your computer:
   ```bash
   npm i -g supabase
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxxx
   supabase functions deploy create-order
   supabase functions deploy verify-payment
   ```
   (Or in the Supabase dashboard: **Edge Functions -> Deploy a new function**, paste each `index.ts`, and add the two secrets under **Edge Functions -> Secrets**.)
4. Buy a plan in the app with a Razorpay test card / test UPI. The student turns Pro immediately and the payment appears under **Admin -> Payments**.
5. When happy, swap the secrets to your **live** keys (`rzp_live_...`).

The secret key lives only inside Supabase; the browser never sees it. Each payment is verified (signature and order read back from Razorpay) before the plan is switched on, and buying again extends the current plan.

## 5. Publish on targetss.in (GitHub Pages, free)

1. On GitHub (account `drsilango`) create a repository, e.g. `targetss`, and upload **everything in this folder** (keep the folder structure, including `CNAME` and `.nojekyll`).
2. Repository **Settings -> Pages**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`. Custom domain: `targetss.in`.
3. GoDaddy -> targetss.in -> **DNS**:
   - Four **A** records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (delete GoDaddy's default parked A record)
   - **CNAME** `www` -> `drsilango.github.io`
4. After the check passes (can take up to a day), tick **Enforce HTTPS**. The app needs HTTPS to install on phones.
5. GoDaddy -> targetss.co.in -> **Forwarding** -> forward to `https://targetss.in/app/` (permanent 301).

## 6. Day-to-day

- **Questions**: Admin -> Import / Export. Drop an xlsx in the same columns as your QBace module sheets (`question, option_1..option_4, answer, explanation, image_link`), plus optional `topic` and `free`. The preview flags missing options, bad answers and options over 8 words before anything is saved.
- **Explanations**: IDR plain text (template under Admin -> Setup). Keep blank lines between blocks so tables stay separate.
- **Mocks**: Admin -> Mock tests -> *Apply NEET SS pattern* (3 sections x 50 min, +4 / -1), then pick questions or *Add random* per topic. A free mock should contain free questions only (the editor warns you).
- **Library**: paste links to your HPB series tools and podcasts.
- **Plans**: set real prices before launch (the seeded 999 / 4,999 / 7,999 are placeholders).
- **Giving access without payment** (scholarship, offline payment): Admin -> Students -> *Give plan*.
- **After changing app files**: bump `VERSION` in `app/sw.js` (e.g. `tss-v2`) so installed phones fetch the new version.

## Files

```
index.html, admin/          admin website
app/                        student PWA (manifest, service worker, icons)
shared/config.js            the one file to edit to go live
shared/api.js               data layer (Supabase live / browser demo)
shared/render.js            IDR explanation renderer
shared/seed.js              starter content (demo mode; empty it once live)
supabase/schema.sql         tables + security rules
supabase/seed.sql           starter content for the live database
supabase/functions/         Razorpay create-order and verify-payment
tools/                      scripts that rebuild seed.sql and the icons
```

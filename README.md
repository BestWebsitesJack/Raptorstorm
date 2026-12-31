# Brand OS

Brand OS Version 1 by Best Websites. Each client gets one brand kit. The team keeps the client's website, Google profile, social pages, email signatures and print templates in line with it, and the owner sees a health score, a feed of finished work, a monthly audit and a plain-English search report.

Built with React + Vite on the front end and Supabase for the database, sign-in and logo storage.

## What's in Version 1

**Business owners (client role)**
- **Home**: brand health score out of 100, open issues, a "what we did for you" feed, this month's search headline and a status card for each channel.
- **Brand kit**: edit the logo, name, tagline, colors, fonts and phone with a live preview. **Send to my team** creates one draft for the team to review. Nothing goes live until it's approved.
- **Channels**: previews of the website, Google profile, social cover, email signature and business cards, all drawn from the kit.
- **Search**: the monthly search report once the team sends it.
- **Audit**: the monthly brand audit, with **Save as PDF** using the browser's print dialog.

**Best Websites team (staff role)**
- **Queue**: every pending draft with its reasoning, a before and after, and the exact note the client will see. **Approve and publish** applies the change, marks the check as passing and posts the note to the client's feed. **Send back** returns it, and the client sees nothing.
- **Reports**: enter a month's Google numbers, top searches and traffic sources, write the summary (or start from an automatic draft), then send it.
- **Clients**: add a client, which also sets up the brand kit, 5 channels and 9 standard checks. Each client page lets you flag or clear checks, add drafts, edit details, invite owner logins and **See what the owner sees**.

Security is enforced in the database with row-level security, not just in the UI. Clients can read only their own business, can't read drafts or the team's reasoning, and can only make changes through `submit_brand_kit`. Approvals run through `approve_draft`, which only staff can call.

## Set up your Supabase project (one time)

1. **Create the tables.** Use one of these:
   - In Supabase, go to **SQL Editor**, paste the contents of `supabase/migrations/20261210000000_brand_os_v1.sql` and run it.
   - Or, with the Supabase CLI: `npx supabase link --project-ref <your-ref>`, then `npx supabase db push`.
   - If you've connected this repo with Supabase's **GitHub integration**, it applies files in `supabase/migrations` automatically when they reach your production branch.
2. **Optional: add sample data.** Running `supabase/seed.sql` in the SQL Editor adds the five clients from the prototype. Skip this for a clean start.
3. **Auth settings.** Under **Authentication > URL Configuration**, set the **Site URL** to the Cloudflare Pages address (see below) and add it, plus `http://localhost:5173`, to **Redirect URLs**.
4. **Make yourself staff.** Sign up in the app first, then run this in the SQL Editor:
   ```sql
   update public.profiles set role = 'staff' where email = 'you@yourdomain.com';
   ```
   Roles can only be changed in the database, never from the app.
5. **Invite a client.** Go to **Clients**, open a client and use **Invite** with the owner's email. When they sign up with that email, they go straight to their business.

## Updating an existing project

When a new file appears in `supabase/migrations`, run it in the Supabase **SQL Editor** (or `npx supabase db push`). Run them in date order, and only the ones you haven't run yet.

- `20261211000000_ux_pass.sql` adds the "first audit published" flag for each client (existing clients are marked as published) and lets owners see your note when you send back their brand kit request.

- `20261213000000_plans_billing.sql` adds the four plans (Care, Growth, Pro, Full Service), billing settings (7.8% Hamilton County sales tax, 10-day grace period, $100 extra hour, 1 free month for yearly), subscriptions, the time log and plan change requests.

## Set up Stripe billing (one time)

Plans and the time log work without Stripe. Stripe is only needed for autopay.

1. **Stripe account.** In the Stripe dashboard, turn on **ACH Direct Debit** and **Cards** under Settings > Payments > Payment methods. Under Settings > Billing > Customer portal, choose what owners can do (update payment method, see invoices) and save.
2. **Deploy the functions.** With the Supabase CLI: `npx supabase functions deploy billing-checkout billing-portal billing-change-plan` and `npx supabase functions deploy stripe-webhook --no-verify-jwt`.
3. **Webhook.** In Stripe, under Developers > Webhooks, add the endpoint `https://<your-project-ref>.supabase.co/functions/v1/stripe-webhook` with these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
4. **Secrets.** In Supabase, under Edge Functions > Secrets, add `STRIPE_SECRET_KEY` (from Stripe), `STRIPE_WEBHOOK_SECRET` (the endpoint's signing secret) and `APP_URL` (`https://raptorstorm.pages.dev`). These stay in Supabase and never go in the app or this repo.
5. Try it in Stripe **test mode** first, with Stripe's test bank account and test cards.

Stripe only ever sees plan names ("Pro plan"), never vendor names. A client's price is locked in when they start, so changing a plan's list price later only affects new sign-ups. Use the client's page to change an existing client's price.

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in the two values
npm run dev                  # http://localhost:5173
npm test                     # pricing, tax and payment status checks
```

Both values come from **Project Settings > API** in Supabase: the Project URL and the anon (or publishable) key. These two are meant to be public. **Never** put the `service_role` key, secret key or database password in this app or in `.env.local`.

To run everything on your own machine instead, `npx supabase start` (needs Docker) runs a local Supabase with the migration and sample data already applied.

## Deploy to Cloudflare Pages (all in the browser)

1. In the Cloudflare dashboard, open **Workers & Pages**, choose **Create application**, then the **Pages** tab, then **Connect to Git**.
2. Pick the **Raptorstorm** repository and set the production branch to `main`.
3. Under build settings, choose the **React (Vite)** preset, or enter these yourself:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Under **Environment variables**, add these two values from Supabase **Project Settings > API**:
   - `VITE_SUPABASE_URL`, your Project URL
   - `VITE_SUPABASE_ANON_KEY`, your anon or publishable key
5. Choose **Save and Deploy**. The site goes live at `https://<project-name>.pages.dev`, and every push to `main` redeploys it.
6. Back in Supabase, under **Authentication > URL Configuration**, set **Site URL** to that address and add it to **Redirect URLs**.

The page tells you what's wrong if a setting is missing:
- **"Loading Brand OS…" that never goes away** means the build output directory isn't `dist`.
- **"Connect Supabase"** means the two variables were missing when it built. Add them under **Settings > Variables and Secrets**, then retry the latest deployment.

## Give each client their own look

Each client's app can carry their own logo, colors and pictures of their real website.

1. In the Supabase SQL Editor, run `supabase/migrations/20261223000000_site_look.sql`.
2. Add clients on the **Clients** page. **Paste a list** takes one per line (`Name, website, industry`) or rows from a spreadsheet.
3. Open a client and press **Pull from their website**. It finds their logo, colors, phone, tagline and address, and takes a computer and a phone picture. Check it, then **Save their look**. Anything it can't find, you can upload or type in.

Reading the website works as soon as this is deployed (`functions/api/site-look.ts` runs on Cloudflare Pages). For **automatic pictures**, set this up once:

1. In Cloudflare, go to **My Profile > API Tokens > Create Token > Create Custom Token**. Give it the account permission **Browser Run: Edit** and nothing else.
2. In the **raptorstorm** Pages project, open **Settings > Variables and Secrets** and add `CF_ACCOUNT_ID` (your account ID) and `CF_BROWSER_TOKEN` (the token, as a Secret). Don't put `VITE_` in front of these: that would publish them.
3. Retry the latest deployment.

Cloudflare's free plan allows one picture every 10 seconds and 10 minutes of browser time a day. Without the token, you can still upload pictures yourself.

## Photos and wording from clients

Owners send photos (each with an optional description) and new website wording from **Photos and wording**. It lands in the team's inbox under that client's name, where it can be downloaded one photo at a time or as a zip that includes the text. Files are private to the client and the team.

Run `supabase/migrations/20261229000000_client_photos.sql` once in the Supabase SQL Editor to switch it on.

## What's trending

Each client's home page shows up to five items to order: anything due for a reorder, then your picks, then what's been ordered most lately. It never names a client. Choose picks in **Catalog**, and tick **New idea** for concepts clients haven't tried yet.

Run `supabase/migrations/20261231000000_trending_picks.sql` once in the Supabase SQL Editor to switch on five picks and the starting list.

## Google Analytics and Search Console

Sign in to Google once and Brand OS can fill in any client's monthly report. Access is read-only.

1. In the Supabase SQL Editor, run `supabase/migrations/20261230000000_google.sql`.
2. Open any client. The **Google numbers** card lists the one-time Google Cloud and Cloudflare steps (`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`), including the exact redirect address to use.
3. Press **Connect Google**, then choose that client's Analytics property and Search Console site.
4. In **Reports**, press **Pull from Google**, check the numbers and send.

Google asks for a public home page, privacy policy and terms before it lets you publish the app. They're `about.html`, `privacy.html` and `terms.html`, served at `/about`, `/privacy` and `/terms` without signing in. If you change what the app reads from Google or keeps, update `privacy.html` too.

The Google sign-in is encrypted with a key made from `GOOGLE_CLIENT_SECRET` before it's stored, so changing that secret means connecting again. The code is in `functions/api/google.ts`.

## Monthly brand score history

The audit's score chart reads from `audit_scores`. To record a month, run `select public.snapshot_audit_scores();` in the SQL Editor. You can also schedule it with `pg_cron` for the 1st of each month:

```sql
select cron.schedule('brand-score-snapshot', '0 6 1 * *', 'select public.snapshot_audit_scores()');
```

## Not in Version 1 yet

- Automatic imports from Google Business Profile. Calls and direction requests are typed in on the Reports page for now.
- Publishing approved changes to the actual channels automatically. Approval records the change and tells the client, and the team makes the change by hand.
- Emailing the audit PDF on the 1st of the month.

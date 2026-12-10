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
3. **Auth settings.** Under **Authentication > URL Configuration**, set the **Site URL** to the Cloudflare address (see below) and add it, plus `http://localhost:5173`, to **Redirect URLs**.
4. **Make yourself staff.** Sign up in the app first, then run this in the SQL Editor:
   ```sql
   update public.profiles set role = 'staff' where email = 'you@yourdomain.com';
   ```
   Roles can only be changed in the database, never from the app.
5. **Invite a client.** Go to **Clients**, open a client and use **Invite** with the owner's email. When they sign up with that email, they go straight to their business.

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in the two values
npm run dev                  # http://localhost:5173
```

Both values come from **Project Settings > API** in Supabase: the Project URL and the anon (or publishable) key. These two are meant to be public. **Never** put the `service_role` key, secret key or database password in this app or in `.env.local`.

To run everything on your own machine instead, `npx supabase start` (needs Docker) runs a local Supabase with the migration and sample data already applied.

## Deploy to Cloudflare (all in the browser)

The app is a static site served by Cloudflare Workers. `wrangler.jsonc` is already set up, so every push to `main` builds and deploys automatically.

1. In the Cloudflare dashboard, open **Workers & Pages** and choose **Create application**.
2. Choose **GitHub**, sign in if asked, and pick the **Raptorstorm** repository.
3. Keep the project name as **raptorstorm**. It has to match the `name` in `wrangler.jsonc`.
4. Set **Build command** to `npm run build` and **Deploy command** to `npx wrangler deploy`, which is the default. Leave **Root directory** empty.
5. Under **Build variables and secrets** (in the advanced settings on the setup screen, or later under **Settings > Build**), add these two values from Supabase **Project Settings > API**:
   - `VITE_SUPABASE_URL`, your Project URL
   - `VITE_SUPABASE_ANON_KEY`, your anon or publishable key
6. Choose **Save and Deploy**. The site goes live at `https://raptorstorm.<your-subdomain>.workers.dev`.
7. Back in Supabase, under **Authentication > URL Configuration**, set **Site URL** to that address and add it to **Redirect URLs**.

If the site shows a "Connect Supabase" page, the two build variables were missing when it built. Add them, then go to **Deployments** and retry the latest build.

## Monthly brand score history

The audit's score chart reads from `audit_scores`. To record a month, run `select public.snapshot_audit_scores();` in the SQL Editor. You can also schedule it with `pg_cron` for the 1st of each month:

```sql
select cron.schedule('brand-score-snapshot', '0 6 1 * *', 'select public.snapshot_audit_scores()');
```

## Not in Version 1 yet

- Automatic imports from Google Search Console, Analytics and Business Profile. Numbers are entered on the Reports page for now.
- Publishing approved changes to the actual channels automatically. Approval records the change and tells the client, and the team makes the change by hand.
- Emailing the audit PDF on the 1st of the month.

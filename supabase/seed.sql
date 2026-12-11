-- Sample data matching the Brand OS prototype. Optional: run it in the SQL editor
-- of a fresh project to try the app with realistic data. Safe to skip in production.

do $$
declare h uuid; r uuid; g uuid; k uuid; o uuid; d1 uuid;
begin
  insert into clients (name, vertical, locations, plan, monthly_fee, website, address)
  values ('Harlan & Reyes Family Law','Legal',1,'Signature',1200,'harlanreyeslaw.com','312 Walnut St, Suite 400, Cincinnati, OH 45202') returning id into h;
  insert into clients (name, vertical, locations, plan, monthly_fee, website) values ('Riverbend Counseling','Behavioral health',6,'Multi-location',2000,'riverbendcounseling.com') returning id into r;
  insert into clients (name, vertical, locations, plan, monthly_fee, website) values ('Greenline Lawn & Landscape','Home services',1,'Essentials',500,'greenlinelawn.com') returning id into g;
  insert into clients (name, vertical, locations, plan, monthly_fee, website) values ('Kessler Family Eye Care','Optometry',2,'Signature',1200,'kesslereyecare.com') returning id into k;
  insert into clients (name, vertical, locations, plan, monthly_fee, website) values ('Ohio Valley Chiropractic','Chiropractic',3,'Signature',1200,'ohvchiro.com') returning id into o;

  update brand_kits set tagline='Family law, handled with care.', primary_color='#23395B', accent_color='#A8763E', bg_color='#FBF8F2',
    head_font='Lora', body_font='Source Sans 3', phone='(513) 555-0142',
    voice_do=array['Warm and steady','Plain-spoken, short sentences','Confident, never salesy'],
    voice_avoid=array['Legal jargon in public posts','Words like “aggressive” or “shark”','Discussing any case publicly']
  where client_id = h;
  update channels set detail='harlanreyeslaw.com, 14 pages' where client_id=h and kind='web';
  update channels set detail='4.8 stars from 112 reviews' where client_id=h and kind='gbp';
  update channels set detail='4 staff signatures' where client_id=h and kind='email';
  update channels set detail='Business cards, letterhead, intake folder' where client_id=h and kind='print';

  update checks set passing=false, issue='Facebook and Instagram covers still show the 2023 logo' where client_id=h and key='logo';
  update checks set passing=false, issue='Google lists Saturday 9 AM to 1 PM; your website says closed' where client_id=h and key='hours';
  update checks set passing=false, issue='3 new Google reviews are waiting for a reply' where client_id=h and key='reviews';
  update checks set passing=false, issue='Letterhead still shows Suite 140' where client_id=k and key='print';
  update checks set passing=false, issue='Fall promo still live' where client_id=g and key='posts';
  update checks set passing=false, issue='Mason location missing' where client_id=r and key='hours';
  update checks set passing=false, issue='Two locations show the old phone number' where client_id=o and key='phone';
  update checks set passing=false, issue='No Google update since September' where client_id=o and key='posts';

  insert into drafts (client_id, check_id, channel_label, title, source, why, before_text, after_text, client_note) values
  (h,(select id from checks where client_id=h and key='hours'),'Google','Fix Saturday hours on Google','Found by nightly scan',
   'Website, intake form and voicemail greeting all say closed Saturday. Google still shows 9 AM to 1 PM from an edit made in 2024. Mismatched hours can lower local ranking.',
   'Saturday: 9 AM to 1 PM','Saturday: Closed','Updated your Saturday hours on Google to match your website.'),
  (h,(select id from checks where client_id=h and key='logo'),'Social','Replace Facebook and Instagram covers with the current logo','Found by monthly audit',
   'Both covers were uploaded before the 2024 rebrand and still use the grey two-letter mark.',
   'Cover: 2023 grey mark, old colors','Cover: current logo, navy and bronze, tagline','Refreshed your Facebook and Instagram covers with your current logo.'),
  (h,(select id from checks where client_id=h and key='reviews'),'Google','Reply to 3 new Google reviews','Reviews arrived Tue to Thu',
   'Two 5-star reviews and one 3-star about parking. Replies follow the voice guide.',
   '“Great attorney but parking downtown was a nightmare.” (3 stars)','“Thank you, Marcus. We now validate at the Fourth & Walnut garage.”','Replied to 3 new Google reviews, including one about parking.'),
  (k,(select id from checks where client_id=k and key='print'),'Print','Update letterhead and cards with the new suite number','Found by consistency check',
   'Google and the website show Suite 210 since the move. The letterhead and business card templates still show Suite 140.',
   'Suite 140','Suite 210','Updated your letterhead and business cards with Suite 210.');

  insert into activity (client_id, occurred_at, channel_label, body) values
  (h, '2026-11-24','Google','Posted your November update on Google: holiday hours and the new parking validation.'),
  (h, '2026-11-18','Website + Google','Added Priya Reyes’s new headshot to your website and Google profile.'),
  (h, '2026-11-12','Email','Updated email signatures for 4 staff with the new suite number.'),
  (h, '2026-11-03','Audit','Sent your October brand audit. Score went from 63 to 64.');

  insert into audit_scores (client_id, month, score) values
  (h,'2026-06-01',51),(h,'2026-07-01',55),(h,'2026-08-01',58),(h,'2026-09-01',63),(h,'2026-10-01',64);

  insert into search_reports (client_id, month, impressions, clicks, calls, directions, sessions, forms, queries, sources, next_steps, summary, status, sent_at) values
  (h,'2026-10-01',8120,172,48,33,1140,14,'[]','[]','{}','', 'sent', '2026-11-02'),
  (h,'2026-11-01',9840,214,61,37,1312,19,
   '[{"q":"family law attorney near me","clicks":41,"impressions":2310,"position":4.8,"prev_position":5.1},
     {"q":"divorce lawyer cincinnati","clicks":38,"impressions":1920,"position":6.2,"prev_position":8.9},
     {"q":"child custody lawyer cincinnati","clicks":17,"impressions":880,"position":9.4,"prev_position":14.2},
     {"q":"adoption attorney cincinnati","clicks":9,"impressions":610,"position":7.8,"prev_position":6.6}]',
   '[{"label":"Google search","pct":46},{"label":"Google Maps and your Google listing","pct":21},{"label":"Typed your address or bookmarked","pct":18},{"label":"Facebook","pct":7},{"label":"Other websites","pct":8}]',
   array['Write a page answering “how to file for divorce in Ohio”.','Ask clients whose matters closed this year for a Google review.'],
   'November was your best month this year. 214 people clicked through to your website from Google, 42 more than October, and 61 called straight from your Google listing. Your new custody page is working: you moved from page 2 to page 1 for “child custody lawyer cincinnati”.',
   'draft', null);
  -- The sample clients have been audited, so show their scores.
  update clients set audit_ready = true where id in (h, r, g, k, o);
end $$;

# BesideShop: build guide for the AI coding assistant

Paste this whole file into your AI tool with the current codebase. Run one phase per session.

## 0. Rules for the assistant
- Read the latest uploaded code first. Do not assume earlier fixes exist.
- Return complete files, not patches.
- Finish one phase, run type check, build and tests, report results, then stop.
- Check current official docs for Supabase, Resend and the payment provider before coding against them.
- Never invent claims, testimonials, statistics, partners or tracking data.
- Do not copy Roadkit's code, wording or design. Delete `bundle.js`, `extracted_strings.txt` and `roadkit_chunks/`.
- Where this guide and `BesideShop_PRD.md` disagree, follow this guide.

## 1. Product
Managed sourcing for Nigerian businesses and individuals: request, quote, payment, production, shipping, delivery.
Buyer groups: beauty and food packaging, tech gadgets, fashion and merchandise, corporate organisations. One request form, with optional category-specific fields.
The founder has supplier and freight partners. Suppliers get no login in version 1.
Edge to build: sample approval, dated photo/video evidence, clear fixed versus estimated costs, WhatsApp-friendly updates, one-tap reorder.

## 2. Brand (matches BesideBanq: one company)
- Name: BesideShop. Logo: option A (shopping bag), supplied as SVG: light, dark and icon (also the favicon).
- Colours: Navy #2A238C (primary buttons, icon), Indigo #5149D0 (links, "Shop"), Cyan #31FFFF (accent on dark backgrounds only, never text on white), Purple #7234B3 (secondary accent), Ink #1C1C1C (text and dark sections), White #FFFFFF.
- Status and error colours stay distinct from brand colours, with a text label.
- Fonts (visual match, to be confirmed): Titillium Web for headings, Red Hat Display for body.
- If the BesideBanq web code is supplied, take its exact fonts, spacing and components instead.
- Voice: warm, encouraging, plain. Legal text stays formal.
- UI: mobile first, visible focus states.

## 3. Stack
Keep Vite, React, TypeScript and Tailwind. Add React Router, TanStack Query, Zod and Supabase (Postgres, Auth, Storage, Edge Functions). Resend sends email. Secrets stay server-side.

## 4. Pages
Public: home, how it works, pricing, FAQ, contact, terms, privacy, refund and defect policy.
Customer `/app`: sign in, verify code, onboarding, dashboard, new request (3 steps), request detail, quote comparison, orders, order timeline, payments, invoices, receipts, messages, notifications, account, business verification.
Admin `/admin`: request queue, request detail, quote builder, orders, milestone and evidence upload, payment review, business verification review, suppliers, pricing settings, staff, audit log.
Every list and form needs loading, empty and error states.

## 5. Sign-in with Resend
- Use Supabase Auth email OTP, with Resend configured as custom SMTP. Do not write your own OTP system.
- The email template must contain `{{ .Token }}` so a code is sent, not only a link.
- Verify the sending domain in Resend (SPF, DKIM). Add a DMARC record.
- Set code length to 6, short expiry, resend cooldown, rate limits and bot protection.
- Staff are rows in a `staff` table added by an owner. A user can never make themselves staff.
- Remove the demo logins.

## 6. Database
Tables (uuid keys, created_at, updated_at):
- profiles, organizations, organization_members, kyb_submissions, staff
- requests, request_items, attachments
- suppliers (staff only)
- quotes (versioned), quote_options, quote_lines (label, amount, fixed or estimate)
- orders (snapshot of the accepted option), order_milestones, evidence, sample_approvals
- payments, payment_events (unique provider event id), invoices, receipts
- messages, notifications, pricing_tiers, audit_log

Rules:
- Money is stored as integer kobo or cents with a currency column. Never floats. Never add different currencies together.
- Row-level security on every table. Customers see only their own or their organisation's records. Supplier cost and internal notes sit in staff-only tables.
- Customers cannot directly update status, price, payment or verification fields. Use database functions that check the caller and the current state.
- Quote acceptance is one transaction: not expired, option belongs to the quote, one order only.
- Sent quotes are immutable; a revision is a new version.
- Private storage buckets, short-lived signed URLs, file type and size limits.
- Write tests proving customer A cannot read or change customer B's data.

Statuses:
- Request: submitted, sourcing, quoted, accepted, closed
- Quote: draft, sent, changes_requested, accepted, declined, expired
- Order: awaiting_payment, payment_review, paid, purchasing, sample_approval, production, inspection, shipping, customs, out_for_delivery, delivered, cancelled, disputed
Skip sample_approval or production for off-the-shelf goods.

## 7. Business rules
- Individuals can request immediately. Businesses can also request immediately; CAC and TIN are needed only for tax invoices or credit.
- Service fee by product value in naira, editable in pricing_tiers (confirm with the founder before launch):
  up to 100,000: 10,000; up to 1m: 25,000; up to 3m: 50,000; up to 5m: 100,000; up to 10m: 150,000; up to 50m: 200,000; up to 100m: 250,000; up to 150m: 300,000; up to 250m: 400,000; above: custom.
- Freight comes from partner rates using weight and volume; duty from the product's tariff code, confirmed by the clearing partner. No percentage-of-value guesses. Until rates exist, the public calculator shows the service fee only.
- Do not state escrow, insurance, factory audits, certifications, delivery times or exchange-rate guarantees unless the founder supplies proof and terms.

## 8. Payments and email
- Start with manual bank transfer: proof upload, then staff confirm against the bank statement.
- Add Paystack or Monnify later. Verify webhook signatures, amount and currency; handle duplicates, part payments and overpayments. Check which account type the provider actually offers.
- Resend notifications: request received, quote ready, quote expiring, payment received, milestone updated, delivered.

## Marketing site: themes and animation
- Use `BesideShop-landing-page.html` as the reference for the "How it works" section. Port it to React components.
- Themes: follow the device by default; allow Device, Light and Dark; remember the choice; no flash on load; apply to every page.
- Six steps: request, quote, payment, production and checks, shipping, delivery. Animations explain the step and are labelled as illustrations.
- Use SVG and CSS; add a library only if needed. Animate transform and opacity, pause when off screen or the tab is hidden.
- No visible play or pause buttons. Autoplay runs one cycle, stops on tap, waits on hover or focus, and respects reduced motion.
- Test at 360px, 768px and 1280px in both themes, and on a low-end Android phone.
- Show a step only if the business really does it.

## Marketing site: design standard
- Follow the landing page file for layout, spacing, type, colour and motion. Add a "What you can buy" section with four categories.
- One corner radius (12px), one illustration style, one button style, 8px spacing steps.
- No emojis, decorative symbols, em dashes, gradient text, glass effects, glowing blobs or badge pills.
- No invented statistics, testimonials, partner logos or claims. Short, specific sentences.
- Replace illustrations with real photos of goods when the business has them, shot consistently. Do not use photos without usage rights.
- Add header links, "Start a request" and footer contact and legal links once those pages exist.

## 9. Audit of the current code (verify each before changing)
Everything in the app is front-end only: no API calls, no storage, no routing. A refresh signs the user out.

### Dangerous: remove first
- `RequestDetailPage.tsx`: shows a bank name, "escrow" account name and account number 9920184719. Remove. Show payment details only from the server for a real order.
- Same file and `PortalShell.tsx`: accepting a quote marks it "Escrow Funded" and starts production with no payment.
- `AuthModal.tsx`: any or no code signs in. Demo logins are public.
- `QuickInquiryModal.tsx`: says the inquiry was received but discards it.
- `PortalShell.tsx`: the account switcher turns anyone into a "verified" business with a sample CAC number.

### Scaffolds that need real endpoints
| Where | Now | Needed |
| --- | --- | --- |
| AuthModal send and verify | local state; name, business, phone mostly dropped | Supabase OTP via Resend; save profile and organisation |
| QuickInquiryModal | discarded; description is bound to `productName`; `notes` unused | `submit_inquiry` Edge Function with validation, bot protection, email |
| NewRequestModal | random reference; sample file preloaded; only file names kept; target date not sent; currency not saved | `create_request` function, server reference, Storage upload with progress |
| PortalShell tickets | four hardcoded orders | queries for requests, quotes, orders |
| Accept quote | local update | `accept_quote` function, status awaiting_payment |
| Chat | local; hardcoded officer greeting and "Online" | messages table with Realtime; no fake presence |
| Document downloads | generated text files with invented sizes | stored documents with signed URLs; server PDFs |
| Pipeline stages | derived from a number | order_milestones with real dates and evidence |
| Bell | toast only | notifications table, unread state |
| Search and Ctrl+K | box filters; shortcut label does nothing | implement shortcut or remove label |
| Header FX rates | typed in | remove, or a dated licensed source |
| KPI cards | typed totals such as NGN 28,150,000 and "100% Pre-Cleared" | computed from data, or remove |
| Tracking view | invented vessels and bills of lading | staff-entered shipment records; hide until they exist |
| Factory view and profile | invented factories, audit scores, ISO | hide until there is evidence |
| Operations Desk nav | always opens BS-100028 | a real inbox |
| Request detail | falls back to the first ticket and to sample prices | not found state; never show default money |
| Footer legal links | `#` | real pages |

### Contradictions to settle with the founder
- Transit: landing says air 10 to 14 and sea 35 to 45 days; portal says 6 to 9 and 38 to 45.
- Quote time: "within 24 hours" in places, "24 to 48 hours" in others.
- Process: landing says 4 steps and a 10-step dashboard; portal shows 6 stages. Use one list everywhere (section 6 statuses).
- Fees: sample orders BS-100025 and BS-100022 charge 200,000 and 400,000, but the schedule gives 150,000 and 200,000 for those product values.
- Claims needing proof: escrow, insurance, audits, ISO, fixed NGN, no FX risk, guaranteed delivery, "CAC & TIN registered", company name in the footer.
- Corridors: copy names China, Turkey, Vietnam and India. List only those the partners cover.

## 10. Landing page improvements
Order: header, hero, goods, how it works, who we serve, fee calculator, comparison, FAQ, final call to action, footer. Merge OperatingLayer into the hero or comparison so points are not repeated.
- Goods: merge ProductCatalog's five categories (add food and hospitality) with the new animated section; keep "Request this" prefilled.
- Who we serve: one tab per audience with a small scene; no numbered decoration.
- Fee calculator: animate the figures when values change; service fee only until real rates exist. Slider stops at 20m although fees go higher: add a number input.
- Comparison: stack into cards on phones.
- FAQ: smooth height transition, keyboard accessible.
- Header: mobile menu transition, active section state, theme control.
- Replace the hero "telemetry" mock with the goods art or a clearly labelled sample quote.
- Copy: plain words. Replace "operating system", "telemetry", "dossier", "horizon", "corridor" and "RFQ" with everyday terms.

## 11. Logged-in app
Motion explains change. 150 to 250ms, no looping decoration, reduced motion respected.
- Order timeline: connector fills to the new stage when status changes; current stage labelled in text.
- New request: step transitions, progress bar, real upload progress, success state with reference.
- Quote comparison: totals transition when switching air and sea.
- Lists: skeleton loading, new or updated row highlight once, useful empty states.
- Chat: sending, sent and failed states with retry.
- Notifications panel and toasts: short slide and fade, announced to screen readers.
- Payment: proof upload, "under review", then confirmed only after staff or webhook confirms.
- Mobile: replace the sidebar with a drawer or bottom bar; tables become cards.
- Themes apply to every screen and dialog; dialogs trap focus and close with Escape.

## 12. Workflow
For every phase, in order:
1. Read the latest code. List the files you will change, conflicts and questions. Wait for approval.
2. Make the change on its own branch. Complete files only.
3. Run type check, build and tests. Add tests for new rules.
4. Check 360px, 768px and 1280px in light and dark, with screenshots.
5. Report: done, not done, how it was tested, what the founder must set up. Never claim a test you did not run.
6. Stop. The founder tests, commits, then starts the next phase.

Phases and exit test:
1. Remove dangerous items, Roadkit files and mock claims. Exit: no bank number, demo login or invented data in the build.
2. Brand, themes, routing, shared components. Exit: refresh keeps the page; both themes complete.
3. Landing page. Exit: sections in section 10 work on a real phone.
4. Database, RLS, storage. Exit: customer A cannot read or change B's data.
5. OTP, onboarding, roles. Exit: real emailed code signs in; wrong code fails.
6. Requests, uploads, inquiry form, admin queue. Exit: data survives refresh and appears in admin.
7. Quotes and acceptance. Exit: expired or someone else's quote cannot be accepted.
8. Orders, payments, documents. Exit: no order shows paid without confirmation.
9. Milestones, evidence, chat, notifications, reorder. Exit: two accounts see updates correctly.
10. Business verification, payment provider.
11. Security review, accessibility, performance, backups, error monitoring, launch.

## 13. Definition of done
No console errors; no dead buttons or links; every action has loading, success and failure states; keyboard usable; no emojis, em dashes or invented content; secrets never in the browser; money correct to the kobo.


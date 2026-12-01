# Tracking plan

Every event also carries `page_variant` (set on `<html data-variant="a">`; change it to run an A/B test
of headlines or prices) and, for clicks, `label` (the button text) and `section` (where on the page).

## The demand signals that matter

| Question | Event(s) | Props |
| --- | --- | --- |
| Do people want to upload their own home? | `cta_upload`, `upload_browse`, `upload_files_added`, `upload_drop`, `upload_continue` | `position`; `count`, `plans`, `cad`, `photos` (what they'd send) |
| Which pricing card do they click? | `pricing_select` | `plan`: design-free / plans / kit |
| Is a landmark (no plans needed) a better way in? | `cta_landmark`, `landmark_suggest` | `landmark` |
| Is it a gift? | `gift_card_buy`, `gift_surprise` | |
| Do they convert? | `waitlist_signup` | `intent` (which button brought them), `postcode_given` |
| Would they come back for an account? | `login_open`, `login_provider`, `login_submit`, `signup_open`, `login_forgot` | `provider` |

## Engagement

| Event | When |
| --- | --- |
| `page_view_landing` | page load (`referrer` host) |
| `section_view` | each section 40% on screen, once (`section`) |
| `scroll_depth` | 25 / 50 / 75 / 100% |
| `compare_slider_used` | first drag of the before/after slider |
| `cta_open_demo` | any link to the demo house (`position`: hero / preview / preview-image) |
| `cta_start_build` | header button |
| `demo_control` (on /demo/) | every viewer button: views, doors, lights, Brickify (`label`) |
| `faq_open` | a question opened (`question`) |
| `nav_click`, `nav_menu`, `nav_logo`, `footer_link`, `footer_legal`, `footer_contact`, `social_click`, `theme_toggle` | navigation |

## Catch-all (so every click and submission is recorded)

| Event | When | Params |
| --- | --- | --- |
| `button_click` | any button without its own `data-track` name (dialog close buttons, file remove, etc.) | `label`, `element_id`, `section`, `dialog` |
| `link_click` | any link without its own name | `label`, `link_url`, `link_type` (anchor / internal / outbound / email) |
| `form_submit_attempt` | every form submit, valid or not | `form_id`, `dialog` |
| `form_error` | early-access form rejected | `form_id`, `error` |
| `dialog_open` / `dialog_dismiss` | dialog shown / closed with Escape | `dialog`, `intent`, `method` |
| `login_submit`, `waitlist_signup` | successful submissions | see above |
| `contact_submit_click`, `contact_submit` | contact form button / message sent | `topic` |
| `contact_email_click`, `footer_contact` | email address clicked | `position` |

## Google Analytics 4

The Google tag is in `index.html` `<head>`. Measurement ID: `G-RSCH9P73X0`.
`site.js` also sends GA4 recommended events so GA's built-in reports work:

| Our event | GA4 event also sent |
| --- | --- |
| `waitlist_signup` | `generate_lead` (`lead_source` = intent) |
| `contact_submit` | `generate_lead` (`lead_source` = contact-<topic>) |
| `login_submit` | `login` (`method` = email) |
| `pricing_select`, `cta_landmark` | `select_item` (`item_list_id`, `items`) |

**Admin settings in GA4**
1. Key events: mark `generate_lead` (main conversion), and optionally `upload_continue` and `pricing_select`.
2. Custom definitions: create **event-scoped custom dimensions** (parameter name = dimension name):
   `label`, `section`, `dialog`, `intent`, `topic`, `plan`, `landmark`, `provider`, `position`, `lead_source`,
   `link_type`, `element_id`, `form_id`, `error`, `question`, `page_variant`, `postcode_given`.
   **Custom metrics** (event-scoped, standard unit): `count`, `plans`, `cad`, `photos`, `percent`.
   Parameters only appear in reports after they're registered, and not retroactively.
3. Data streams > Web > Enhanced measurement: leave page views, outbound clicks and scrolls on;
   turn **Form interactions off** (site.js tracks forms more reliably).
4. Data retention: 14 months.

**Testing**: open the site with `?debug=analytics`. Events log to the browser console and appear
in GA4 > Admin > DebugView.

## Google tag gateway (Cloudflare)

Serves the Google tag and its measurement requests from a first-party path on brickifymyhome.com,
so fewer are lost to ad blockers and browser privacy features. Requires the domain's DNS on
Cloudflare with the record proxied (orange cloud). With the Cloudflare integration no code change
is needed: Cloudflare rewrites the `googletagmanager.com` URL in the page as it's served.
Set up either from Google (Google tag > Admin > Google tag gateway > Sign in to Cloudflare) or from
Cloudflare (dashboard > Google tag gateway > brickifymyhome.com > enter the tag ID and an unused
measurement path such as `/metrics`). Once active, the page source served to browsers shows the
tag loading from `https://brickifymyhome.com/metrics/...`.

## Suggested funnel (GA4 Explore > Funnel exploration)

`page_view` → `section_view (upload)` → `upload_files_added` → `upload_continue` → `generate_lead (lead_source=upload)`

A useful early read: of visitors who reach pricing, what share click a plan, and which plan.

## Shop (/shop/): purchase intent

Payments aren't live. Pressing **Pay** saves the attempted purchase to the site's own database
(Cloudflare D1, via `/api/attempt`), then offers to reserve the order (`/api/reserve`).
**The tally lives at `/admin/`** (attempted purchases, attempted purchase value, average, reserved
orders, funnel, drop-off, and every attempt with its contact details). All values AUD incl. GST.

Every event below goes to GA4. Events marked ★ are also stored first-party (`/api/e`), so the admin
funnel counts them even when an ad blocker stops Google Analytics.

| Event | When | Key params |
| --- | --- | --- |
| `view_item` ★ | shop page loads | `value`, `items` |
| `section_view` | product / parts / shipping section seen | `section` |
| `kit_select` ★ | Complete kit / Parts pack chosen | `kit`, `value` |
| `kit_spares_toggle`, `parts_edit`, `parts_reset`, `parts_filter`, `parts_search` | configuring the kit | `part`, `colour`, `qty`, `method`, `search_term` |
| `add_to_cart` ★ / `remove_from_cart` ★ / `cart_qty_change` | cart changes | `value`, `items`, `method` |
| `view_cart` ★ / `cart_close` ★ | cart opened / closed | `source`, `method` (button, escape, backdrop, checkout) |
| `cart_restored` ★ | returning visitor still has items in the cart | `value` |
| `cart_abandon` ★ | left the page with items in the cart | `value`, `reached` (cart / details / pay / soon) |
| `add_shipping_info` ★ | shipping option changed, delivery details entered | `shipping_tier`, `state` |
| `begin_checkout` ★ | Checkout pressed | `value`, `checkout_id` |
| `checkout_field` | a checkout field filled in (field name only, never the value) | `field`, `filled` |
| `checkout_error` ★ | a checkout field rejected | `step`, `error` |
| `checkout_back` | back from payment to details | |
| `checkout_abandon` ★ | checkout closed before finishing | `step`, `seconds` |
| `add_payment_info` ★ + **`purchase_attempt`** ★ | **"Pay $X" pressed** | `value`, **`attempt_value`**, `shipping`, `tax`, `pieces`, `attempt_number` |
| `order_reserved` ★ + `generate_lead` | reservation saved | `transaction_id` (BMH- reference), `value` |
| `reserve_decline` ★ | "No thanks" after the payment notice | `value` |

**In GA4**: mark `purchase_attempt` and `order_reserved` as key events. Create a custom metric
**Attempted purchase value** (event scope, parameter `attempt_value`, unit Currency) and custom
dimensions `kit`, `shipping_tier`, `state`, `step`, `reached`, `method`, `source`, `field`.
Then Explore → Free form: rows = Event name (filter `purchase_attempt`), values = Event count and
Attempted purchase value.

## Uploads and projects (concierge)

★ = also stored first-party and counted on /admin/.

| Event | When | Key params |
| --- | --- | --- |
| `upload_browse`, `upload_drop`, `upload_files_added` ★, `upload_file_removed`, `upload_rejected` | choosing files | `count`, `plans`, `cad`, `photos`, `mb`, `reason` |
| `upload_continue`, `upload_details_open` ★, `upload_details_abandon` | details dialog opened / closed without sending | `files` |
| `upload_submit_click`, `form_error` | send pressed / a field rejected | `error` |
| `upload_start` ★, `upload_complete` ★ (+ `generate_lead`), `upload_failed` ★, `upload_retry` | the upload itself | `files`, `mb`, `product`, `seconds`, `error`, `stage` |
| `project_link_copy`, `project_link_open` | after upload | |
| `project_view` ★, `project_error` | customer opens their project page | `outputs`, `has_quote`, `project_status` |
| `project_model_open` ★, `project_image_open`, `project_pdf_open` | customer opens their 3D model, a preview image, instructions | |
| `project_order_attempt` ★ + `purchase_attempt` | "Order my kit" pressed (counted in the attempted-purchase tally) | `value`, `attempt_value` |
| `project_reserved` ★ + `generate_lead`, `reserve_decline` | reserve / no thanks | `value`, `transaction_id` |
| `demo_control` (on /model/) | every viewer control | `label` |

GA4 never sees the private project key: the project and model pages send a cleaned page address.

## Hero demo video

| Event | When | Params |
| --- | --- | --- |
| `video_start` | first play (autoplay, muted, when the hero is on screen) | `autoplay`, `muted` |
| `video_progress` | 25 / 50 / 75% of the first loop | `percent`, `muted` |
| `video_complete` | first loop finished | `muted` |
| `video_sound_on` / `video_sound_off` | sound toggled (turning sound on restarts the video) | `at` (seconds) |
| `video_play` / `video_pause` | play/pause button | `at` |

The video doesn't autoplay for visitors who prefer reduced motion or have data saver on, and pauses when scrolled off screen.
Compare `video_sound_on` rate and upload starts (`upload_files_added`) against the old static hero by setting `data-variant` on `<html>`.

## Paid parts list and plans (project page)

| Event | When |
| --- | --- |
| `project_unlock_view` | the customer sees the unlock card (`value` = price) |
| `project_unlock_click` | Unlock button pressed (also sends GA4 `begin_checkout`) |
| `project_unlock_error` | checkout could not start (`error`) |
| `project_unlocked` | server-side, when a payment is confirmed or access is granted (`value` = amount, `method` = stripe / admin) |
| `project_pdf_locked` | a locked instruction book was clicked |
| `project_export_csv`, `project_export_bricklink` | parts-list exports downloaded |

The funnel is `project_view` -> `project_unlock_view` -> `project_unlock_click` -> `project_unlocked`.


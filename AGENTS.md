<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Wedding application
- Keep the public landing independent of private wedding records; public HTML and social metadata must never disclose invitation data.
- Store invitation access and group membership in Cloud with RLS; update contacts are not identities and must never grant access.
- Reserve two numbered administrator slots in the protected roles table; administrative policies also require MFA assurance level 2.
- Keep guest copy in a browser-safe locale dictionary, including separate Arabic-script and Latin-script Lebanese variants, for consistent direction handling.
- Use the public /admin portal for sign-in and MFA setup only; fetch management data through authenticated server functions whose role and AAL2 checks precede every private query.
- Generate emailed access codes with hosted Auth and deliver through the connected email provider only after the sender is verified and access-email sending is explicitly enabled; never generate custom OTPs or expose them in responses.
- Record administrative event and setting changes with database audit triggers; clients may only read the audit log.
- Temporary administrator email tests must use an explicitly configured single recipient and the provider's owner-only sender, without marking the official domain verified; this prevents test mode from enabling guest or announcement delivery.
- Shared replies and plus-one registrations use transactional database functions with optimistic versions and row locks; concurrent recipients must choose before overwriting an answer.
- Keep invitation permissions in every protected server function and RLS policy; public personal-link exchange hashes the bearer invitation token and uses hosted Auth to establish a session.
- Sign photo URLs only after the caller's RLS-visible photo rows are selected; uploads use a private storage adapter boundary and validated image bytes.
- Retain only seating data in device-local offline storage, tied to the signed-in identity; clear it on sign-out or failed online access revalidation.
- Store group content, seating, delivery simulations and photo moderation in separate application tables with audit triggers; exports exclude authentication tokens and signed media URLs.
- Create a complete invitation through an admin/AAL2-gated transactional database function, so a failed recipient or eligibility insert cannot leave a partial group.
- Keep bearer invitation links in transient administrator dialog state only; regenerating a link revokes prior access, and changing a sign-in email clears the old identity and link.
- Exchange each personal link once per mounted route and verify hosted Auth on a fresh nonpersistent client, never the shared privileged client, to prevent cross-guest session contamination.
- Render private postcard artwork only from access-checked signed storage URLs and personalize text in browser-safe locale dictionaries; this keeps group data and original artwork out of public assets and previews.
- Store per-person update contacts on wedding guests through a validated transactional RPC, mirror consented channels to group delivery contacts, and enforce a contact before saving guest replies; contact edits never change invitation identity.
- Run music catalogue search through an authenticated server function whose provider credentials stay server-side, with the query and response mapping in a browser-safe module; without credentials the section keeps working through manual entry instead of exposing the provider.
- Keep the couple's names, the wedding date, the venue and the reply deadline in the protected settings row, returned only by invitation-checked server functions; locale dictionaries and tests hold wording only, never these details or a real person's address.
- Change one setting at a time through the partial settings action; never rewrite unrelated settings with defaults.
- WhatsApp goes through the WhatsApp Business connector gateway (LOVABLE_API_KEY + WHATSAPP_API_KEY), never graph.facebook.com; its notifications arrive at /api/public/whatsapp/webhook verified with @lovable.dev/webhooks-js, because the connector fixes that path and signs with the connection key.
- A recipient's personal link is worked out, never drawn at random (HMAC of the server key, the recipient and `access_valid_after`): every message carries the same link, only its hash is stored, and renewing it from the administration is what revokes the one before. Messages open the page they are about (`/lien/<token>#page`); a message to an address or number a group typed for a member carries the group's first recipient's link only while the `contact_links` setting is on.
- Plan reminders per person in `src/lib/reminders.ts`: whoever owes a reply is written to at what they gave; people without contact, and open additional places, are named to the group's first recipient. The case travels with each delivery as the readable `Manque : …` line.
- Exports are Excel workbooks written in the browser by `src/lib/xlsx.ts` (no library, text never written as a formula); `src/lib/exports.ts` builds their sheets and leaves out tokens and signed addresses.
- Sign-in offers three ways, for guests and administrators alike (`src/components/sign-in-choice.tsx`): a code by e-mail, a code by phone, a password. The code by phone is Supabase's own one-time code, sent on WhatsApp with a template of the "authentication" category (`whatsapp_code_template`, switched on by `phone_codes_enabled`). The browser is never told which account a number stands for: the code is checked by a server function on a fresh non-persistent client and only the session comes back. A guest's number counts only if a group gave it with consent and it belongs to one group (`recipientForNumber` in `src/lib/sign-in.ts`); an administrator's number is the one they recorded for their own account (`admin_phones`). The answer to a code request by phone is the same whether the number is known or not.
- A reminder names every person it speaks of, the reader included, in each language (`awaitingLine` in `src/lib/mail.ts`); e-mails open with "Mariage de …" built from the settings (`weddingOf`), never with names written in the code.
- The short name of a moment among the reply's choices is read through `replyLabel` (`src/lib/programme.ts`) both when the programme is saved and when a guest opens the reply: a language left empty takes the translation of a usual word, then the moment's title in that language.
- The administration has its own paper (`:root:has(.admin-shell), .admin-shell` in `src/styles.css`): `--background`, `--card`, `--popover` and `--invitation-paper` are one colour there, as on the guests' side, so nothing shows as a rectangle of another shade. Its menu is `adminMenu` in `src/components/admin-dashboard.tsx`; every id it lists must be rendered by `AdminWeddingSuite`.
- Every page of the administration but the overview is built from `src/components/admin-panel.tsx`: a `PageHead` (title, one line of purpose, what acts on the whole page), then its subjects, each in a `Panel` (a band with an icon and a name, then the content). A new page or a new subject uses them; lists inside use `admin-rows`, counts `admin-figures` or `admin-table`, states a `Badge`. The band and the pills are the only tinted grounds of the administration.
- The guests' reply (`src/components/group-rsvp.tsx`) is one card per person: presence, then for someone coming a row each for the moments, the meal and the song, with the name and the contact details behind their own folds. A person who has not answered and is not the first of the group shows as one line with a "Répondre" button; every card stays mounted so one button saves them all. The whole programme names its moments, "a part" lets them be ticked: both take one line, so nothing moves. What a reply needs and lacks (a name, an address or a number) is opened, never left behind a fold.
- In the administration a group's recipient is chosen among that group's guests (name and address taken from the guest); a group is found by its name or by the name of one of its guests.
- The drive from each lodging to the day's arrival place is what the couple typed for that lodging (`driveMinutes`), else what the server worked out, never a guest's browser (`computeTravelDrives`, `src/lib/travel-drives.ts`): Nominatim places an address, the OSRM demo server times the road. Both are free public services with rules that must be kept (https://operations.osmfoundation.org/policies/nominatim/, https://routing.openstreetmap.de/about.html): nothing is asked unless the administrators ticked the choice on the travel page (`travel.driveAuto`, off by default, never switched on by code), at most one Nominatim request per second (`geocodePause`), a few addresses per call (`geocodeBatch`), only when the page is saved, the site named in `User-Agent` and `Referer`, every position and duration kept in `wedding_settings.values.travel_drives` so an address is never asked twice, and the OpenStreetMap and OSRM credit with the "fix the map" link shown under the table whenever a computed drive is shown. Never add address auto-completion or any other use of these services. Guests receive minutes only.
- The dress code is an opening line, a band for what applies to every outfit and two cards ("Pour elles", "Pour eux") beside the illustrations; an older one-text page is split by `splitDressBody`. On the programme the line and its dots are gold (`--programme-line`) and the route and calendar links take `--primary`, as the sign-out link does.
- A message is an audience, one text per language and the page its button opens (`src/lib/message-spec.ts`, shared by the Messages page and the server so that the people counted while writing are the people written to). No table changed: the subject column keeps the subject in the site's main language, the body column one JSON document with every text and the audience (`writeStoredMessage`), the kind column `reminder` when the audience is "reply missing" and `announcement` otherwise, followed by `@page` when the page is not the kind's own. A body that is not such a document is a message from before and still goes the way its kind always went (`messagePlan` without an audience): never remove that path while such rows can exist.
- A message with an audience is written person by person (`audiencePlan`): at the person's own sign-in address, address or agreed number; whoever gave none is named to the first recipient of their group, in a sentence the site adds in the reader's language (`awaitingLine` for a reminder, `concernsLine` otherwise). The note kept with each delivery ("Manque : …" or "Pour : …") is what that sentence is rebuilt from: keep it when a delivery fails or is retried (`deliveryNote`). A WhatsApp number is only ever written to with its owner's agreement, and an address that opted out receives no message except a reminder owed to the person who signs in with it.
- "Relances automatiques" is nothing more than the same reminder programmed several times before the reply deadline: each is an ordinary programmed message, cancellable in the history, whose recipients are worked out when it leaves. `sendMessageTest` sends only to the signed-in administrator's own address. Message templates (`src/lib/message-templates.ts`) hold wording only.
- A guest gives an e-mail address and a phone number for each person before a reply is saved (`bothContacts`, checked again in `saveGuestContact`); an administrator answering for someone needs only one of the two. What is missing is marked on the field itself once saving was tried, and only for as long as it is missing. The number is kept only with its owner's agreement: that rule lives in the database and is not to be worked around.
- "Description du site" (`site_description` in the settings: a title per page, one sentence, a thumbnail) is the only part of the settings anyone may read without signing in: `siteInfo` (`src/lib/site.functions.ts`) returns it and nothing else, and `/api/public/site-image` serves the one picture named there, whose place is never taken from the request. Every route builds its head with `siteHead`. Never add a private setting (names, date, venue, deadline) to what these two return; the administrators are told that what they type there is public.
- Whether an administrator needs the second sign-in step is decided by the database (`wedding_is_admin`), which follows the setting only once its update was run (`lp27-supabase-4-seconde-verification.sql`). The site never opens that door itself: `adminIdentity` only reports the mismatch so that the sign-in page can explain it.
- A code by phone leaves only once a test code proved the code template (`whatsapp_code_verified`, set by `sendTestCode`, reset when the template's name changes), as a message leaves only once a test message proved its template. "État des lieux" in the settings shows what is wired, proved and switched on; it changes nothing.

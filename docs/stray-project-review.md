# Hope for Stray Dogs & Cats — review checkpoint

Status: design and deployment approved; image publication permission confirmed by the user. No real payments or remote migrations have been performed.

Permanent public URL: https://ygvoice.org/hope-for-stray-dogs-and-cats.html

## Image

User selected `public/ChatGPT Image Jan 1, 2027, 01_19_40 PM.png` from upstream main (0df6df6).
Original: 1536 × 1024, about 3 MB. Review asset: `hope-stray-dogs-cats.webp`, 1290 × 860, 251406 bytes. The full 3:2 frame is retained; no crop, stretching, content regeneration or retouching.
The user explicitly confirmed that Your Global Voice has permission to publish the supplied image.

## Attribution

The existing immutable cause remains `animal-welfare`. The root project is `hope-for-stray-dogs-and-cats`. Seven stable designation IDs identify the seven approved support choices; the root designation represents Where Support Is Most Needed. Existing general support and Voices for Dignity identities are unchanged.

The server registry owns `rootProjectId` and `supportPurpose`; clients cannot supply or override them. Existing request fields and provider credentials, payment flags, amounts and recurrence handling remain unchanged. Stripe metadata, authenticated webhook records and provider confirmation retain the root project and support purpose. PayPal retains attribution in its existing saved donation intent; one-time order descriptions include the purpose. Shared monthly PayPal plans remain amount-based and attribution stays on the saved subscription intent rather than creating duplicate plans per purpose.

The optional additive 0005 SQL seeds are prepared for the existing sandbox D1 ledger. Nothing has been run remotely. Production continues to use the existing Worker and durable storage.

The donor's Donate link opens the existing donation page with cause and selected project designation; no separate checkout, account, Worker or database is created.

## Before publication

Merge the upstream image-only commit without discarding the approved work. Publish through the existing Pages and Worker build pipelines, and confirm both deployments plus read-only live selection/provider readiness before reporting completion. Existing request validation fails closed for unrecognized designations during rollout. Do not create real charges for validation. The D1 migration remains unapplied; production uses existing durable storage.

# Baby registry

Open `/registry/`. The invitation’s Registry Here button opens this page.

## Edit the wishlist

In the Supabase dashboard → Table Editor → `registry_gifts`:

- Edit `name`, `description`, `category`, and `quantity_needed`. Categories: Feeding, Clothing, Bath time, Sleep, Outings.
- Set `image_url` to a public HTTPS product photo or a local asset path. Starter images are illustrations.
- Add an optional HTTPS `shopping_url`. Add `estimated_price` and `currency` (default TTD) if desired. No prices or shop links have been invented.
- Use `sort_order` to arrange gifts. Set `active` to false to hide a gift while preserving its reservations.
- Do not reduce `quantity_needed` below the quantity already reserved.

## Manage reservations

Open `registry_reservations` to see guest names, optional phone numbers, gift IDs, and quantities. Set `status` to `cancelled` to release a reservation. Guests cannot read this table, edit gifts, or cancel other guests’ reservations.

The labelled connection-test reservation is already cancelled and consumes no stock.

## Implementation

`registry.sql` is the initial schema and starter seed migration, already applied to this project. Do not rerun the migration on the existing database. The page shares the public credentials in `_assets/rsvp-config.js`.

The public catalog RPC returns gift information and availability only. Reservations use a per-gift row lock to prevent simultaneous overbooking, and a request UUID to make retries idempotent. Guest details stay in the private table. This is a gift reservation system; guests purchase gifts separately.

## Database verification

`tests/registry_database.py` is an integration test for a fresh, disposable local PostgreSQL database only. Create roles `anon` and `authenticated`, apply `registry.sql`, then run the test with `REGISTRY_TEST_DATABASE` pointing at that disposable database. It creates test reservations, so never point it at production or an existing database. It checks validation, public privileges, retry idempotency, cancellation, and six simultaneous claims for one gift.

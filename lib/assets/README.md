# Project assets and the data map

Every address a website's business has online (the site, social profiles, Google
Business Profile, review sites, blog, shop, parasite pages, anything else) is a
**project asset**. Adding one reads it and sends what it says to the part of the
suite that uses it.

| File | Job |
| --- | --- |
| `kinds.ts` | The eight asset kinds, the platform list, and how an address is labelled. Safe to import in pages. |
| `scan.ts` | Reads one address (one guarded fetch) and returns the `Facts` it found. Free. |
| `routes.ts` | **The data map.** One row per fact: which assets it comes from, where it goes, the rule, and whether it is live, a next step, or planned. |
| `apply.ts` | The writers. One per live row in `routes.ts` that writes outside `project_assets`, with the same id. |
| `store.ts` | The `project_assets` table, one per website database. |

Screens: Add website (website switcher) and Settings → Project Assets
(`app/admin/assets/page.tsx`). API: `app/api/assets/route.ts`.

## Adding a feature

1. Put a row in `routes.ts` first. An idea that is not built yet goes in with
   `status: 'planned'`, so it is on the map before any code exists.
2. If the scan has to read something new, add it to `Facts` in `scan.ts`.
3. If the fact has to be written to another table, add a writer in `apply.ts`
   with the same id as the row. A writer never overwrites what a person set,
   never adds the same thing twice, and only spends money when the caller said so.
4. Flip the row to `status: 'live'`.

Settings → Project Assets → "Where the data goes" draws `routes.ts` as it is, so
the page cannot disagree with the code. The written version, with the reasons and
the open ideas, lives in the ACE vault:
`PROJECTS/ACE BUSINESS SUITE/Apps & Services/ACE MARKETING SUITE/data-routing-map.md`.

A scan must run inside the request that asked for it: the database is picked from
the signed-in user's website, so a background job would write to the wrong one.

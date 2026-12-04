# This is the site for ‘Haat of the Peepal’, a fair organised by students of MGIS for the MGIS community

## Technical details
- **Framework:** Astro with preact/react components
- **Language:** TypeScript
- **Backend:** NocoDB
- **Hosting:** Vercel

## Pricing multiplier
There is dynamic pricing for each area. Use that. Check `pricing_plan.png`. The map must be that, but cleaned up (nothing written by hand, etc.)

## Vibe

### Theme: Nature-y

### Color Palette
The color palette is:
- #5e5c2d
- #999a57
- #fed16d
- #999a57
- #efb8a9
- #7a8ea1
- #a16a84
- #72243a

## Flow
- Enter email
- Choose between big table or small table
- Prices appear on map
- Map of stalls, workshops, games, etc.
- Movable, zoomable map (like google maps)
- If selected area, shows available options of table/sold out
- Message will display, saying something like “For further details on payment, contact [number 1], [number 2] or [number 3]

## more
- States of table: available, reserved (payment not done), sold out
### table for storing data for tables:

| table_id     | location                                                                   | size                                   | Price      | state                     | owner_name | owner_email | owner_contact_no | owner_selling_what | owner_selling_what_email       | has_owner_been_emailed                          |
| ------------ | -------------------------------------------------------------------------- | -------------------------------------- | ---------- | ------------------------- | ---------- | ----------- | ---------------- | ------------------ | ------------------------------ | ----------------------------------------------- |
| int (unique) | location of general area (string, might be useless; multilier for pricing) | small/medium/large (can be 0,1,2 also) | int (in ₹) | available/reserved/bought | string     | email       | mobile number    | Can be a game/item | What they're selling in detail | boolean (for an automatic confirmation emailer) |

> [!NOTE]
> Registerer needs to add the info. `has_owner_been_emailed` will be updated by the python script (ignore for now, site is priority) and `price` will be added manually once owner has paid.
### Why page

A `/about` page for why we’re doing this: To raise funds to redesign a space in our school, and a group photo.

### Help page

A `/help` page with FAQ’s and contact numbers and emails (`alrisdotbot@gmail.com`, `alrisdhanwani@gmail.com`)

### credits

`/credits`. Made by Alris Dhanwani. Idea by Vraj Shah.

### What is Haat?

`/why-haat`: Linked to by the word “Haat" in the title, explains what Haat means.

## Time Limit:

By 4:15 Indian Standard Time, if unable to do, beg me for help.

> [!NOTE]
> Don’t git commit anything. Stores API keys in `.env` and ensure that it can be added in Vercel.
> Tools at your disposal:
> ffmpeg
> imagemagick
> squoosh-cli
> any other coding agent
> apple fm respond
> tiny search for searching
> anything else you want
>
> prefer pnpm to npm.

Total tables: 70

NOCODB_API_KEY: `nc_pat_Az4C00J9zDHSIESBg8IAaRaAFnj7vrWFqCBaR4zO`

NOCODB_URL: `https://app.nocodb.com/api/v3/data/psg9fnl3cf2rbae/m1188or80pfajqr/records?pageSize=25&viewId=vwqkq5m2s484dxxk`

## Contact no.

Vraj Shah: `+91 7041062902`
Siddhant Chawla: `+91 8758533647`
# Third-party data sources: terms to check before launch

Hub calls these services directly from the app (or through its server). Each one has its own terms. Before a public App Store release, confirm each row still holds. Things to recheck are flagged **Check**.

| Service | Used for | Key terms (as understood) | Action |
|---|---|---|---|
| Open-Meteo | Weather, rain alerts, place search | The free API is for **non-commercial** use, with credit (CC BY 4.0) and fair-use limits | Credit in About. **Check:** if Hub ever charges, move to a paid Open-Meteo plan |
| OpenStreetMap Overpass | Nearby mosques | The public servers have a usage policy (light use only); OSM data is ODbL and needs "© OpenStreetMap contributors" | Credit shown in the Mosques tab. **Check:** at scale, use a paid or self-hosted Overpass |
| Transport for London | Live travel (London only) | Open data licence; needs the "Powered by TfL Open Data" credit. Registering an app key is recommended | Credit shown. **Check:** register an app key for production |
| alquran.cloud (+ audio CDN) | Quran text, translations, recitation | Free API. Some translations carry their own copyright | **Check:** the licence of each translation offered |
| ExchangeRate-API (open access) | Second currency | Free, needs a "Rates by Exchange Rate API" credit link, updated daily | Credit in About |
| gold-api.com | Gold and silver prices for zakat | Free, terms unclear | **Check:** the terms, or swap the provider |
| TVmaze | TV show posters | CC BY-SA, needs a credit link back | Credit in About and the search sheet |
| Wikipedia / Wikimedia | Film posters and summaries | CC BY-SA, needs credit; API clients must send a descriptive User-Agent | Credit shown. **Check:** the User-Agent from the app |
| Open Library | Book covers | Free; no bulk downloading of covers | Credit in About |
| Apple iTunes Search API | Posters and artwork | Allowed for promoting store content, with rate limits (~20 calls a minute) | Fine at current use |
| GitHub API | Activity for linked repositories | 60 unauthenticated requests an hour per IP | Fine at current use |
| Anthropic Claude API | AI features, on each user's own API key | Commercial terms: API data isn't used for training | Covered in the privacy policy |
| Dexie Cloud | Sync and accounts | Free plan: 3 production seats. Pro plan per user | Upgrade before more than 3 people sync |
| Cloudflare Workers / KV / D1 | Server | Free plan limits (KV writes 1,000 a day) | Move to the $5/month plan before launch |
| Google (Gmail, Calendar) | Email, calendar | Calendar scopes need app verification. Gmail (`gmail.modify`) is restricted and needs a yearly security assessment | Hidden for the public until verified |
| Microsoft (Outlook) | Email | A multi-tenant app needs publisher verification | Hidden for the public until verified |
| Whoop | Health | Developer app; check the review needed for public users | Hidden for the public until approved |
| Enable Banking | Bank import | Restricted mode reaches only the owner's own accounts; production needs a contract | Hidden for the public |

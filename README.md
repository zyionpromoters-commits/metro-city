# 3D site map

An interactive 3D map of a plot layout. Visitors can find a plot, see its size, facing and status,
and ask about it on WhatsApp. Built with Vite and Three.js. All project data lives in
`public/data/`, and the code in `src/` holds nothing specific to one client.

## Run it

```bash
npm install
cp .env.example .env.local     # then fill in the two values (both optional for local work)
npm run dev                    # http://localhost:5173
npm run validate               # check public/data/*.json
npm run build                  # production build in dist/
npm run preview                # serve dist/ on http://localhost:4173
```

Useful addresses:

| Address | What it does |
|---|---|
| `/?plot=230` | Opens plot 230 with its card (the link that "Share this plot" sends) |
| `/?view=map` | Opens straight on the satellite map |
| `/?calibrate` | Setup tool: click boundary corners on the satellite photo to get GPS values for `map.json` |
| `/?utm_source=…&utm_medium=…&utm_campaign=…` | Ad links. The source is kept for the visit and saved with each enquiry |

## Data files (`public/data/`)

| File | Holds | Who changes it |
|---|---|---|
| `layout.json` | Plot shapes, numbers, areas, facing, roads, common-use sites, cameras. Generated, so don't edit it by hand | Rebuilt with `tools/cad-import/` |
| `project.json` | Name, approval, contact numbers, WhatsApp messages, colours, the Details tabs, the Highlights list (star button; icons: power, water, road, trees, park, solar, star), the Locality list (pin button; group icons: school, road, hospital, temple, nature, work; items are [name, distance]; distances show only with "showDistance": true), the 30% sales badge ("promo": value, two lines, terms for the *, seconds on screen; show: false hides it) | By hand |
| `map.json` | GPS of boundary corners, map type, ground height grid. No API key here | By hand or with `?calibrate` |
| `plot-status.json` | `"plot number": "sold" \| "booked"` (missing = available) | Sales team, often |
| `plot-sides.json` | The side lengths written on the CAD plan, one per side of each plot's drawn shape (`null` = no figure on the plan: the drawn length, rounded to ½ ft, is shown). The plot card, the 3D side labels and the main frontage show these; the drawing and the areas are not changed. Optional | Rebuilt with `tools/cad-sides/build.mjs` from the plan PDF |
| `plot-sheet.json` | The client's plot sheet, for the plots it marks Available: sides, area in sq.ft and cents. For those plots it is final and replaces the CAD figures and the drawn area on the card and the 3D labels (only while the plot is available in `plot-status.json`). The drawing is not changed. Optional | Rebuilt with `tools/plot-sheet/build.mjs` from the sheet downloaded as CSV |
| `surroundings.json` | The real neighbourhood for the 3D view: wind turbines, roads, railway, power lines, water, village names (OpenStreetMap). Optional | Rebuilt with `tools/surroundings/` |

### Updating plot status

1. Edit `public/data/plot-status.json`, e.g. `"231": "sold"`. Remove a line to make a plot available again.
2. Run `npm run validate`. It catches typos and plot numbers that do not exist.
3. Commit and push. Vercel redeploys in about a minute. The file is served with `no-store`, so
   visitors see the change on their next load.

## Settings (environment variables)

Set these in `.env.local` for local work, and in Vercel → Project → Settings → Environment
Variables for the live site. Both end up in the public JavaScript, so each one has to be locked
down where it is issued.

| Name | What | If empty |
|---|---|---|
| `VITE_GMAPS_KEY` | Google Maps Platform API key | The **Map View** button is greyed out. The 3D site still works |
| `VITE_LEAD_ENDPOINT` | `/exec` URL of the Apps Script in `apps-script/leads.gs` | The form still opens WhatsApp, but nothing is saved |

### Google Maps key

The map loads only when a visitor taps **Map View** (top right), so the key costs nothing until then.

1. Google Cloud console: create a project, link a billing account, and enable the **Maps JavaScript API**
   and the **Map Tiles API** (needed for the photorealistic 3D map).
2. Create an API key. Under **Application restrictions → Websites**, add the live address, e.g.
   `https://<project>.vercel.app/*` and any custom domain. For local tests add `http://localhost:5173/*`
   and `http://localhost:4173/*`, then remove them once you're done.
3. Under **API restrictions**, allow only the two APIs above.
4. Set a daily quota cap and a budget alert in Billing.

If 3D tiles are not available, the app falls back to a 2D satellite map with the plot outlines.
Problems with the key are shown in plain words on the map screen.

Map View opens about 3 km out, with Google's place names on (`"mapType": "HYBRID"` in `map.json`;
`"SATELLITE"` starts with names off). The site is marked by its name tag and a yellow glow. Park,
temple and road labels appear only when zoomed in. Villages, the highway and the railway from
`surroundings.json` get labels with distances, and arrows at the screen edge while they are off
screen. Zooming out is capped, and the view can't wander more than `areaRadiusM` from the site.
**Back to site** brings it home.

### Ground height grid (satellite view)

Google's 3D ground under the site is not flat. The layout model drawn on top of it has to sit at the
same height, or parts of it are hidden under Google's ground. `map.json` holds two settings for this:

- `groundAltitudeM`: the typical ground height in metres. It's used on its own when there is no grid.
- `ground`: a grid of heights every few metres (`x0`, `z0`, `step`, `nx`, `nz`, `h`), in the layout's
  metres. The model, labels and boundary line follow it.

The grid was measured from Google's 3D map with `tools/ground/` (see its README). Measure it again
only if the GPS corners change a lot; small corner corrections need no change.

### Real neighbourhood (3D view)

The 3D view draws what is really around the site: the wind turbines, the highway and village roads,
the railway, high-voltage lines, canals and ponds, houses along the village streets, and the names of
nearby villages with their distance. It all comes from OpenStreetMap, within 2.4 km of the site:

```
node tools/surroundings/osm.mjs            # download and write public/data/surroundings.json
node tools/surroundings/osm.mjs --cached   # rebuild from the last download (tools/surroundings/osm-cache.json)
```

Run it again if the GPS corners in `map.json` change. The public OpenStreetMap servers are often busy:
the tool retries, and keeps the previous copy of anything it could not download. Google's map data
can't be copied like this (its terms forbid it); Map View already shows Google's own 3D imagery.

- OpenStreetMap's licence needs the credit "© OpenStreetMap contributors" on screen. The 3D view
  shows it in a corner whenever `surroundings.json` is used. Don't remove it.
- The turbine size (78 m tower, 82 m rotor) and the house shapes are typical, not measured. Positions
  of turbines, roads, lines and water are real.
- Delete `surroundings.json` to go back to the generic countryside.

### Lead form → Google Sheet

Follow the steps at the top of `apps-script/leads.gs`: paste it into the sheet's Apps Script
editor, put the alert email in `CONFIG.NOTIFY_EMAIL`, run `setup`, deploy it as a web app, and copy
the URL into `VITE_LEAD_ENDPOINT`.

- **Leads**: name, mobile, best time, plot, plot status, source, page. These come from the
  **Offers** form. A plot card's **Enquire on WhatsApp** opens WhatsApp straight away, with no form.
  On phones it opens the WhatsApp app directly, and the message carries no page link.
- **Enquiries**: every WhatsApp tap (plot cards, the WhatsApp button). It holds no personal data.
- **Summary**: totals, most asked-about plots, sources, and a daily count.
- **No lost leads**: each lead is saved in the visitor's browser first. If the send fails or takes
  longer than 4 s, it is retried on their next visit.
- **No double rows**: the same mobile for the same plot within 10 minutes is saved once.

## Analytics

[Vercel Web Analytics](https://vercel.com/docs/analytics) counts page views. Turn it on under
Project → Analytics. Only the page path, the `plot` number and `utm_*` values are sent. Names and
mobile numbers never go to analytics. Analytics runs only in the production build on Vercel, so
a 404 for `/_vercel/insights/script.js` in local preview is expected.

## Deploy (Vercel)

1. Push this folder to a Git repository and import it in Vercel. It is detected as Vite, so the build
   command is `npm run build` and the output folder is `dist`.
2. Add the two environment variables, then redeploy.
3. Commercial use needs a Vercel **Pro** team. The Hobby plan is for non-commercial use only.
4. `vercel.json` sets the cache headers: `plot-status.json` is never cached and built assets are
   cached for a year. It also sets basic security headers.

## Code map

```
src/main.js            start-up order, select / deselect a plot, URL parameters
src/state.js           shared state and a small event bus
src/data/              loading, validation (shared with tools/validate-data.mjs), units, colour modes
src/scene/             Three.js: renderer (renders only when something changes), plots, roads,
                       trees, surroundings, real neighbourhood, entrance arch and wall, common use,
                       selection, cameras
src/ui/                top bar, find, colour modes, legend, camera chips, compass, details sheet,
                       plot card, lead form
src/map/               Google 3D map (+ GLB model of the layout), 2D fallback, ?calibrate (streetview.js is kept but has no button)
src/analytics/         Vercel analytics, lead sending and retry queue, UTM capture
apps-script/leads.gs   Google Sheet backend for enquiries
tools/                 validate-data.mjs, the CAD → layout.json converter (cad-import/), ground height grid (ground/),
                       real neighbourhood from OpenStreetMap (surroundings/)
```

# Ballast

A red diving bell shows how a returned purchase can take a rewards balance below zero, and why the same return must only count once. Independent interview project by Abdallah Safi. Every event is invented. It does not use, describe or make claims about Brim Financial's software.

## Open it

Open `index.html` in a browser. There is nothing to install, no server is needed, and the page makes no network requests. Any static host works too.

## The example

| Delivery | ID | With ID check | Without |
| --- | --- | ---: | ---: |
| $800 purchase | `pur_1` | 400 | 400 |
| 400 points spent as a $4 credit | `red_1` | 0 | 0 |
| Purchase returned | `ret_1` | −400 | −400 |
| Same return delivered again | `ret_1` | −400 | −800 |
| $1,000 purchase | `pur_2` | 100 | −300 |

Each balloon or iron weight is 100 points. The ID plate is the mechanism: the bell keeps `ret_1` after the first delivery, so a second load with the same plate is not attached.

## Rules used

Source: [Brim Rewards Terms and Conditions (PDF)](https://static.brimfinancial.com/brim/pdf_files/2024_ROC_Brim_Rewards_Terms_and_Conditions_EN-upd.pdf), created 15 March 2024, read 21 December 2026.

- Page 2: the standard Brim Mastercard earns 1 point per CAD $2 of net purchases. A return removes the points it earned, the balance can go negative, and later points offset that first.
- Page 3: the standard redemption rate is 100 points for $1, redeemable from $1, against the statement balance.

Assumptions: standard Brim Mastercard, primary cardholder, active account in good standing, purchases in Canadian dollars with no bonus offers, and a statement balance large enough for the credit. Amounts move in $200 steps so nothing rounds.

Ignoring a repeated event ID is this demo's engineering choice. The terms do not discuss it.

## Reproduce a run

Choose **Download events (JSON)** at the end or under **Details**, then:

```sh
npm run replay -- path/to/ballast-events.json
```

It recomputes every balance from the events and fails if the file disagrees. The export has no timestamps, so the same choices give the same file.

## Build and test

Node 20 or later.

```sh
npm ci
npm run build          # writes ballast.js
npm test               # ledger rules, every slider combination, export
npm run test:browser   # real Chrome; add `-- folder` to save screenshots
```

`src/ledger.js` holds the rules, `src/scene.js` the 3D scene, `src/flat.js` the 2D drawing used when WebGL is missing, and `src/main.js` the story and controls.

With scripts off, `noscript.css` shows the worked example as text.

Pausing motion finishes the current step at once. The reduced motion setting starts the page paused.

## Third-party work

- [three.js](https://threejs.org) 0.170.0, MIT: `licenses/MIT-three.txt`
- Dela Gothic One, SIL OFL 1.1, subset to Latin: `licenses/OFL-DelaGothicOne.txt`
- Onest, SIL OFL 1.1, subset to Latin: `licenses/OFL-Onest.txt`

All shapes, textures and shaders were made in code for this project.

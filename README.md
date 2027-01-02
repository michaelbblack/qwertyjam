# KEYTAR

You know how to type, so you already know how to play. KEYTAR turns the computer keyboard into an instrument: keys
further right and further up always sound higher. Play one of the built-in songs, or drop in a Guitar Pro tab, pick a
part, and a band plays the rest.

## Run it

```
npm install
npm run dev
```

## Check it

| Command | What it does |
|---|---|
| `npm test` | Game logic, in a second or two: timing, scoring, resuming, saves, key layouts, songs, tab import |
| `npm run test:e2e` | The real game in a browser: a whole song, holding, importing, reloading. About two minutes |
| `npm run check` | Everything GitHub runs on each push |

The browser tests need `npx playwright install chromium` once.

## Put it live

`main` is what players get: Railway deploys every push to it. Work happens on other branches, and reaches `main` once the
Check workflow is green.

## Songs

This repository and the site are public. Only public-domain songs belong in `src/data/songs`. Never commit tab files:
they are transcriptions of copyrighted songs. The tests make their own from a tune of their own
(`tests/support/tab.ts`).

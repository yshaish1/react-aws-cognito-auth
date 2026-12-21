# Contributing

Needs Node 24.

```bash
npm install
npm install --prefix tests/react18
npx playwright install
```

| Command | |
| --- | --- |
| `npm test` | Tests in Chromium, Firefox and WebKit |
| `BROWSER=firefox npm test` | One browser |
| `npm run test:react18` | The same tests on React 18 |
| `npm run format` | Format and lint |
| `npm run build` | Build the package |
| `npm run size` | Check the size limits |

The first group of tests in `tests/auth.test.tsx` is the 2.x contract. If a change breaks it, the change needs a major version.

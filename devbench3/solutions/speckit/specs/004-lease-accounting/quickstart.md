# Quickstart: validate lease accounting

```sh
cd server && npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage
npx vitest run test/fo4-leases.test.ts test/fo4-migration.test.ts
```

Manual: create a household, entity, `PUT books {framework:"ru",currency:"RUB"}`, add custom accounts `01.01`,
`76.01`; `POST leases` (see contracts/api.md); `GET schedule`; `POST leases/post {"through"}`; `POST modify`.
Expected values: see `server/test/fo4-leases.test.ts`.

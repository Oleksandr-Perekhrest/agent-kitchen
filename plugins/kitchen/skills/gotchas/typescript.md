# TypeScript and tooling versions

| Symptom | Cause | Fix |
|---|---|---|
| `TS5011: The common source directory … The 'rootDir' setting must be explicitly set` on build | TypeScript 6 requires an explicit `rootDir` when `outDir` is set | `"rootDir": "src"` in `tsconfig.json` |
| `unmet peer typescript`, ESLint fails after installing the latest TypeScript | `typescript-eslint` 8.x supports `typescript <6.1.0`; latest TypeScript is 7 | `typescript ~6.0` until `typescript-eslint` adds support; check with `npm view typescript-eslint peerDependencies` |

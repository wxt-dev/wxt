# Shadow-root CSS benchmark

Run from the repository root:

```sh
git fetch origin 9dfd2448efc10790a3d66c2023ccd4ca6d595dfb 86c406ac7d94a5b42d83238059c196df227c5968
bun run scripts/benchmarks/issue-1955.ts
bun --bun run --cwd packages/wxt vitest bench src/utils/content-script-ui/__tests__/shadow-root-scope.bench.ts --config vitest.bench.config.ts --run --reporter verbose
```

The fixture is real minified Tailwind v4 CSS from #2005. Larger inputs repeat
that fixture. The table shows median milliseconds per operation from five
batches, on Windows with Bun 1.4.5 and an AMD Ryzen 5 3600.

| Input bytes | Current split | #2005 | #2446 | AST static runtime | AST dynamic |
| ----------: | ------------: | ----: | ----: | -----------------: | ----------: |
|      16,828 |         0.118 | 0.209 | 0.125 |              0.116 |       2.560 |
|      67,312 |         0.305 | 0.429 | 0.413 |              0.328 |       6.717 |
|     269,248 |         1.201 | 1.689 | 1.621 |              1.346 |      28.840 |

| Input bytes | AST build transform | AST parsing alone |
| ----------: | ------------------: | ----------------: |
|      16,828 |               3.007 |             0.887 |
|      67,312 |               6.794 |             2.556 |
|     269,248 |              27.900 |             9.799 |

| Input bytes | Current output bytes | #2005 output bytes | #2446 / AST output bytes |
| ----------: | -------------------: | -----------------: | -----------------------: |
|      16,828 |               16,828 |             19,388 |                   19,228 |
|      67,312 |               67,312 |             77,552 |                   76,912 |
|     269,248 |              269,248 |            310,208 |                  307,648 |

All variants use the current splitter. The original #2005 rename function and #2446
scoping function are loaded from their pinned commits; using the current
splitter isolates their transformation overhead rather than measuring the old
branches' different splitters. #2005 also renames unregistered `--tw-*`
properties; #2446 can modify unrelated text. They are not functionally
equivalent to the AST implementation.

Runtime figures include splitting. The static AST measurement substitutes the
extension ID in CSS transformed during build; it excludes metadata decoding and
DOM work. These microbenchmarks do not include runtime collision checks.
The build figure measures CSS extraction, registration collection and
transformation, not Vite or disk I/O. AST parsing is measured separately;
serialization is combined with the edit pass. Output sizes sum shadow and
document CSS and exclude the build metadata header.

In the separate `createShadowRootUi()` benchmark, median setup was 0.178 ms for
CSS transformed during build and 1.723 ms for runtime CSS. This uses happy-dom and a mocked
fetch, includes context creation but not mounting, and Vitest warned that module
runner getters could affect results. It does not measure full UI setup on either
historical PR. The fixture contains no collision candidates. Memory usage and
end-to-end Vite build duration were not measured.

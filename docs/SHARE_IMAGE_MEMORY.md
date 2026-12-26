# Memory check for public share images

The web service resolves the public card or campaign on every request. It reuses a rendered PNG only for the same layout, active profile, display name and any visible title. A deployment refreshes bundled logos and portraits. Each cache holds at most 12 entries, each up to 1 MiB. Concurrent requests for the same artwork share one render. Failed renders and oversized results do not stay in the cache.

## Local staging evidence

Baseline 3258def. Windows, Node 22.19.0, Next 16.4.6, an isolated local PostgreSQL database with migrations and no business traffic. Production build on loopback. No provider credentials. These are accelerated workload measurements, not a production profile or a prediction of live usage.

| At round 308, MiB | RSS | JS heap used | External | Array buffers |
| --- | ---: | ---: | ---: | ---: |
| Scheduled routes only | 194.51 | 80.49 | 4.07 | 0.41 |
| Scheduled routes and pages | 204.77 | 95.45 | 7.22 | 3.56 |
| Plus repeated insurance previews | 421.16 | 93.34 | 26.19 | 2.92 |
| Same mix after PNG reuse | 229.82 | 96.45 | 25.64 | 4.84 |

Array buffers are included in external memory. In a separate control with Next's incremental cache disabled and collection forced at checkpoints, the original workload still reached 402.53 MiB RSS at round 308. Repeated rendering left a large resident footprint even after collection. These observations isolate a render workload, without identifying a particular native allocator or proving an unbounded JS leak. The changed service reached 226.06 MiB at round 1,232. A second run finished at 223.04 MiB at round 616. Valid cards and campaign PNGs compared byte for byte with baseline. A missing person still returned 404 and no-store.

## Reproduce in disposable staging

1. Run npm ci, migrate an empty local database, and run npm run build. Start a fresh next start process on 127.0.0.1 for each comparison. Use fresh synthetic worker secrets and no production environment or external integrations.
2. Sample process.memoryUsage() in the server process through a local Node preload using IPC. Warm /api/health and each worker endpoint once. Never expose diagnostics in a route.
3. In each round POST concurrently to the local /api/cron/search-console, /api/cron/meetings and /api/cron/seo endpoints using the fixture secrets. Check successful responses. Keep queues empty. Do not use the scheduled trigger script, which targets public hosts.
4. For mixed traffic rotate /, /company, /automation, /pricing, /websites, /engineering, /industries/hvac, /work, /seo, /free-review and /packages with a unique source query. In the preview arm also request /solutions/commercial-insurance/share-image on rounds 1, 11, 21 and so on. Consume all bodies.
5. Sample at rounds 100, 200, 308, 400 and 600. Leave normal garbage collection enabled until the final sample. Compare stable ranges across fresh processes. Recheck campaign and card response hashes, headers and missing-profile behavior.

For live follow-up, compare existing hosting memory and request counts over a similar uptime window. Do not infer the live cause solely from successful scheduled runs. No production profiling, service sizing or worker schedule changes are required.

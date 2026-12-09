// Tests run in Node, where Cloudflare's `cloudflare:workers` module doesn't exist: no startup settings, so the
// Worker's startup warm-up does nothing and each test builds what it needs.
export const env = {};

/** The base class of a service binding's entrypoint (the real one sets `env` and `ctx` the same way). */
export class WorkerEntrypoint<E = unknown> {
  constructor(
    protected ctx: unknown,
    protected env: E
  ) {}
}

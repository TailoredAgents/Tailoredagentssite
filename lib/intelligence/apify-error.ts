/** Only a rejected creation request proves no run was created. A failed read
 * cannot clear a previous reservation, even when the same HTTP code is seen. */
export class ApifyError extends Error {
  readonly code: "apify_allowance" | "apify_forbidden" | "apify_rate_limit" | "apify_rejected" | "apify_uncertain";
  readonly definitive: boolean;

  constructor(readonly status: number | null) {
    const code = status === 402 ? "apify_allowance"
      : status === 401 || status === 403 ? "apify_forbidden"
      : status === 429 ? "apify_rate_limit"
      : status === 400 || status === 404 ? "apify_rejected"
      : "apify_uncertain";
    // Never carry response bodies, URLs, tokens or upstream exception messages into receipts.
    super(code);
    this.name = "ApifyError";
    this.code = code;
    this.definitive = code !== "apify_uncertain";
  }
}

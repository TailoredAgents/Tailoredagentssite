// Only controlled error labels enter the database or logs. Never copy a provider
// body, post, model output, URL, token or exception message into diagnostics.
export class ReviewFailure extends Error {
  constructor(
    readonly code: 'review_incomplete' | 'review_output_invalid' | 'review_http' | 'review_timeout' | 'review_transport',
    readonly costMicros: number | null = null,
  ) {
    super(code);
  }
}
export function reviewTransport(error: unknown) {
  if (error instanceof ReviewFailure) return error;
  if (error instanceof Error && error.name === 'TimeoutError') return new ReviewFailure('review_timeout');
  if (error instanceof Error && error.message === 'provider_unavailable') return new ReviewFailure('review_http');
  return new ReviewFailure('review_transport');
}

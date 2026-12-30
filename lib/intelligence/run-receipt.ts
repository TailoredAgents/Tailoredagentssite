type Run = {
  status: string;
  receipt: string | null;
  provider: string | null;
  error: string | null;
  cost: number | null;
  held: number;
  adjustment?: number;
  conservative?: boolean;
};

// Historic absences and definitive POST rejections settled locally. Neither
// has a provider run price, even when the ledger records zero.
export function runReceipt(run: Run) {
  const absent = run.error === 'collection_start_not_created' || run.receipt === 'absent_in_history';
  const http = /^http_(\d{3})$/.exec(run.receipt ?? '')?.[1];
  const rejected = http && run.status === 'failed' && run.cost === 0 && !run.provider;
  const start = absent ? 'No start found in checked history'
    : rejected ? 'Start rejected (HTTP ' + http + ')'
    : run.status === 'unknown' ? 'Unconfirmed start' + (http ? ' (HTTP ' + http + ')' : '')
    : run.receipt?.replaceAll('_',' ') || (run.status === 'starting' ? 'Starting' : 'Historical attempt');
  const amount = run.cost === null ? '$' + run.held.toFixed(4) + ' pending reservation'
    : run.adjustment ? '$' + run.cost.toFixed(4) + ' including $' + run.adjustment.toFixed(4) + ' adjustment'
    : run.conservative ? '$' + run.cost.toFixed(4) + ' higher confirmed amount · provider figures differ'
    : '$' + run.cost.toFixed(4) + (run.provider && !absent ? ' provider-reported cost' : ' recorded cost');
  return {start, amount};
}

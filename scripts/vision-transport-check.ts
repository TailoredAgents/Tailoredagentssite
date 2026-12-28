import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { checkVision } from '../lib/assistant/openclaw/vision-check';

async function main() {
  const fixture = JSON.parse(readFileSync(0, 'utf8'));
  const target = { ...fixture, host: '127.0.0.1' };
  await assert.rejects(checkVision({ ...target, token: 'wrong' }));
  const result = await checkVision(target);
  assert.equal(result.gateway, 'verified');
  assert.equal(result.specialist, 'verified');
  console.log('TA controller verified the private Gateway conversation and specialist over TLS.');
}
main().catch(() => {
  console.error('TA private transport check failed');
  process.exitCode = 1;
});

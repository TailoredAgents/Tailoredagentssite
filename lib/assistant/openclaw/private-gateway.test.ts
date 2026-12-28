import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Principal } from '../oauth';
import { gatewayFor, configuredGateway } from './private-gateway';
vi.mock('server-only', () => ({}));

const binding = createHash('sha256')
  .update(JSON.stringify(['tenant-1', 'user-1']))
  .digest('hex');
const packed = Buffer.from(
  JSON.stringify({ binding, token: 'c'.repeat(64), cert: '-----BEGIN CERTIFICATE-----fictional' }),
).toString('base64');
const employee = (workspace = 'tenant-1', user = 'user-1') =>
  ({ context: { user: { id: user }, workspace: { id: workspace } } }) as Principal;
describe('Private Gateway selection', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('matches an immutable workspace and employee pair only', () => {
    vi.stubEnv('VISION_EMPLOYEE_GATEWAY', 'ta-vision-private-one:' + packed);
    expect(gatewayFor(employee())).toMatchObject({ host: 'ta-vision-private-one', binding, port: 10000 });
    expect(gatewayFor(employee('tenant-1', 'user-2'))).toBeUndefined();
    expect(gatewayFor(employee('tenant-2', 'user-1'))).toBeUndefined();
  });
  it('leaves ordinary accounts on their own runtime when no Gateway is installed', () => {
    vi.stubEnv('VISION_EMPLOYEE_GATEWAY', '');
    expect(gatewayFor(employee())).toBeUndefined();
  });
  it('rejects arbitrary destinations and broken bindings', () => {
    for (const value of [
      'example.com:' + packed,
      'ta-vision-local:invalid',
      'ta-vision-other:123:' + packed,
    ]) {
      vi.stubEnv('VISION_EMPLOYEE_GATEWAY', value);
      expect(configuredGateway).toThrow('unavailable');
    }
  });
});

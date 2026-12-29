import {describe,expect,it} from 'vitest';
import {eventAge,linkedInActivity,linkedInUrl} from './sales';

describe('Social salesperson handoff',()=>{
  it('matches shared links and canonical LinkedIn activity links without following redirects',()=>{
    const id='7400123456789012345';
    expect(linkedInActivity('https://linkedin.com/posts/test_ops-systems-activity-'+id+'-ABcd?utm_source=test#comments')).toBe(id);
    expect(linkedInActivity(linkedInUrl(id))).toBe(id);
  });
  it.each([
    'https://www.linkedin.com.evil.test/feed/update/urn:li:activity:12345678',
    'https://x@linkedin.com/feed/update/urn:li:activity:12345678',
    'http://linkedin.com/posts/test-activity-12345678',
    'https://www.linkedin.com/in/person','https://www.linkedin.com/company/12345678',
    'https://www.linkedin.com/posts/foo?activity=12345678','invalid',
  ])('refuses unsupported identities %s',link=>expect(linkedInActivity(link)).toBeNull());
  it('shows the selected event age and never reports unverified times as new',()=>{
    const asOf='2026-01-02T12:00:00Z';
    expect(eventAge('2026-01-02T11:56:03Z',asOf)).toBe('3 min old');
    expect(eventAge('2026-01-01T12:00:00Z',asOf)).toBe('1 d old');
    for(const when of [null,'2026-01-02T12:01:00Z','bad date'])expect(eventAge(when,asOf)).toBe('Age unverified');
  });
});

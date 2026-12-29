import {it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {explainAlert} from './health';
const now=Date.parse('2026-11-30T17:00:00Z');
const settings={enabled:true,alerts_enabled:true,minimum_score:65};
const opportunity={id:'test',source_id:'group',qualification_status:'completed',qualification:{category:'ai_automation',title:'Busy office',assessment:{postPurpose:'owner_need',sourceCommentId:null}},score:70,status:'new',created_at:new Date(now-1000),event_at:new Date(now-1000),draft:'Which tasks take the most time?',post_url:'https://www.facebook.com/groups/123/posts/456/',alert_status:null};
const gate={block:null,today:0,budget:null,enabledSources:['group'],baseUrl:'https://www.tailoredagents.com'};
it('never calls an eligible unsent alert delivered',()=>{
 expect(explainAlert(opportunity,gate,settings,now)).toContain('not yet sent');
 expect(explainAlert({...opportunity,alert_status:'unknown'},gate,settings,now)).toContain('no automatic resend');
});
it('explains the age, threshold, group and review restrictions separately',()=>{
 expect(explainAlert({...opportunity,event_at:new Date(now-86400000)},gate,settings,now)).toContain('without a late alert');
 expect(explainAlert({...opportunity,score:64},gate,settings,now)).toContain('65 priority');
 expect(explainAlert(opportunity,{...gate,enabledSources:[]},settings,now)).toContain('group is paused');
 expect(explainAlert({...opportunity,qualification_status:'pending'},gate,settings,now)).toBe('Waiting for AI review');
 expect(explainAlert({...opportunity,status:'contacted'},gate,settings,now)).toContain('Already handled');
});
it('distinguishes blocked configuration, daily count and allowance',()=>{
 expect(explainAlert(opportunity,{...gate,block:'Twilio sending is not ready'},settings,now)).toBe('Twilio sending is not ready');
 expect(explainAlert(opportunity,{...gate,today:5},settings,now)).toContain('Five-alert daily limit');
 expect(explainAlert(opportunity,{...gate,budget:'Daily allowance is committed'},settings,now)).toBe('Daily allowance is committed');
});

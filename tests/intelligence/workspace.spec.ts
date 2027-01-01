import {cohort} from '../../lib/intelligence/cohort';
import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import pg from 'pg';
import {syntheticPool} from './research-fixture';
import {randomUUID} from 'node:crypto';
const pool=new pg.Pool({connectionString:'postgresql://ta_test@127.0.0.1:55473/ta_reporting_browser_test',max:1}),ws='00000000-0000-4000-8000-000000000001';
test.afterAll(async()=>pool.end());
test('group setup, review, mobile layout and explicit prospect creation',async({page},info)=>{
 await page.route(/^https?:\/\//,route=>new URL(route.request().url()).origin==='http://127.0.0.1:3170'?route.continue():route.abort());
 await pool.query('TRUNCATE intelligence_opportunities,intelligence_sources,intelligence_settings CASCADE');
 await page.goto('/sign-in');await page.getByLabel('Team email').fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/dashboard$/,{timeout:30000});
 await page.goto('/dashboard/intelligence');
 await expect(page.getByRole('heading',{name:'Social Opportunities',exact:true})).toBeVisible();
 await expect(page).toHaveTitle(/Social Opportunities/);
 await expect(page.locator('#dashboard-navigation a[href="/dashboard/intelligence"]')).toHaveText('Social Opportunities');
 await page.keyboard.press('Control+k');
 const search=page.getByRole('searchbox',{name:'Search dashboard pages'});
 const result=page.getByRole('navigation',{name:'Matching dashboard pages'}).getByRole('link',{name:/Social Opportunities/});
 for(const query of ['lead intelligence','opportunity scraper','social opportunities']){
   await search.fill(query);
   await expect(result).toHaveAttribute('href','/dashboard/intelligence');
 }
 await result.click();
 await expect(page.getByRole('heading',{name:'Add your first public group when you’re ready'})).toBeVisible();await page.getByRole('button',{name:'Manage groups',exact:true}).click();await page.getByLabel('Group name',{exact:true}).fill('Synthetic business group');await page.getByLabel('Public group URL').fill('https://www.facebook.com/groups/12345/');await page.getByRole('button',{name:'Add group',exact:true}).click();await expect(page.getByText('Synthetic business group',{exact:true})).toBeVisible();
 await expect(page.getByText('No active approval',{exact:true})).toBeVisible();
 await page.getByText('Replace watchlist from core research',{exact:true}).click();
 const core={pass:68,tier:'A · Core',expected:1,groups:[{rank:1,key:'G0001',url:'https://www.facebook.com/groups/12345/',
   name:'Synthetic business group',cases:2,weeks:2,visibility:'public',enabled:false,rules:'Education only'}]};
 await page.getByLabel('Core research file').setInputFiles({name:'core.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(core))});
 await expect(page.getByText(/Keep 1 · Add or restore 0 · Archive 0/)).toBeVisible();
 await page.getByLabel(/I reviewed the replacement/).check();
 await page.getByRole('button',{name:'Apply paused core list'}).click();
 await expect(page.getByText('#1 · Synthetic business group',{exact:true})).toBeVisible();
 await page.getByText('Replace watchlist from core research',{exact:true}).click();
 await page.getByText('Review permission and scheduling',{exact:true}).click();
 await expect(page.getByLabel(/I authorize paid collection/)).not.toBeChecked();
 const door=process.env.LEAD_INTELLIGENCE_PROVIDER==='thedoor';
 const scope=page.getByLabel(door?/I verified current public access.*TheDoor commercially/:/I verified this group is public.*Posts-only approval is insufficient/);
 await expect(scope).not.toBeChecked();
 await expect(scope).toHaveAttribute('value',door?'thedoor_public_posts_with_metadata':'posts_and_permitted_comments');
 await page.getByRole('button',{name:'Settings & activity',exact:true}).click();await expect(page.getByLabel('Collect and qualify posts automatically')).not.toBeChecked();await expect(page.getByLabel('Monthly allowance ($)')).toHaveValue('50');await expect(page.getByLabel(/Use adaptive scheduling/)).toBeChecked();await page.getByLabel(/Use adaptive scheduling/).uncheck();await page.getByLabel('Collect every').selectOption('30');await page.getByRole('button',{name:'Save settings',exact:true}).click();await expect(page.getByRole('status').first()).toHaveText('Saved.');
 await page.reload();await page.getByRole('button',{name:'Settings & activity',exact:true}).click();await expect(page.getByLabel('Collect every')).toHaveValue('30');
 const bot=page.getByRole('region',{name:'Grok Bot connection'});
 await expect(bot.getByText('Disconnected',{exact:true})).toBeVisible();
 await expect(bot.getByLabel('Routine bearer key')).toHaveAttribute('type','password');
 await bot.getByLabel('Routine webhook URL').fill('https://api2.cursor.sh/automations/webhook/12345678-abcd-5000-8000-123456789abc');
 await bot.getByLabel('Routine bearer key').fill('Authorization: Bearer synthetic-only-key');
 await bot.getByRole('button',{name:'Save connection'}).click();
 await expect(bot.getByText('Saved · live delivery off')).toBeVisible();
 await expect(bot.getByRole('button',{name:'Send fictional test'})).toBeDisabled();
 await expect(bot.getByRole('button',{name:'Enable live Grok delivery'})).toHaveCount(0);
 await expect(bot).not.toContainText('synthetic-only-key');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await bot.screenshot({path:test.info().outputPath('grok-'+info.project.name+'.png')});
 page.once('dialog',dialog=>dialog.accept());
 await bot.getByRole('button',{name:'Disconnect Grok Bot'}).click();
 await expect(bot.getByText('Disconnected',{exact:true})).toBeVisible();
 const src=(await pool.query('SELECT id FROM intelligence_sources WHERE workspace_id=$1',[ws])).rows[0].id,id=randomUUID();
 await pool.query(`INSERT INTO intelligence_opportunities(id,workspace_id,source_id,source_key,post_url,original_text,author_name,qualification_status,qualification,score,draft) VALUES($1,$2,$3,'synthetic','https://www.facebook.com/groups/12345/posts/777/','How do you handle billing at your business?','Synthetic topic starter','completed',$4::jsonb,92,'What system receives your invoices today?')`,[id,ws,src,JSON.stringify({title:'Invoice automation for a busy operations team',score:92,category:'ai_automation',reason:'A business owner explicitly asks for help removing repetitive invoice entry.',evidence:'Our team retypes invoices every morning.',budget:'Unknown',suggestedComment:'What system receives your invoices today?',uncertainties:['Software and document volume are not confirmed.'],assessment:{signal:'operational_pain',solutionFit:92,buyingIntent:10,confidence:'high',problem:'Staff retype invoices every morning.',possibleHelp:'Document extraction with human review may reduce repeated entry.',discoveryQuestion:'Which system receives the invoices?',postPurpose:'owner_need',sourceCommentId:'885'}})]);
 const commentUrl='https://www.facebook.com/groups/12345/posts/777/?comment_id=885';
 await pool.query(`UPDATE intelligence_opportunities SET posted_at=now()-interval '22 hours',time_verified=true,
   event_at=now()-interval '3 minutes',event_discovered_at=now()-interval '1 minute',reviewed_at=now(),comments=$2::jsonb
   WHERE id=$1`,[id,JSON.stringify([{id:'885',url:commentUrl,author:'Synthetic commenter',text:'Our team retypes invoices every morning. Is there a way to automate this?'}])]);
 await page.getByRole('button',{name:'Performance & health',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Is everything moving?'})).toBeVisible();
 await expect(page.getByText('Server worker switch is off',{exact:true}).first()).toBeVisible();
 await expect(page.getByRole('heading',{name:'Adaptive collection capacity'})).toBeVisible();
 await expect(page.getByText('No approved groups to model',{exact:true})).toBeVisible();
 await expect(page.getByText(door?'1 batch · $0.0545 in maximum holds':'1 batch · $0.083 in maximum holds',{exact:true})).toBeVisible();
 await expect(page.getByText(/54 starts/)).toBeVisible();
 await expect(page.getByText(/Grok is disconnected.*No messages are sent to Grok/)).toBeVisible();
 await expect(page.getByText(/provider may omit replies or skip older posts/i)).toBeVisible();
 await expect(page.getByRole('heading',{name:'Which groups are useful?'})).toBeVisible();
 await page.getByLabel('Show group',{exact:true}).selectOption(src);
 await expect(page.getByRole('heading',{name:'Synthetic business group'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 const healthAxe=await new AxeBuilder({page}).include('.intelligence').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(healthAxe.violations).toEqual([]);
 await page.screenshot({path:test.info().outputPath('intelligence-health-'+info.project.name+'.png'),fullPage:true});
 await page.getByRole('button',{name:'Review AI rejected',exact:true}).click();
 await expect(page.getByLabel('Show',{exact:true})).toHaveValue('irrelevant');
 await pool.query(`UPDATE intelligence_opportunities SET score=78,
   qualification=jsonb_set(qualification,'{assessment,confidence}','"medium"') WHERE id=$1`,[id]);
 await page.goto('/dashboard/intelligence?opportunity='+id);
 await expect(page.getByText('Medium confidence · verify the need manually')).toBeVisible();
 await expect(page.getByRole('button',{name:'Send this draft to Alex’s Grok'})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Invoice automation for a busy operations team'})).toBeVisible();await expect(page.getByRole('region',{name:'Opportunity assessment'})).toContainText('Buying intent');await expect(page.getByRole('region',{name:'Opportunity assessment'})).toContainText('10/100');await expect(page.getByText('Suggestion to verify',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:/Open relevant comment/})).toHaveAttribute('href',commentUrl);
 await expect(page.getByText(/Comment · [34] min old · Discovery/)).toBeVisible();
 await page.getByRole('button',{name:'Acknowledge',exact:true}).click();
 const handoff=page.getByRole('region',{name:'Sales handoff'});
 await expect(handoff.getByText('Acknowledged',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Jump to suggested reply'}).click();
 await expect(page.getByLabel('Suggested comment',{exact:true})).toBeFocused();
 await page.getByLabel('Suggested comment',{exact:true}).fill('Which systems need to exchange these invoices?');await page.getByLabel('Progress',{exact:true}).selectOption('contacted');await page.getByLabel('Team notes').fill('Synthetic test only; no actual outreach.');await page.getByRole('button',{name:'Save review'}).click();await expect(page.getByRole('status').first()).toHaveText('Saved.');
 await expect(handoff.getByText('Contacted',{exact:true})).toBeVisible();
 await handoff.getByRole('button',{name:'Log reply received'}).click();
 await expect(handoff.getByText('Reply received',{exact:true})).toBeVisible();
 await handoff.getByText('Calls and meetings',{exact:true}).click();
 await handoff.getByLabel(/Scheduled call time/).fill('2027-02-17T14:00');
 await handoff.getByRole('button',{name:'Record booked call'}).click();
 await expect(handoff.getByText(/Call booked for/)).toBeVisible();
 await handoff.getByText('Link a matching LinkedIn discussion',{exact:true}).click();
 await handoff.getByLabel('LinkedIn post URL').fill('https://www.linkedin.com/posts/test-activity-23456789-ab/');
 await handoff.getByLabel(/I verified that this is the same conversation/).check();
 await handoff.getByRole('button',{name:'Link thread'}).click();
 await expect(handoff.getByRole('link',{name:/LinkedIn thread/})).toHaveAttribute('href','https://www.linkedin.com/feed/update/urn:li:activity:23456789/');
 await page.screenshot({path:test.info().outputPath('intelligence-'+info.project.name+'.png'),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 const axe=await new AxeBuilder({page}).include('.intelligence').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(axe.violations).toEqual([]);
 await page.getByRole('button',{name:'Create or link prospect',exact:true}).click();await expect(page.getByLabel('Contact name',{exact:true})).toHaveValue('Synthetic commenter');await page.getByRole('button',{name:'Create prospect',exact:true}).click();await expect(page.getByRole('link',{name:'Open connected prospect'})).toBeVisible();expect((await pool.query('SELECT source FROM leads WHERE submission_id=$1',['intelligence:'+id])).rows[0].source).toBe('manual');

 // Exercise the actual admin file control against an existing directory and sales history.
 const preview=syntheticPool();
 await pool.query(`INSERT INTO intelligence_sources(id,workspace_id,url,name,enabled,research_key,research_pass,research_rank)
   SELECT gen_random_uuid(),$1,r.url,r.name,false,r."sourceKey",68,r."rank68"
   FROM jsonb_to_recordset($2) AS r(url text,name text,"sourceKey" text,"rank68" int)`,[ws,JSON.stringify(preview.primary.slice(1))]);
 await pool.query("UPDATE intelligence_sources SET checkpoint_at=now(),approval_ref='fictional',approved_until=now()+interval '1 hour',enabled=true WHERE id=$1",[src]);
 const snapshot=async()=> (await pool.query(`SELECT
   (SELECT jsonb_agg(s ORDER BY s.id) FROM intelligence_sources s) directory,
   (SELECT jsonb_agg(o ORDER BY o.id) FROM intelligence_opportunities o) queue,
   (SELECT jsonb_agg(s) FROM intelligence_settings s) settings,
   (SELECT jsonb_agg(e ORDER BY e.created_at,e.kind) FROM intelligence_sales_events e) sales,
   (SELECT count(*) FROM intelligence_runs) runs,(SELECT count(*) FROM intelligence_spend) spend`)).rows;
 const prior=await snapshot();
 await page.goto('/dashboard/intelligence');
 await page.getByRole('button',{name:'Public groups',exact:true}).click();
 const posts:string[]=[];
 page.on('request',r=>{if(r.method()==='POST' && r.url().includes('/api/intelligence'))posts.push(r.url());});
 await page.getByText('Compare monitoring groups',{exact:true}).click();
 const choose=(value:unknown)=>page.getByLabel('Research preview file').setInputFiles({name:'fictional.preview.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
 await choose(preview);
 const panel=page.getByRole('region',{name:'Cohort comparison'});
 await panel.getByRole('button',{name:'Compare all automated'}).click();
 await expect(panel.getByText(/117 staffed starts/)).toBeVisible();
 await expect(panel.getByText(/SMS being off/)).toBeVisible();
 await expect(panel.getByText(/Modeled daily cost exceeds/)).toBeVisible();
 await expect(panel.getByText(/Exceeds one start per scheduled tick/)).toBeVisible();
 await panel.getByRole('button',{name:'Compare fast groups'}).click();
 await expect(panel.getByText(/largest hold .0.448/)).toBeVisible();
 await panel.getByLabel('Research list').selectOption('Secondary');
 await expect(panel.getByText(/156 matching/)).toBeVisible();
 await expect(panel.getByLabel(/Fictional group 198/)).toBeDisabled();
 await panel.getByLabel('Filter by group, key or tier').fill('G0043');
 await panel.getByLabel(/Fictional group 43/).check();
 await expect(panel.getByText(/7 selected across both/)).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await choose({...preview,enabled:true});
 await expect(page.getByText(/Check the disabled preview/)).toBeVisible();
 await expect(panel).toHaveCount(0);
 expect(posts).toEqual([]);
 expect(await snapshot()).toEqual(prior);
 // A pre-fix comment review may have a high score and a stored suggestion.
 await pool.query("INSERT INTO intelligence_seen_comments(opportunity_id,comment_id,contact_declined) VALUES($1,'885',true)",[id]);
 await page.goto('/dashboard/intelligence?opportunity='+id);
 await expect(page.getByRole('alert').filter({hasText:'Do not contact'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Copy comment'})).toHaveCount(0);
 await expect(page.getByLabel('Suggested comment',{exact:true})).toHaveCount(0);
 // A settled six-start history can offer a bounded follow-up without live keys.
 await pool.query("UPDATE intelligence_settings SET enabled=false,alerts_enabled=false,adaptive=true");
 await pool.query("UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL");
 await pool.query(`UPDATE intelligence_sources SET enabled=true,tier='fast',approval_ref='fictional',
   approved_until=now()+interval '1 hour' WHERE research_rank IN (1,2) AND archived_at IS NULL`);
 await pool.query(`WITH ledger AS (
   INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros,actual_micros)
   SELECT gen_random_uuid(),$1,current_date,'collection',8000,8000 FROM generate_series(1,6) RETURNING id
 ), scans AS (
   INSERT INTO intelligence_runs(id,workspace_id,spend_id,source_snapshot,status)
   SELECT gen_random_uuid(),$1,id,'[]','completed' FROM ledger RETURNING id
 ) INSERT INTO intelligence_run_sources(run_id,source_id,since_at)
   SELECT id,$2,now() FROM scans`,[ws,src]);
 await page.reload();
 await page.getByRole('button',{name:'Settings & activity',exact:true}).click();
 if(door){
   // The legacy pilot and observation controls are specific to Memo23.
   await expect(page.getByRole('button',{name:'Start the paid two-group test'})).toHaveCount(0);
   await page.getByRole('button',{name:'Public groups',exact:true}).click();
   await expect(page.getByText('Other provider · approval needed',{exact:true})).toHaveCount(2);
   await expect(page.getByText(/TheDoor · Public posts only/)).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   return;
 }
 const pair=page.getByRole('heading',{name:'Test two groups together'}).locator('..');
 await expect(pair.getByRole('listitem')).toHaveCount(2);
 await expect(pair.getByRole('button',{name:'Start the paid two-group test'})).toBeEnabled();
 await expect(pair.getByRole('checkbox').first()).not.toBeChecked();
 await expect(pair.getByRole('checkbox').last()).not.toBeChecked();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

 // Mirror the stopped pair at nine starts. The server has no live credentials.
 await pool.query(`UPDATE intelligence_settings SET batch_started_at=now()-interval '40 minutes',
   batch_until=now()-interval '10 minutes',batch_sources=ARRAY(SELECT id FROM intelligence_sources WHERE enabled ORDER BY id LIMIT 2),
   provider_block='pilot_review'`);
 await pool.query("UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL,research_key=NULL");
 for(const [key,rank,name,slug] of cohort) await pool.query(
   'UPDATE intelligence_sources SET research_key=$1,name=$2,url=$3 WHERE research_rank=$4',
   [key,name,'https://www.facebook.com/groups/'+slug+'/',rank]);
 await pool.query(`WITH ledger AS (
   INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros,actual_micros)
   SELECT gen_random_uuid(),$1,current_date,'collection',8000,8000 FROM generate_series(1,3) RETURNING id
 ), scans AS (
   INSERT INTO intelligence_runs(id,workspace_id,spend_id,source_snapshot,status)
   SELECT gen_random_uuid(),$1,id,'[]','completed' FROM ledger RETURNING id
 ) INSERT INTO intelligence_run_sources(run_id,source_id,since_at)
   SELECT id,$2,now() FROM scans`,[ws,src]);
 await page.reload();
 await page.getByRole('button',{name:'Settings & activity',exact:true}).click();
 const six=page.getByRole('heading',{name:'Review the six-group trial'}).locator('..');
 await expect(six.getByRole('group')).toHaveCount(6);
 await expect(six.getByRole('spinbutton')).toHaveValue('75');
 await expect(six.getByRole('button',{name:'Start the paid six-group trial'})).toBeEnabled();
 await expect(six.locator('input:checked')).toHaveCount(0);
 const priorCohort=await snapshot();
 await six.getByRole('button',{name:'Start the paid six-group trial'}).click();
 expect(await snapshot()).toEqual(priorCohort);
 expect(posts).toEqual([]);
 for(const [i,[key]] of cohort.entries()){
   await six.getByLabel('Permission reference for '+key).fill('Fictional approval');
   if(key==='E0002'||key==='G0127'){
     await six.getByLabel('Public control post ID for '+key).fill(String(77001+i));
     await six.getByLabel('Publication minute for '+key).fill('2026-12-30T12:00');
   }
 }
 await six.getByLabel('Prior receipts and approval reference').fill('Fictional prior receipts');
 for(const box of await six.getByRole('checkbox').all())await box.press('Space');
 const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/api/intelligence'));
 await six.getByRole('button',{name:'Start the paid six-group trial'}).click();
 const rejected=await response;
 expect(rejected.status()).toBe(409);
 const submitted=rejected.request().postDataJSON();
 expect(submitted.operation).toBe('startCohort');
 expect(submitted.groups).toHaveLength(6);
 expect(submitted.minimumScore).toBe(75);
 expect(submitted.independent).toBe(true);
 expect(submitted.reviewTestId).toBeUndefined();
 expect(await snapshot()).toEqual(priorCohort);
 // The local worker is disabled. A future check outside this fixture's
 // permission must not be advertised, even while its approval is current.
 await pool.query("UPDATE intelligence_settings SET adaptive=true WHERE workspace_id=$1",[ws]);
 await pool.query(`UPDATE intelligence_sources SET enabled=true,approval_ref='fictional',approved_until=now()+interval '5 minutes',
   next_due_at=now()+interval '25 minutes' WHERE id=$1`,[src]);
 await page.reload();
 await page.getByRole('button',{name:'Performance & health',exact:true}).click();
 await expect(page.getByText('Approval expires before the next check',{exact:false})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

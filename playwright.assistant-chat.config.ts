import {permit} from './tests/assistant/meeting-fixture';
import {defineConfig} from '@playwright/test';
import {resolve} from 'node:path';
import assistant from './playwright.assistant.config';
const server=assistant.webServer as Exclude<typeof assistant.webServer,unknown[]|undefined>;
export default defineConfig({...assistant,testMatch:['native-chat.spec.ts','team-handoffs.spec.ts','workspace.spec.ts','meeting-agent.spec.ts'],webServer:{...server,env:{...server.env,
 DASHBOARD_ALLOWED_EMAILS:[server.env?.DASHBOARD_ALLOWED_EMAILS,'sender@example.test','receiver@example.test','peer@example.test'].join(','),
 ASSISTANT_HANDOFFS_ENABLED:'true',
 TA_AGENT_ANALYSIS_ENABLED:process.env.TA_AGENT_ANALYSIS_BROWSER==='true'?'true':'false',
 TA_AGENT_MEETING_ENABLED:'true',TA_AGENT_MEETINGS:JSON.stringify([permit('preview-owner')]),
 OPENAI_API_KEY:'synthetic-browser-fixture-only',ASSISTANT_CHAT_ENABLED:'true',ASSISTANT_BROWSER_TEST:'true',ASSISTANT_BACKGROUND_ENABLED:'true',
 NODE_OPTIONS:`--require="${resolve('tests/assistant/chat-provider-fixture.cjs').replaceAll('\\','/')}"`,
}}});

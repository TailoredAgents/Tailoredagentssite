import {defineConfig} from '@playwright/test';
import base from './playwright.design.config';
const inherited=base.webServer as {env:Record<string,string>;command:string;url:string};
export default defineConfig({...base,testDir:'./tests/intelligence',timeout:90000,use:{...base.use,actionTimeout:15000},webServer:{...inherited,command:'npm exec next dev -- --webpack --hostname 127.0.0.1 --port 3170',timeout:180000,env:{...inherited.env,DATABASE_URL:'postgresql://ta_test@127.0.0.1:55473/ta_reporting_browser_test',LEAD_INTELLIGENCE_ENABLED:'false',APIFY_API_TOKEN:'',OPENAI_API_KEY:'',META_LEADS_ENABLED:'false',LEAD_INTRO_SMS_ENABLED:'false'}}});

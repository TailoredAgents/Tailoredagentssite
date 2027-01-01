import { defineConfig } from "@playwright/test";
import base from "./playwright.design.config";
const server = base.webServer as {env:Record<string,string>;command:string;url:string};
export default defineConfig({...base,testDir:"./tests/outreach",webServer:{
  ...server,
  command:process.env.OUTREACH_TEST_VISION==="true"?"npm exec next dev -- --webpack --hostname 127.0.0.1 --port 3170":server.command,
  env:{...server.env,DATABASE_URL:"postgresql://ta_test@127.0.0.1:55473/ta_reporting_browser_test"}
}});

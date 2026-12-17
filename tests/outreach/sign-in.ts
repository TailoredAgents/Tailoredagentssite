import {expect, type Page} from "@playwright/test";

// Use the same login endpoint as the UI without opening an unrelated dashboard or Inbox.
export async function signInForOutreach(page:Page, fixture:"Voice"|"Inbox"|"Sms"|"Reporting"){
  const port={Voice:3160,Inbox:3130,Sms:3140,Reporting:3170}[fixture];
  const origin="http://127.0.0.1:"+port;
  const login=await page.request.post(origin+"/api/dashboard/sign-in",{
    headers:{origin}, data:{email:"owner@example.test",password:fixture+"-test-password-2026"},timeout:90000,
  });
  expect(login.ok()).toBeTruthy();
}

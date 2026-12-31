export async function runScheduledWorkers(env, { fetcher = fetch, now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)), log = console.log, error = log } = {}) {
  const deadline = now() + 210_000;
  async function lane(name, endpoint, secret, path, timeout) {
    if (!endpoint || !secret || secret.length < 32) throw new Error(`${name}: configure its URL and private secret.`);
    const url = new URL(endpoint);
    if (url.origin !== "https://www.tailoredagents.com" || url.pathname !== path || url.search || url.hash || url.username || url.password)
      throw new Error(`${name}: must call https://www.tailoredagents.com directly with the exact worker path.`);
    let failed = false;
    let receipt, firstBatch;
    while (now() <= deadline - timeout) {
      const response = await fetcher(url, { method: "POST", redirect: "manual", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(Math.min(timeout, deadline-now())) });
      if (response.status >= 300 && response.status < 400) throw new Error(`${name}: hosting redirects are refused. Review the primary domain.`);
      if (!response.ok) throw new Error(`${name}: HTTP ${response.status}; review worker status.`);
      const result = await response.json();
      if (result.ok !== true) throw new Error(`${name}: invalid worker response.`);
      log(`${name}: ${result.checked ?? 0} checked; ${result.failed ?? 0} need review.`);
      failed ||= Boolean(result.failed);
      if (result.assistant) {
        log(`Assistant: ${result.assistant.checked ?? 0} checked; ${result.assistant.failed ?? 0} need review.`);
        failed ||= Boolean(result.assistant.failed);
      }
      for (const [key, title] of [["voice", "Voicemail retention"], ["callRecordings", "Call recordings"], ["speech", "Outreach speech"], ["coaching", "Private coaching"], ["metaLeads", "Meta leads"], ["metaConversions", "Meta conversions"], ["introductions", "Lead introductions"], ["intelligence", "Lead Intelligence"]]) {
        if (result[key]?.checked || result[key]?.failed) log(`${title}: ${result[key].checked ?? 0} checked; ${result[key].failed ?? 0} need review.`);
      }
      if (name==="Reporting") {
        receipt ??= result.intelligence?.receipt;
        firstBatch ??= result.intelligence?.firstBatch;
        if (firstBatch && result.intelligence?.failed) firstBatch = false;
      }
      if (!result.more) break;
      const delay = Number(result.retryAfterMs || 0);
      if (!Number.isFinite(delay) || delay < 0 || delay > 2500) break;
      if (now() + delay + 50 > deadline) break;
      if (delay) await sleep(delay + 50);
    }
    // Reconcile only the acknowledged run. Keep the reporting lane's
    // original deadline. This narrower route does not run the other workers.
    // 29s initial pass + four 18s waits can exceed the normal 100s launch cutoff.
    async function settle(receipt) {
      const receiptTimeout=90_000;
      for (let n=0; n<4 && typeof receipt==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(receipt); n++) {
        if (now()+18000+receiptTimeout>deadline) break;
        await sleep(18000);
        if(now()+receiptTimeout>deadline) break;
        const response=await fetcher(url,{method:"POST",redirect:"manual",headers:{
          Authorization:`Bearer ${secret}`,"x-ta-intelligence-receipt":receipt},signal:AbortSignal.timeout(receiptTimeout)});
        if(!response.ok) throw new Error("Intelligence receipt check failed.");
        const read=await response.json();
        if(!read.ok||!read.intelligence||read.intelligence.failed) throw new Error("Check intelligence receipt.");
        log(`Lead Intelligence receipt: ${read.intelligence.checked} checked.`);
        if(!read.intelligence.receipt) return true;
        if(read.intelligence.receipt!==receipt) return false;
      }
      return !receipt;
    }
    const settled=await settle(receipt);
    // At most one extra serial collection request. Never repeat the general
    // reporting workers or overload the read-only receipt header. The server
    // checks the original run, live permission, slot and budget under lock.
    if (settled && !failed && typeof firstBatch==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(firstBatch)
        && now()+timeout<=deadline) {
      const response=await fetcher(url,{method:"POST",redirect:"manual",headers:{
        Authorization:`Bearer ${secret}`,"x-ta-intelligence-after":firstBatch},signal:AbortSignal.timeout(timeout)});
      if(!response.ok) throw new Error("Additional intelligence pass failed.");
      const read=await response.json();
      if(!read.ok||!read.intelligence||read.intelligence.failed) throw new Error("Check additional intelligence pass.");
      log(`Lead Intelligence additional pass: ${read.intelligence.checked} checked.`);
      await settle(read.intelligence.receipt);
    }
    if (failed) throw new Error(`${name}: some work needs review; see the dashboard.`);
  }
  const tasks = [lane("Reporting", env.SEARCH_CONSOLE_SYNC_URL?.trim(), env.SEARCH_CONSOLE_SYNC_SECRET?.trim(), "/api/cron/search-console", 110_000)];
  // Reuse the existing scheduled job and private worker credential. Meeting
  // payments remain off until an owner sets a database allowance.
  if (env.MEETING_WORKER_ENABLED !== "false") tasks.push(lane("Meetings", "https://www.tailoredagents.com/api/cron/meetings", env.SEARCH_CONSOLE_SYNC_SECRET?.trim(), "/api/cron/meetings", 175_000));
  // Omit only the SEO URL to pause this lane during rollback; reporting continues.
  if (env.SEO_WORKER_URL?.trim()) tasks.push(lane("SEO", env.SEO_WORKER_URL.trim(), env.SEO_WORKER_SECRET?.trim(), "/api/cron/seo", 90_000));
  const results = await Promise.allSettled(tasks);
  for (const result of results) if (result.status === "rejected") error(result.reason instanceof Error ? result.reason.message : "Worker check failed.");
  return results.every(r => r.status === "fulfilled");
}

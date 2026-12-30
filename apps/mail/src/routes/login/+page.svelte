<script lang="ts">
  import { onMount } from 'svelte';
  let mounted = $state(false);
  let until=$state(0);
  let remaining=$state(0);
  onMount(() => {
    mounted = true;
    const timer=setInterval(()=>{remaining=Math.max(0,Math.ceil((until-Date.now())/1000));},1000);
    return ()=>clearInterval(timer);
  });
  import { page } from '$app/state';
  import { safeNextPath } from '$lib/next-url';
  import { goto } from '$app/navigation';
  let email=$state(''); let password=$state(''); let busy=$state(false); let error=$state('');
  async function submit(event: SubmitEvent) {
    event.preventDefault(); if(busy)return; remaining=0;until=0;busy=true; error='';
    const next=safeNextPath(page.url.searchParams.get('next'));
    try {
      const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
      const body=await response.json(); if(!response.ok){
        const seconds=Number(response.headers.get('Retry-After'));
        if(response.status===429&&Number.isInteger(seconds)&&seconds>0&&seconds<=900){
          remaining=seconds;until=Date.now()+seconds*1000;
        }
        error=body.error;return;
      }
      await goto(body.user.must_change_password ? '/account/setup'+(next?'?next='+encodeURIComponent(next):'') : next??'/inbox',{invalidateAll:true});
    } catch {error='Could not connect. Please try again.';} finally {busy=false;}
  }
</script>
<svelte:head><title>Sign in · Tailored Agents Mail</title></svelte:head>
<main class="ta-welcome"><section class="ta-auth-card">
  <div class="ta-wordmark"><span>TA</span> TAILORED AGENTS</div>
  <p class="ta-eyebrow">A LITTLE MORE FOCUS.</p><h1>Your day starts here.</h1>
  <p>Sign in to your private team inbox.</p>
  <form onsubmit={submit}>
    <label>Email address<input type="email" autocomplete="username" placeholder="you@tailoredagents.com" bind:value={email} required /></label>
    <label>Password<input type="password" autocomplete="current-password" bind:value={password} required maxlength="128" /></label>
    {#if error}<p role="alert" class="ta-error">{error}</p>{/if}
    {#if remaining}<p>Try again in {Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')} or after the owner unlocks your account. Network limits still apply.</p>
    {:else if until}<p>You can try again now.</p>{/if}
    <button class="ta-primary" disabled={!mounted || busy}>{busy?'Signing in…':'Sign in'}</button>
    <p style="font-size:12px">Forgot your password? Ask your team owner to reset it.</p>
  </form>
</section></main>

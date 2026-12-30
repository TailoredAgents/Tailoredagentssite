import { json, type RequestHandler } from '@sveltejs/kit';
import { unlockLogin } from '$lib/server/login-limit';
import { setUserPassword } from '$lib/server/auth';
import { setDashboardAccess } from '$lib/server/dashboard-auth';
export const PATCH: RequestHandler = async ({ params, request, locals, platform }) => {
  if (!locals.user?.is_admin || !platform?.env.DB) return json({ error: 'Owner access required.' }, { status: 403 });
  const db = platform.env.DB;
  const body = await request.json();
  try {
    if (body.unlockWindow !== undefined) {
      if (locals.authMethod!=='session' || !locals.currentSessionId || !params.id || Object.keys(body).length!==1 || !Number.isSafeInteger(body.unlockWindow)) return json({error:'Choose one active account lock.'},{status:400});
      if(!await unlockLogin(db,locals.user.id,locals.currentSessionId,params.id,body.unlockWindow))
        return json({error:'No eligible account lock. Refresh to see the latest status.'},{status:409});
      return json({ok:true});
    }
    if (body.isAdmin !== undefined) throw new Error('This mail service has one owner.');
    if (typeof body.disabled === 'boolean') {
      if (params.id === locals.user.id) throw new Error('You cannot disable your own account.');
      await db.batch([
        db.prepare('UPDATE users SET disabled_at = ? WHERE id = ?').bind(body.disabled ? new Date().toISOString() : null, params.id!),
        db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(params.id!)
      ]);
    } else if (typeof body.dashboardAccess === 'boolean') await setDashboardAccess(db, params.id!, body.dashboardAccess);
    else if (typeof body.password === 'string') await setUserPassword(db, params.id!, body.password);
    else throw new Error('Choose an account action.');
    return json({ ok: true });
  } catch (error) { return json({ error: error instanceof Error ? error.message : 'Could not update account.' }, { status: 400 }); }
};

import type { PageServerLoad } from './$types';
import { activeLoginLocks } from '$lib/server/login-limit';
import { listUsers } from '$lib/server/auth';
import { listAllAddresses } from '$lib/server/domains';
import { listCrmGrants } from '$lib/server/crm-mail-grants';
export const load: PageServerLoad = async ({platform,locals}) => {
  const db=platform!.env.DB;
  const users=await listUsers(db);
  return { users,loginLocks:locals.user?.is_admin?await activeLoginLocks(db,users):{},addresses:await listAllAddresses(db),domains:locals.domains,crmGrants:await listCrmGrants(db) };
};

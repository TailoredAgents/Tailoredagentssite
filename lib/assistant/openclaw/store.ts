import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDatabasePool } from '@/lib/dashboard/db';
import { principal, type Principal } from '../oauth';
import { requireScopes } from '../access';
import { NATIVE_CLIENT } from '../chat-store';

// Phase zero is deliberately unreachable from the chat API. A flag alone
// must never turn this fixture controller into a live route.
export type WorkerIdentity = {
  workerId: string;
  gatewayId: string;
  generation: number;
  configRevision: number;
};
type Instruction = {
  threadId: string;
  requestId: string;
  message: string;
  source: { id: string; revision: number };
  change?: { jobId: string; expectedRevision: number };
};
type Receipt = { jobId: string; revision: number };
export type Attempt = Receipt & {
  attemptId: string;
  sessionKey: string;
  submissionId: string;
  leaseGeneration: number;
};
export type Run = Attempt & { sessionId: string; runId: string };
const unavailable = () => new Error('Isolated assignment unavailable');
const capability = 'fixture.selected_lead';
// Artificial amounts for the loopback test database only. No external model
// credentials, live pricing or production usage tables in this controller.
const fixtureReservation = 5000;
const fixtureLimit = 25000;
const accepting = () =>
  process.env.TA_OPENCLAW_FIXTURE_INTAKE === 'true' &&
  process.env.TA_OPENCLAW_FIXTURE_STOP !== 'true' &&
  process.env.ASSISTANT_CHAT_ENABLED !== 'false';

async function transaction<T>(work: (db: PoolClient) => Promise<T>) {
  if (process.env.NODE_ENV === 'production') throw unavailable();
  const db = await getDatabasePool().connect();
  try {
    await db.query('BEGIN');
    const local = await db.query(`SELECT 1 WHERE current_database()='ta_openclaw_test'
      AND inet_server_addr() IN ('127.0.0.1'::inet,'::1'::inet)`);
    if (!local.rowCount) throw unavailable();
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function authorize(db: PoolClient, grantId: string, workspace: string, user: string) {
  const grant = (
    await db.query(
      `SELECT * FROM assistant_grants
    WHERE id=$1 AND workspace_id=$2 AND user_id=$3 AND client_id=$4 FOR SHARE`,
      [grantId, workspace, user, NATIVE_CLIENT],
    )
  ).rows[0];
  const p = await principal(grant, db);
  requireScopes(p, ['operations:read']);
  if (!p.context.user.email.endsWith('@example.test')) throw unavailable();
  return p;
}

// Thread locking serializes the message sequence, never the model run.
export function submit(p: Principal, input: Instruction): Promise<Receipt> {
  return transaction(async (db) => {
    const { threadId, requestId, message, source, change } = input;
    if (
      !accepting() ||
      !message.trim() ||
      message.length > 8000 ||
      !Number.isSafeInteger(source.revision) ||
      source.revision < 1 ||
      !source.id
    )
      throw unavailable();
    const { workspace, user } = p.context;
    await authorize(db, p.grantId, workspace.id, user.id);
    const binding = (
      await db.query(
        `SELECT id FROM assistant_worker_bindings
      WHERE workspace_id=$1 AND user_id=$2 AND enabled AND $3=ANY(capabilities) FOR SHARE`,
        [workspace.id, user.id, capability],
      )
    ).rows[0];
    if (!binding) throw unavailable();
    const thread = await db.query(
      `INSERT INTO assistant_chat_threads(id,workspace_id,user_id,title,runtime_route)
      VALUES($1,$2,$3,'Fictional assignment','openclaw') ON CONFLICT DO NOTHING RETURNING id`,
      [threadId, workspace.id, user.id],
    );
    if (thread.rowCount)
      await db.query(
        `INSERT INTO assistant_worker_threads(thread_id,binding_id,workspace_id,user_id)
      VALUES($1,$2,$3,$4)`,
        [threadId, binding.id, workspace.id, user.id],
      );
    const sequence = (
      await db.query(
        `SELECT next_sequence FROM assistant_worker_threads
      WHERE thread_id=$1 AND binding_id=$2 FOR UPDATE`,
        [threadId, binding.id],
      )
    ).rows[0];
    if (!sequence) throw unavailable();
    const content = JSON.stringify({ message, source, change });
    const old = (
      await db.query(
        `SELECT m.job_id,m.revision,m.content=$3::jsonb AND j.grant_id=$4 AS same
      FROM assistant_worker_messages m JOIN assistant_worker_jobs j ON j.id=m.job_id
      WHERE m.thread_id=$1 AND m.request_id=$2`,
        [threadId, requestId, content, p.grantId],
      )
    ).rows[0];
    if (old) {
      if (!old.same) throw Error('Conflicting request');
      return { jobId: old.job_id, revision: old.revision };
    }
    const jobId = change?.jobId ?? randomUUID();
    const revision = change ? change.expectedRevision + 1 : 1;
    if (change) {
      // Read-only fixture jobs have no external effects to reconcile.
      const updated = await db.query(
        `UPDATE assistant_worker_jobs SET revision=revision+1,state='queued',lease_until=NULL
        WHERE id=$1 AND thread_id=$2 AND grant_id=$3 AND revision=$4 AND state IN ('queued','running')
        AND deadline>clock_timestamp()`,
        [jobId, threadId, p.grantId, change.expectedRevision],
      );
      if (!updated.rowCount) throw Error('Stale correction');
      await stopChildren(db, jobId);
    } else {
      await db.query(
        `INSERT INTO assistant_worker_jobs(id,thread_id,binding_id,grant_id,capability,deadline,budget_micros)
        VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes',$6)`,
        [jobId, threadId, binding.id, p.grantId, capability, fixtureReservation],
      );
    }
    await db.query(
      `INSERT INTO assistant_worker_messages(thread_id,sequence,request_id,job_id,revision,content)
      VALUES($1,$2,$3,$4,$5,$6)`,
      [threadId, sequence.next_sequence, requestId, jobId, revision, content],
    );
    await db.query('UPDATE assistant_worker_threads SET next_sequence=next_sequence+1 WHERE thread_id=$1', [
      threadId,
    ]);
    return { jobId, revision };
  });
}

async function stopChildren(db: PoolClient, jobId: string) {
  await db.query(
    `UPDATE assistant_worker_children SET stopped_at=now() WHERE stopped_at IS NULL
    AND parent_attempt IN (SELECT id FROM assistant_worker_attempts WHERE job_id=$1)`,
    [jobId],
  );
}

// Never identify a worker from a message or tool argument. The controller
// resolves this identity from its private per-worker connection.
function identity(w: WorkerIdentity) {
  return [w.workerId, w.gatewayId, w.generation, w.configRevision, capability];
}
const matches = `b.worker_id=$1 AND b.gateway_id=$2 AND b.generation=$3 AND b.config_revision=$4
  AND b.enabled AND $5=ANY(b.capabilities) AND j.capability=$5`;

export function claimWork(w: WorkerIdentity): Promise<Attempt | null> {
  return transaction(async (db) => {
    if (!accepting()) return null;
    const job = (
      await db.query(
        `SELECT j.*,b.workspace_id,b.user_id FROM assistant_worker_jobs j
      JOIN assistant_worker_bindings b ON b.id=j.binding_id WHERE ${matches}
      AND (j.state='queued' OR (j.state='running' AND j.lease_until<=clock_timestamp()))
      ORDER BY j.created_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED FOR SHARE OF b`,
        identity(w),
      )
    ).rows[0];
    if (!job) return null;
    // Once admission was attempted we must recover by receipt, never by resending.
    const prior = await db.query(
      `SELECT 1 FROM assistant_worker_attempts
      WHERE job_id=$1 AND revision=$2 AND run_id IS NOT NULL`,
      [job.id, job.revision],
    );
    if (prior.rowCount || job.deadline <= new Date()) {
      await db.query('UPDATE assistant_worker_jobs SET state=$2,lease_until=NULL WHERE id=$1', [
        job.id,
        prior.rowCount ? 'uncertain' : 'stopped',
      ]);
      await stopChildren(db, job.id);
      return null;
    }
    await authorize(db, job.grant_id, job.workspace_id, job.user_id);
    const attemptId = randomUUID(),
      submissionId = randomUUID(),
      sessionKey = 'agent:main:ta-' + attemptId;
    const leaseGeneration = job.lease_generation + 1;
    await db.query(
      `UPDATE assistant_worker_jobs SET state='running',lease_generation=$2,
      lease_until=least(deadline,clock_timestamp()+interval '90 seconds') WHERE id=$1`,
      [job.id, leaseGeneration],
    );
    await db.query(
      `INSERT INTO assistant_worker_attempts(id,job_id,revision,lease_generation,worker_id,gateway_id,
      generation,config_revision,session_key,submission_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        attemptId,
        job.id,
        job.revision,
        leaseGeneration,
        w.workerId,
        w.gatewayId,
        w.generation,
        w.configRevision,
        sessionKey,
        submissionId,
      ],
    );
    return { jobId: job.id, revision: job.revision, leaseGeneration, attemptId, sessionKey, submissionId };
  });
}

async function current(db: PoolClient, w: WorkerIdentity, a: Attempt) {
  if (process.env.TA_OPENCLAW_FIXTURE_STOP === 'true' || process.env.ASSISTANT_CHAT_ENABLED === 'false')
    throw unavailable();
  const row = (
    await db.query(
      `SELECT j.grant_id,j.thread_id,j.budget_micros,b.workspace_id,b.user_id,m.content,a.session_id,a.run_id
    FROM assistant_worker_attempts a JOIN assistant_worker_jobs j ON j.id=a.job_id
    JOIN assistant_worker_bindings b ON b.id=j.binding_id
    JOIN assistant_worker_messages m ON m.job_id=j.id AND m.revision=j.revision
    WHERE ${matches} AND a.id=$6 AND j.id=$7 AND a.revision=j.revision AND j.revision=$8
    AND a.lease_generation=j.lease_generation AND j.lease_generation=$9 AND a.session_key=$10 AND a.submission_id=$11
    AND (a.worker_id,a.gateway_id,a.generation,a.config_revision)=(b.worker_id,b.gateway_id,b.generation,b.config_revision)
    AND j.state='running' AND j.lease_until>clock_timestamp() AND j.deadline>clock_timestamp()
    FOR UPDATE OF j,a FOR SHARE OF b`,
      [...identity(w), a.attemptId, a.jobId, a.revision, a.leaseGeneration, a.sessionKey, a.submissionId],
    )
  ).rows[0];
  if (!row) throw unavailable();
  await authorize(db, row.grant_id, row.workspace_id, row.user_id);
  return row;
}

export function bindRun(w: WorkerIdentity, a: Attempt, sessionId: string): Promise<Run> {
  return transaction(async (db) => {
    const row = await current(db, w, a);
    if (!sessionId || row.session_id || !accepting()) throw unavailable();
    // Serialize competing reservations across every binding in this workspace.
    // A lost receipt consumes its full bound even after lease expiry or revocation.
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'fixture-usage:' + row.workspace_id,
    ]);
    const held = await db.query(
      `SELECT COALESCE(sum(COALESCE(u.settled_micros,u.reserved_micros)),0) AS total
       FROM assistant_worker_usage u JOIN assistant_worker_attempts a ON a.id=u.attempt_id
       JOIN assistant_worker_jobs j ON j.id=a.job_id
       JOIN assistant_worker_bindings b ON b.id=j.binding_id WHERE b.workspace_id=$1`,
      [row.workspace_id],
    );
    if (
      Number(row.budget_micros) !== fixtureReservation ||
      Number(held.rows[0].total) + fixtureReservation > fixtureLimit
    )
      throw Error('Fixture allowance exhausted');
    // The pinned Gateway uses chat.send's idempotency key as the run ID.
    await db.query(
      `UPDATE assistant_worker_attempts SET session_id=$2,run_id=submission_id::text WHERE id=$1`,
      [a.attemptId, sessionId],
    );
    await db.query(
      `INSERT INTO assistant_worker_usage(attempt_id,operation_id,reserved_micros) VALUES($1,$2,$3)`,
      [a.attemptId, a.submissionId, fixtureReservation],
    );
    return { ...a, sessionId, runId: a.submissionId };
  });
}

async function verifyRun(db: PoolClient, w: WorkerIdentity, r: Run) {
  const row = await current(db, w, r);
  if (!r.sessionId || !r.runId || row.session_id !== r.sessionId || row.run_id !== r.runId)
    throw unavailable();
  return row;
}

export function selectedSource(w: WorkerIdentity, r: Run): Promise<Instruction['source']> {
  return transaction(async (db) => (await verifyRun(db, w, r)).content.source);
}

export function complete(w: WorkerIdentity, r: Run, answer: string) {
  return transaction(async (db) => {
    const row = await verifyRun(db, w, r);
    if (!answer.trim()) throw unavailable();
    const done = await db.query(
      `UPDATE assistant_worker_jobs SET state='completed',lease_until=NULL
      WHERE id=$1 AND lease_until>clock_timestamp()`,
      [r.jobId],
    );
    if (!done.rowCount) throw unavailable();
    const event = randomUUID();
    await db.query(
      `INSERT INTO assistant_worker_events(id,job_id,revision,attempt_id,kind,payload)
      VALUES($1,$2,$3,$4,'answer',$5)`,
      [event, r.jobId, r.revision, r.attemptId, { answer }],
    );
    await db.query('INSERT INTO assistant_worker_deliveries(event_id,destination) VALUES($1,$2)', [
      event,
      row.thread_id,
    ]);
    await db.query(
      'UPDATE assistant_worker_usage SET settled_micros=0 WHERE attempt_id=$1 AND settled_micros IS NULL',
      [r.attemptId],
    );
    await stopChildren(db, r.jobId);
  });
}

// A controller-only receipt for a known scripted operation. This is deliberately
// independent of the execution lease and available during emergency shutdown.
export function settleFixtureReceipt(attemptId: string, operationId: string, actual: number) {
  if (!Number.isSafeInteger(actual) || actual < 0) throw unavailable();
  return transaction(async (db) => {
    const reconciled = await db.query(
      `UPDATE assistant_worker_usage SET settled_micros=$3
       WHERE attempt_id=$1 AND operation_id=$2 AND reserved_micros >= $3
         AND (settled_micros IS NULL OR settled_micros=$3)`,
      [attemptId, operationId, actual],
    );
    if (!reconciled.rowCount) throw unavailable();
  });
}

// Employee cancellation requires the original, still-valid TA connection.
export function stopWork(p: Principal, receipt: Receipt) {
  return transaction(async (db) => {
    const { workspace, user } = p.context;
    await authorize(db, p.grantId, workspace.id, user.id);
    const r = await db.query(
      `UPDATE assistant_worker_jobs SET state='stopped',lease_until=NULL
      WHERE id=$1 AND revision=$2 AND grant_id=$3 AND state IN ('queued','running')`,
      [receipt.jobId, receipt.revision, p.grantId],
    );
    if (!r.rowCount) throw unavailable();
    await stopChildren(db, receipt.jobId);
  });
}

// Controller-only emergency brake. Fence the binding even if the employee's
// grant is gone. Preserve all attempts and receipts for reconciliation.
export function disableWorker(w: WorkerIdentity) {
  return transaction(async (db) => {
    const binding = await db.query(
      `UPDATE assistant_worker_bindings SET enabled=false,generation=generation+1
      WHERE worker_id=$1 AND gateway_id=$2 AND generation=$3 AND config_revision=$4 AND enabled RETURNING id`,
      [w.workerId, w.gatewayId, w.generation, w.configRevision],
    );
    if (!binding.rowCount) return 0;
    const jobs = await db.query(
      `UPDATE assistant_worker_jobs SET state='stopped',lease_until=NULL
      WHERE binding_id=$1 AND state IN ('queued','running') RETURNING id`,
      [binding.rows[0].id],
    );
    for (const job of jobs.rows) await stopChildren(db, job.id);
    return jobs.rows.length;
  });
}

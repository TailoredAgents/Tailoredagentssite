import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { saveDraft, draftSnapshot, getDraft } from './mail-store';
import { assertOutboundAttachments, resolveFromAddress } from './outbox';
import { cleanComposedHtml, retainObject } from './content';
import { sha256Hex } from './send-attempts';
import { base64ToBytes, bytesToBase64 } from './attachments';
import type { EmailRow, OutboundAttachmentInput, User } from '$lib/types';

export type DraftContext = {targetId:string; mode:'reply'|'forward'|'forwardAll'; includeAttachments?:boolean};
export type DraftInput = {
	context?: DraftContext; id?: string; fromAddressId?: string; to?: string; cc?: string; bcc?: string;
	subject?: string; text?: string; html?: string; attachments?: OutboundAttachmentInput[];
};
type FileReference = Omit<OutboundAttachmentInput,'content'> & {storageKey:string; size:number};
type DraftContent = {text:string; html:string; context?:DraftContext; files?:FileReference[]; attachments?:OutboundAttachmentInput[]};

export async function readDraftContent(bucket: R2Bucket, key: string): Promise<DraftContent & {attachments:OutboundAttachmentInput[]}> {
	const stored = await bucket.get(key);
	if (!stored) throw new Error('This saved draft is temporarily unavailable. Contact the owner.');
	const body = await stored.json<DraftContent>();
	const attachments = body.files ? await Promise.all(body.files.map(async ({storageKey,size:_size,...file}) => {
		const bytes = await bucket.get(storageKey);
		if (!bytes) throw new Error('A saved draft attachment is unavailable. Contact the owner.');
		return {...file,content:bytesToBase64(new Uint8Array(await bytes.arrayBuffer()))};
	})) : body.attachments ?? [];
	return {...body, attachments};
}

// The review token covers both stores, including legacy drafts without a key.
// Hash attachments individually to avoid serializing another full copy of the message.
export async function reviewedDraft(bucket: R2Bucket, row: EmailRow) {
	const full = row.content_key ? await readDraftContent(bucket, row.content_key) : null;
	const files = [];
	for (const {content, ...metadata} of full?.attachments ?? []) {
		files.push([metadata, await sha256Hex(content)]);
	}
	const revision = await sha256Hex(JSON.stringify([
		'draft-v2', draftSnapshot(row).values, full?.text, full?.html, full?.context, files
	]));
	return {full, revision};
}

export async function storeDraft(
	db: D1Database, bucket: R2Bucket, user: User, input: DraftInput, mode: 'replace' | 'patch' = 'replace'
): Promise<string> {
	const id = input.id ?? crypto.randomUUID();
	if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error('Invalid draft');
	const existing = await getDraft(db, user.id, id);
	let previous: DraftContent | undefined;
	if (existing?.content_key) {
		const object = await bucket.get(existing.content_key);
		if (!object) throw new Error('Saved draft unavailable');
		previous = await object.json<DraftContent>();
	}

	// Merge against exactly the row used for the conditional write, never a second read.
	if (mode === 'patch' && existing) {
		input = {
			...input, fromAddressId: input.fromAddressId ?? existing.address_id ?? undefined,
			to: input.to ?? existing.to_addr, cc: input.cc ?? existing.cc_addr ?? undefined,
			bcc: input.bcc ?? existing.bcc_addr ?? undefined, subject: input.subject ?? existing.subject,
			text: input.text ?? previous?.text ?? existing.body_text ?? '',
			html: input.html ?? previous?.html ?? existing.body_html ?? '',
			context: input.context ?? previous?.context
		};
	}
	if (input.context) {
		if (!['reply','forward','forwardAll'].includes(input.context.mode) || typeof input.context.targetId !== 'string')
			throw new Error('Invalid reply draft');
		if (!await db.prepare('SELECT id FROM emails WHERE user_id=? AND (id=? OR thread_id=?) LIMIT 1')
			.bind(user.id,input.context.targetId,input.context.targetId).first()) throw new Error('Conversation unavailable');
	}
	const from = await resolveFromAddress(db,user,input.fromAddressId);
	const files: FileReference[] = [];
	if (input.attachments !== undefined || previous?.attachments) {
		const attachments = input.attachments ?? previous?.attachments ?? [];
		assertOutboundAttachments(attachments);
		for (const {content,...file} of attachments) {
			const storageKey = `draft-files/${user.id}/${await sha256Hex(JSON.stringify(file)+content)}`;
			const bytes = base64ToBytes(content);
			if (!await bucket.head(storageKey)) {
				await retainObject(db, storageKey);
				await bucket.put(storageKey,bytes,{httpMetadata:{contentType:file.type}});
			}
			files.push({...file,storageKey,size:bytes.byteLength});
		}
	} else files.push(...(previous?.files ?? []));

	const text = input.text ?? '', html = cleanComposedHtml(input.html ?? '');
	const key = `drafts/${user.id}/${id}/${crypto.randomUUID()}.json`;
	// R2 writes precede publication. Retention rechecks live references before
	// purging, so interrupted writes can be collected without deleting a winner.
	await retainObject(db, key);
	await bucket.put(key,JSON.stringify({text,html,files,...(input.context ? {context:input.context} : {})}));
	if (existing?.content_key) await retainObject(db,existing.content_key);
	for (const file of previous?.files ?? []) {
		if (!files.some(f => f.storageKey === file.storageKey)) await retainObject(db,file.storageKey);
	}
	await saveDraft(db,user.id,{
		id,from:from.address,to:input.to ?? '',cc:input.cc,bcc:input.bcc,subject:input.subject ?? '',
		bodyText:text,bodyHtml:html,domainId:from.domain_id,addressId:from.id,contentKey:key,
		files:files.map((file,index) => ({...file,id:key + ':' + index}))
	},existing);
	return id;
}

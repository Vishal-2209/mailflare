import { eq } from "drizzle-orm";
import { domains, mailboxes, users } from "@/db/schema";
import type { getDb } from "@/db";
import { buildMailboxSignatureStorage, resolveMailboxSignatures } from "@/lib/mailboxes/signatures";
import type { MailboxDbUpdateValues, MailboxUpdateValues } from "./types";

type Db = ReturnType<typeof getDb>;

export function selectMailboxById(db: Db, mailboxId: string) {
	return db
		.select({
			id: mailboxes.id,
			userId: mailboxes.userId,
			domainId: mailboxes.domainId,
		localPart: mailboxes.localPart,
		displayName: mailboxes.displayName,
		signature: mailboxes.signature,
		signatures: mailboxes.signatures,
		defaultSignatureId: mailboxes.defaultSignatureId,
		autoReplyEnabled: mailboxes.autoReplyEnabled,
		autoReplySubject: mailboxes.autoReplySubject,
		autoReplyBody: mailboxes.autoReplyBody,
		useAllDomains: mailboxes.useAllDomains,
			avatarKey: mailboxes.avatarKey,
			ownerName: users.name,
			ownerEmail: users.email,
			ownerAvatarKey: users.avatarKey,
			type: mailboxes.type,
			disabled: mailboxes.disabled,
			createdAt: mailboxes.createdAt,
			hostname: domains.hostname,
		})
		.from(mailboxes)
		.innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.innerJoin(users, eq(mailboxes.userId, users.id))
		.where(eq(mailboxes.id, mailboxId))
		.limit(1);
}

export function getMailboxUpdateValues(
	input: MailboxUpdateValues,
	existing?: { signature?: string | null; signatures?: string | null; defaultSignatureId?: string | null },
): MailboxDbUpdateValues {
	const values: MailboxDbUpdateValues = {};
	if ("displayName" in input) values.displayName = input.displayName?.trim() || null;
	if ("signature" in input || "signatures" in input || "defaultSignatureId" in input) {
		const storage = buildMailboxSignatureStorage({
			signatures: input.signatures,
			defaultSignatureId: input.defaultSignatureId,
			signature: input.signature,
			existing,
		});
		values.signatures = storage.signatures;
		values.defaultSignatureId = storage.defaultSignatureId;
		values.signature = storage.signature;
	}
	if ("autoReplyEnabled" in input) values.autoReplyEnabled = input.autoReplyEnabled;
	if ("autoReplySubject" in input) values.autoReplySubject = input.autoReplySubject?.trim() || "Out of office";
	if ("autoReplyBody" in input) values.autoReplyBody = input.autoReplyBody?.trim() || "";
	if ("useAllDomains" in input) values.useAllDomains = input.useAllDomains;
	return values;
}

export function formatMailboxSignatureFields<T extends { signature: string | null; signatures: string | null; defaultSignatureId: string | null }>(row: T) {
	const resolved = resolveMailboxSignatures(row);
	return {
		...row,
		signature: resolved.signature,
		signatures: resolved.signatures,
		defaultSignatureId: resolved.defaultSignatureId,
	};
}

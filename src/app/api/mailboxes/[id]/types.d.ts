import type { MailboxSignature } from "@/lib/mailboxes/signatures";

export type MailboxRouteParams = {
	params: Promise<{ id: string }>;
};

export type MailboxUpdateValues = {
	displayName?: string | null;
	signature?: string | null;
	signatures?: MailboxSignature[];
	defaultSignatureId?: string | null;
	autoReplyEnabled?: boolean;
	autoReplySubject?: string;
	autoReplyBody?: string;
	useAllDomains?: boolean;
};

export type MailboxDbUpdateValues = {
	displayName?: string | null;
	signature?: string | null;
	signatures?: string | null;
	defaultSignatureId?: string | null;
	autoReplyEnabled?: boolean;
	autoReplySubject?: string;
	autoReplyBody?: string;
	useAllDomains?: boolean;
};

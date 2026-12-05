export type MailboxSignature = {
	id: string;
	name: string;
	content: string;
};

export type ResolvedMailboxSignatures = {
	signatures: MailboxSignature[];
	defaultSignatureId: string | null;
	signature: string | null;
};

const MAX_SIGNATURES = 20;

export function createSignatureId(): string {
	return `sig_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function normalizeSignatureList(items: ReadonlyArray<Partial<MailboxSignature>>): MailboxSignature[] {
	const seen = new Set<string>();
	const out: MailboxSignature[] = [];
	for (const raw of items) {
		if (out.length >= MAX_SIGNATURES) break;
		const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 64) : createSignatureId();
		if (seen.has(id)) continue;
		seen.add(id);
		const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 80) : `Signature ${out.length + 1}`;
		const content = typeof raw.content === "string" ? raw.content : "";
		out.push({ id, name, content });
	}
	return out;
}

export function resolveMailboxSignatures(input: {
	signatures?: string | MailboxSignature[] | null;
	defaultSignatureId?: string | null;
	signature?: string | null;
}): ResolvedMailboxSignatures {
	let parsed: MailboxSignature[] | null = null;
	if (Array.isArray(input.signatures)) {
		parsed = normalizeSignatureList(input.signatures);
	} else if (typeof input.signatures === "string" && input.signatures.trim()) {
		try {
			const data: unknown = JSON.parse(input.signatures);
			if (Array.isArray(data)) parsed = normalizeSignatureList(data as Partial<MailboxSignature>[]);
		} catch {
			parsed = null;
		}
	}

	if (parsed !== null) {
		const requestedDefault = typeof input.defaultSignatureId === "string" && input.defaultSignatureId.trim()
			? input.defaultSignatureId.trim()
			: null;
		const matchedDefault = requestedDefault ? parsed.find((item) => item.id === requestedDefault) : undefined;
		if (matchedDefault) {
			return {
				signatures: parsed,
				defaultSignatureId: matchedDefault.id,
				signature: matchedDefault.content.trim() || null,
			};
		}
		if (input.defaultSignatureId === null) {
			return {
				signatures: parsed,
				defaultSignatureId: null,
				signature: null,
			};
		}
		const fallback = parsed[0] ?? null;
		return {
			signatures: parsed,
			defaultSignatureId: fallback?.id ?? null,
			signature: fallback?.content.trim() || null,
		};
	}

	const legacy = input.signature?.trim() ?? "";
	if (legacy) {
		return {
			signatures: [{ id: "default", name: "Default", content: legacy }],
			defaultSignatureId: "default",
			signature: legacy,
		};
	}

	return {
		signatures: [],
		defaultSignatureId: null,
		signature: null,
	};
}

export function buildMailboxSignatureStorage(input: {
	signatures?: MailboxSignature[];
	defaultSignatureId?: string | null;
	signature?: string | null;
	existing?: {
		signatures?: string | MailboxSignature[] | null;
		defaultSignatureId?: string | null;
		signature?: string | null;
	};
}): {
	signatures: string;
	defaultSignatureId: string | null;
	signature: string | null;
} {
	if (input.signatures !== undefined) {
		const normalized = normalizeSignatureList(input.signatures);
		const resolved = resolveMailboxSignatures({
			signatures: normalized,
			defaultSignatureId: input.defaultSignatureId,
		});
		return {
			signatures: JSON.stringify(resolved.signatures),
			defaultSignatureId: resolved.defaultSignatureId,
			signature: resolved.signature,
		};
	}

	const current = resolveMailboxSignatures(input.existing ?? {});
	if (input.defaultSignatureId !== undefined && input.signature === undefined) {
		const resolved = resolveMailboxSignatures({
			signatures: current.signatures,
			defaultSignatureId: input.defaultSignatureId,
		});
		return {
			signatures: JSON.stringify(resolved.signatures),
			defaultSignatureId: resolved.defaultSignatureId,
			signature: resolved.signature,
		};
	}

	const nextLegacy = input.signature?.trim() || "";
	if (current.signatures.length > 0) {
		const targetId = current.defaultSignatureId ?? current.signatures[0].id;
		const nextList = nextLegacy
			? current.signatures.map((item) => (item.id === targetId ? { ...item, content: nextLegacy } : item))
			: current.signatures.filter((item) => item.id !== targetId);
		const resolved = resolveMailboxSignatures({
			signatures: nextList,
			defaultSignatureId: nextLegacy ? targetId : null,
		});
		return {
			signatures: JSON.stringify(resolved.signatures),
			defaultSignatureId: resolved.defaultSignatureId,
			signature: resolved.signature,
		};
	}

	if (nextLegacy) {
		const list: MailboxSignature[] = [{ id: "default", name: "Default", content: nextLegacy }];
		return {
			signatures: JSON.stringify(list),
			defaultSignatureId: "default",
			signature: nextLegacy,
		};
	}

	return {
		signatures: JSON.stringify([]),
		defaultSignatureId: null,
		signature: null,
	};
}

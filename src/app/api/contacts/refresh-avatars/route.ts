import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { contacts } from "@/db/schema";
import { requireUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getEnv } from "@/lib/cloudflare";
import { importSenderAvatar } from "@/lib/contacts/gravatar";

const MAX_REFRESH_PER_CALL = 25;

export async function POST(request: Request) {
	if (!hasValidSessionMutationOrigin(request)) {
		return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	}
	const env = getEnv();
	const user = await requireUser(env, request);
	const db = getDb(env);

	const rows = await db
		.select({ id: contacts.id, email: contacts.email })
		.from(contacts)
		.where(and(eq(contacts.userId, user.id), isNull(contacts.avatarKey), eq(contacts.blocked, false)))
		.limit(MAX_REFRESH_PER_CALL);

	let updated = 0;
	for (let index = 0; index < rows.length; index += 5) {
		const batch = rows.slice(index, index + 5);
		const results = await Promise.all(
			batch.map(async (contact) => ({
				id: contact.id,
				avatarKey: await importSenderAvatar(env, user.id, contact.email),
			})),
		);
		await Promise.all(
			results.flatMap((result) => {
				if (!result.avatarKey) return [];
				updated += 1;
				return [db.update(contacts).set({ avatarKey: result.avatarKey }).where(eq(contacts.id, result.id))];
			}),
		);
	}

	return NextResponse.json({ checked: rows.length, updated });
}

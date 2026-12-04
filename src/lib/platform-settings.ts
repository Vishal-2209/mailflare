import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { isMissingColumnError } from "@/lib/database-errors";
import { isNodeRuntime, isVercelRuntime } from "@/lib/runtime";

const APP_SETTINGS_ID = "default";

export type PlatformMailSettings = {
	smtpUrl: string | null;
	cfAccountId: string | null;
	cfToken: string | null;
	cfEmailWorkerName: string | null;
	inboundWebhookSecret: string | null;
};

type MailerFactory = {
	withConfig?: (
		config:
			| { kind: "smtp"; url: string }
			| { kind: "cloudflare"; accountId: string; token: string }
			| { kind: "none" },
	) => CloudflareEnv["EMAIL"];
};

export async function readPlatformMailSettings(env: CloudflareEnv): Promise<PlatformMailSettings> {
	try {
		const [row] = await getDb(env)
			.select({
				smtpUrl: appSettings.smtpUrl,
				cfAccountId: appSettings.cfAccountId,
				cfToken: appSettings.cfToken,
				cfEmailWorkerName: appSettings.cfEmailWorkerName,
				inboundWebhookSecret: appSettings.inboundWebhookSecret,
			})
			.from(appSettings)
			.where(eq(appSettings.id, APP_SETTINGS_ID))
			.limit(1);
		return {
			smtpUrl: row?.smtpUrl?.trim() || null,
			cfAccountId: row?.cfAccountId?.trim() || null,
			cfToken: row?.cfToken?.trim() || null,
			cfEmailWorkerName: row?.cfEmailWorkerName?.trim() || null,
			inboundWebhookSecret: row?.inboundWebhookSecret?.trim() || null,
		};
	} catch (error) {
		if (isMissingColumnError(error)) {
			return { smtpUrl: null, cfAccountId: null, cfToken: null, cfEmailWorkerName: null, inboundWebhookSecret: null };
		}
		throw error;
	}
}

export async function savePlatformMailSettings(
	env: CloudflareEnv,
	updates: Partial<PlatformMailSettings>,
): Promise<PlatformMailSettings> {
	const values: Partial<typeof appSettings.$inferInsert> = { updatedAt: new Date() };
	if (updates.smtpUrl !== undefined) values.smtpUrl = updates.smtpUrl?.trim() || null;
	if (updates.cfAccountId !== undefined) values.cfAccountId = updates.cfAccountId?.trim() || null;
	if (updates.cfToken !== undefined) values.cfToken = updates.cfToken?.trim() || null;
	if (updates.cfEmailWorkerName !== undefined) values.cfEmailWorkerName = updates.cfEmailWorkerName?.trim() || null;
	if (updates.inboundWebhookSecret !== undefined) values.inboundWebhookSecret = updates.inboundWebhookSecret?.trim() || null;
	await getDb(env)
		.insert(appSettings)
		.values({ id: APP_SETTINGS_ID, ...values })
		.onConflictDoUpdate({ target: appSettings.id, set: values });
	return readPlatformMailSettings(env);
}

/**
 * Overlay database-configured SMTP, Cloudflare, and inbound relay settings onto `env` so
 * administrators can configure and rotate providers from the UI without changing env vars or redeploying.
 */
export async function withPlatformMailSettings(env: CloudflareEnv): Promise<CloudflareEnv> {
	if ((env as { __platformSettingsApplied?: boolean }).__platformSettingsApplied) return env;
	const saved = await readPlatformMailSettings(env);
	const overrides: Record<string, unknown> = { __platformSettingsApplied: true };

	if (saved.cfAccountId) overrides.CF_ACCOUNT_ID = saved.cfAccountId;
	if (saved.cfToken) overrides.CF_TOKEN = saved.cfToken;
	if (saved.cfEmailWorkerName) overrides.CF_EMAIL_WORKER_NAME = saved.cfEmailWorkerName;
	if (saved.inboundWebhookSecret) overrides.INBOUND_WEBHOOK_SECRET = saved.inboundWebhookSecret;

	if (isNodeRuntime(env) || isVercelRuntime(env)) {
		const mailerFactory = (env.EMAIL as unknown as MailerFactory | undefined)?.withConfig;
		if (mailerFactory) {
			const effectiveSmtp = saved.smtpUrl || (typeof process !== "undefined" ? process.env.SMTP_URL?.trim() : undefined);
			const effectiveCfAccount = saved.cfAccountId || env.CF_ACCOUNT_ID?.trim();
			const effectiveCfToken = saved.cfToken || env.CF_TOKEN?.trim();
			if (effectiveSmtp) {
				overrides.EMAIL = mailerFactory({ kind: "smtp", url: effectiveSmtp });
			} else if (effectiveCfAccount && effectiveCfToken) {
				overrides.EMAIL = mailerFactory({ kind: "cloudflare", accountId: effectiveCfAccount, token: effectiveCfToken });
			}
		}
	}

	return new Proxy(env, {
		get: (target, property) =>
			typeof property === "string" && property in overrides
				? overrides[property]
				: Reflect.get(target, property),
		has: (target, property) =>
			(typeof property === "string" && property in overrides) || Reflect.has(target, property),
	});
}

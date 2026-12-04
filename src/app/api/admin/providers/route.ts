import { z } from "zod";
import { getEnvAsync } from "@/lib/cloudflare";
import { requireSessionUser } from "@/lib/api/auth";
import { isPrimaryAdmin } from "@/lib/auth/admin";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getAwsConfigStatus } from "@/lib/aws/config";
import { getResendKeyStatus } from "@/lib/email/outbound-provider";
import { isMissingColumnError } from "@/lib/database-errors";
import { readPlatformMailSettings, savePlatformMailSettings } from "@/lib/platform-settings";

const noStore = { "Cache-Control": "no-store" };

function maskSmtpUrl(raw: string | null | undefined): string | null {
	if (!raw?.trim()) return null;
	try {
		const url = new URL(raw.trim());
		const user = url.username ? `${decodeURIComponent(url.username)}@` : "";
		const port = url.port ? `:${url.port}` : "";
		return `${url.protocol}//${user}${url.hostname}${port}`;
	} catch {
		return "Configured";
	}
}

function buildSmtpUrl(input: {
	mode: "gmail" | "custom" | "url";
	gmailAddress?: string;
	gmailAppPassword?: string;
	host?: string;
	port?: number;
	secure?: boolean;
	username?: string;
	password?: string;
	smtpUrl?: string;
}): string {
	if (input.mode === "gmail") {
		const email = input.gmailAddress?.trim() ?? "";
		const pass = (input.gmailAppPassword ?? "").replace(/\s+/g, "");
		if (!email || !pass) throw new Error("Enter your Gmail address and App Password");
		return `smtps://${encodeURIComponent(email)}:${encodeURIComponent(pass)}@smtp.gmail.com:465`;
	}
	if (input.mode === "url") {
		const raw = input.smtpUrl?.trim() ?? "";
		const parsed = new URL(raw);
		if (parsed.protocol !== "smtp:" && parsed.protocol !== "smtps:") {
			throw new Error("SMTP URL must start with smtp:// or smtps://");
		}
		return raw;
	}
	const host = input.host?.trim() ?? "";
	const port = input.port ?? (input.secure === false ? 587 : 465);
	if (!host) throw new Error("Enter the SMTP hostname");
	const scheme = input.secure === false ? "smtp:" : "smtps:";
	const auth = input.username?.trim()
		? `${encodeURIComponent(input.username.trim())}:${encodeURIComponent(input.password ?? "")}@`
		: "";
	return `${scheme}//${auth}${host}:${port}`;
}

async function authorize(request: Request, mutation: boolean) {
	const env = await getEnvAsync();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return { env, error: auth.error };
	if (!isPrimaryAdmin(auth.user)) {
		return { env, error: Response.json({ error: "Only the primary administrator can manage mail providers" }, { status: 403 }) };
	}
	if (mutation && !hasValidSessionMutationOrigin(request)) {
		return { env, error: Response.json({ error: "Invalid origin" }, { status: 403 }) };
	}
	return { env, error: null };
}

async function buildStatus(env: CloudflareEnv) {
	const saved = await readPlatformMailSettings(env);
	const envSmtp = typeof process !== "undefined" ? process.env.SMTP_URL?.trim() || null : null;
	const envCfAccount = typeof process !== "undefined" ? process.env.CF_ACCOUNT_ID?.trim() || null : null;
	const envCfToken = typeof process !== "undefined" ? process.env.CF_TOKEN?.trim() || null : null;
	const envWorkerName = typeof process !== "undefined" ? process.env.CF_EMAIL_WORKER_NAME?.trim() || null : null;
	const envInbound = typeof process !== "undefined" ? process.env.INBOUND_WEBHOOK_SECRET?.trim() || null : null;

	const effectiveSmtp = saved.smtpUrl || envSmtp;
	const effectiveCfAccount = saved.cfAccountId || envCfAccount;
	const effectiveCfToken = saved.cfToken || envCfToken;
	const effectiveInbound = saved.inboundWebhookSecret || envInbound;

	const [resend, aws] = await Promise.all([getResendKeyStatus(env), getAwsConfigStatus(env)]);

	return {
		smtp: {
			configured: !!effectiveSmtp,
			source: saved.smtpUrl ? "database" : envSmtp ? "environment" : null,
			summary: maskSmtpUrl(effectiveSmtp),
		},
		cloudflare: {
			configured: !!(effectiveCfAccount && effectiveCfToken),
			source: saved.cfToken ? "database" : envCfToken ? "environment" : null,
			accountId: effectiveCfAccount,
			workerName: saved.cfEmailWorkerName || envWorkerName || "mailflare-email-relay",
			relaySecretConfigured: !!effectiveInbound,
			relaySecretSource: saved.inboundWebhookSecret ? "database" : envInbound ? "environment" : null,
		},
		resend: { configured: resend.configured, source: resend.source },
		aws: { configured: aws.configured, source: aws.source, region: aws.region },
	};
}

const putSchema = z.object({
	smtp: z
		.object({
			mode: z.enum(["gmail", "custom", "url"]),
			gmailAddress: z.string().optional(),
			gmailAppPassword: z.string().optional(),
			host: z.string().optional(),
			port: z.number().int().min(1).max(65535).optional(),
			secure: z.boolean().optional(),
			username: z.string().optional(),
			password: z.string().optional(),
			smtpUrl: z.string().optional(),
		})
		.optional(),
	clearSmtp: z.boolean().optional(),
	cfAccountId: z.string().trim().optional(),
	cfToken: z.string().trim().optional(),
	cfEmailWorkerName: z.string().trim().optional(),
	clearCloudflare: z.boolean().optional(),
	inboundWebhookSecret: z.string().trim().optional(),
	generateInboundSecret: z.boolean().optional(),
	clearInboundSecret: z.boolean().optional(),
});

export async function GET(request: Request) {
	const access = await authorize(request, false);
	if (access.error) return access.error;
	return Response.json(await buildStatus(access.env), { headers: noStore });
}

export async function PUT(request: Request) {
	const access = await authorize(request, true);
	if (access.error) return access.error;
	const parsed = putSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) {
		return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid provider settings" }, { status: 400 });
	}
	const data = parsed.data;
	const updates: Parameters<typeof savePlatformMailSettings>[1] = {};

	try {
		if (data.clearSmtp) updates.smtpUrl = null;
		else if (data.smtp) updates.smtpUrl = buildSmtpUrl(data.smtp);

		if (data.clearCloudflare) {
			updates.cfAccountId = null;
			updates.cfToken = null;
			updates.cfEmailWorkerName = null;
		} else {
			if (data.cfAccountId !== undefined) updates.cfAccountId = data.cfAccountId || null;
			if (data.cfToken !== undefined && data.cfToken !== "") updates.cfToken = data.cfToken;
			if (data.cfEmailWorkerName !== undefined) updates.cfEmailWorkerName = data.cfEmailWorkerName || null;
		}

		let generatedSecret: string | undefined;
		if (data.clearInboundSecret) updates.inboundWebhookSecret = null;
		else if (data.generateInboundSecret) {
			const bytes = new Uint8Array(32);
			crypto.getRandomValues(bytes);
			generatedSecret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
			updates.inboundWebhookSecret = generatedSecret;
		} else if (data.inboundWebhookSecret !== undefined && data.inboundWebhookSecret !== "") {
			updates.inboundWebhookSecret = data.inboundWebhookSecret;
		}

		await savePlatformMailSettings(access.env, updates);
		return Response.json({ ...(await buildStatus(access.env)), generatedSecret }, { headers: noStore });
	} catch (error) {
		if (isMissingColumnError(error)) {
			return Response.json({ error: "Apply pending database migrations first." }, { status: 500 });
		}
		return Response.json({ error: error instanceof Error ? error.message : "Could not save provider settings" }, { status: 400 });
	}
}

export async function POST(request: Request) {
	const access = await authorize(request, true);
	if (access.error) return access.error;
	const body = (await request.json().catch(() => ({}))) as { action?: string };

	if (body.action === "test-smtp") {
		const saved = await readPlatformMailSettings(access.env);
		const url = saved.smtpUrl || (typeof process !== "undefined" ? process.env.SMTP_URL?.trim() : undefined);
		if (!url) return Response.json({ error: "No SMTP configuration is saved yet" }, { status: 400 });
		const mailerFactory = (access.env.EMAIL as unknown as {
			withConfig?: (c: { kind: "smtp"; url: string }) => { verify?: () => Promise<void> };
		} | undefined)?.withConfig;
		if (!mailerFactory) {
			return Response.json({ error: "SMTP verification is only available on Node/Vercel runtimes" }, { status: 400 });
		}
		try {
			const mailer = mailerFactory({ kind: "smtp", url });
			await mailer.verify?.();
			return Response.json({ ok: true, message: "SMTP connection verified" }, { headers: noStore });
		} catch (error) {
			return Response.json({ error: error instanceof Error ? error.message : "SMTP connection failed" }, { status: 400 });
		}
	}

	if (body.action === "test-cloudflare") {
		const token = access.env.CF_TOKEN?.trim();
		const accountId = access.env.CF_ACCOUNT_ID?.trim();
		if (!token) return Response.json({ error: "No Cloudflare API token is configured" }, { status: 400 });
		const verifyRes = await fetch("https://api.cloudflare.com/client/v4/user/tokens/verify", {
			headers: { Authorization: `Bearer ${token}` },
		});
		const verifyJson = (await verifyRes.json().catch(() => null)) as { success?: boolean; result?: { status?: string }; errors?: { message: string }[] } | null;
		if (!verifyRes.ok || !verifyJson?.success) {
			return Response.json({ error: verifyJson?.errors?.[0]?.message ?? "Invalid Cloudflare API token" }, { status: 400 });
		}
		let zones: string[] = [];
		if (accountId) {
			const zonesRes = await fetch(`https://api.cloudflare.com/client/v4/zones?account.id=${encodeURIComponent(accountId)}&per_page=50`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			const zonesJson = (await zonesRes.json().catch(() => null)) as { result?: { name: string }[] } | null;
			zones = zonesJson?.result?.map((z) => z.name) ?? [];
		}
		return Response.json({
			ok: true,
			message: zones.length
				? `Token ${verifyJson.result?.status ?? "active"}. Zones: ${zones.join(", ")}`
				: `Token ${verifyJson.result?.status ?? "active"}.`,
		}, { headers: noStore });
	}

	return Response.json({ error: "Unknown action" }, { status: 400 });
}

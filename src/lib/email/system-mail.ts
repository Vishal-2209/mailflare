import { eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { domains } from "@/db/schema";
import { formatEmailAddress } from "@/lib/email/address";
import { getOutboundProviderConfig, sendThroughProvider } from "@/lib/email/outbound-provider";
import { withPlatformMailSettings } from "@/lib/platform-settings";
import { getBranding } from "@/lib/branding/service";
import type { SystemMailInput } from "@/lib/email/system-mail-types";

const DEFAULT_SYSTEM_SENDER = "no_reply@mail.va7.dev";

/**
 * Mail the application sends on its own behalf (password resets, system notices).
 * Always uses `SYSTEM_MAIL_FROM` (default `no_reply@mail.va7.dev`) over the configured
 * SMTP / platform mailer rather than Resend.
 */
export async function sendSystemEmail(env: CloudflareEnv, input: SystemMailInput): Promise<boolean> {
	const resolvedEnv = await withPlatformMailSettings(env);
	const sender = await pickSystemSender(resolvedEnv, input.hostname);
	if (!sender) return false;

	const from = formatEmailAddress(sender.address, sender.name);
	const domainHost = sender.address.split("@")[1]?.toLowerCase() ?? "";
	const parentHost = domainHost.startsWith("mail.") ? domainHost.slice("mail.".length) : domainHost;
	const [domainRow] = parentHost
		? await getDb(resolvedEnv)
			.select({ smtpUrl: domains.smtpUrl })
			.from(domains)
			.where(eq(domains.hostname, parentHost))
			.limit(1)
		: [];
	const mailer = resolvedEnv.EMAIL as unknown as { configured?: boolean };
	const config = domainRow?.smtpUrl?.trim()
		? ({ provider: "smtp", url: domainRow.smtpUrl.trim() } as const)
		: mailer?.configured
			? ({ provider: "cloudflare" } as const)
			: await getOutboundProviderConfig(resolvedEnv, from);
	await sendThroughProvider(resolvedEnv, config, {
		from,
		to: [input.to],
		subject: input.subject,
		text: input.text,
		html: input.html,
		headers: {
			"Auto-Submitted": "auto-generated",
			"X-Auto-Response-Suppress": "All",
		},
	});
	return true;
}

type DomainSendingState = { provider: string; cloudflareSending: boolean; zoneId: string };

/**
 * Cloudflare sending only works once the zone's sending subdomain is enabled (a server mailer needs none);
 * Resend is verified per domain in Resend itself.
 */
export function canDomainSend(env: CloudflareEnv, domain: DomainSendingState): boolean {
	if (domain.provider === "none") return false;
	const mailer = env.EMAIL as unknown as { configured?: boolean; kind?: string };
	return domain.provider !== "cloudflare" || domain.cloudflareSending || mailer?.kind === "smtp" || (mailer?.configured === true && domain.zoneId === "manual");
}

export async function pickSystemSender(
	env: CloudflareEnv,
	_hostname?: string,
): Promise<{ address: string; name: string } | null> {
	const resolvedEnv = await withPlatformMailSettings(env);
	const mailer = resolvedEnv.EMAIL as unknown as { configured?: boolean };
	const configuredFrom = (resolvedEnv as unknown as { SYSTEM_MAIL_FROM?: string }).SYSTEM_MAIL_FROM?.trim() || DEFAULT_SYSTEM_SENDER;
	const { appName } = await getBranding(resolvedEnv).catch(() => ({ appName: "Mailflare" }));
	if (mailer?.configured) {
		return { address: configuredFrom, name: appName || "Mailflare" };
	}

	const db = getDb(resolvedEnv);
	const sendingDomains = await db
		.select({ hostname: domains.hostname, provider: domains.sendingProvider, cloudflareSending: domains.sendingEnabled, zoneId: domains.zoneId })
		.from(domains)
		.where(ne(domains.sendingProvider, "none"))
		.limit(50);
	const usable = sendingDomains.find((row) => canDomainSend(resolvedEnv, row));
	return usable ? { address: configuredFrom, name: appName || "Mailflare" } : null;
}

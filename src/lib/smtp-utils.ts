import { z } from "zod";

export const smtpInputSchema = z.object({
	mode: z.enum(["gmail", "custom", "url"]),
	gmailAddress: z.string().optional(),
	gmailAppPassword: z.string().optional(),
	host: z.string().optional(),
	port: z.number().int().min(1).max(65535).optional(),
	secure: z.boolean().optional(),
	username: z.string().optional(),
	password: z.string().optional(),
	smtpUrl: z.string().optional(),
});

export type SmtpInput = z.infer<typeof smtpInputSchema>;

/** Returns a safe display summary (e.g. `smtps://user@smtp.gmail.com:465`) with the password stripped. */
export function maskSmtpUrl(raw: string | null | undefined): string | null {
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

/** Builds a validated `smtp://` or `smtps://` URL from Gmail, host/port, or raw URL input. */
export function buildSmtpUrl(input: SmtpInput): string {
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

/** Verifies SMTP credentials using `env.EMAIL.withConfig` when running on Node/Vercel. */
export async function verifySmtpUrl(env: CloudflareEnv, url: string): Promise<void> {
	const mailerFactory = (env.EMAIL as unknown as {
		withConfig?: (c: { kind: "smtp"; url: string }) => { verify?: () => Promise<void> };
	} | undefined)?.withConfig;
	if (!mailerFactory) return;
	const mailer = mailerFactory({ kind: "smtp", url });
	await mailer.verify?.();
}

/** Strips raw `smtpUrl` (which holds credentials) before returning domain objects to clients. */
export function sanitizeDomainForClient<T extends { smtpUrl?: string | null }>(
	domain: T,
): Omit<T, "smtpUrl"> & { smtpSummary: string | null } {
	const { smtpUrl, ...rest } = domain;
	return { ...rest, smtpSummary: maskSmtpUrl(smtpUrl) };
}

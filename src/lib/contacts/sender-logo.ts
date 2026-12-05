import { queryDns } from "@/lib/dns-query";
import { avatarPreviewKeyFor } from "@/lib/avatar-images";
import { isForbiddenHostname, isIpLiteral, parseRemoteImageUrl } from "@/lib/remote-images/fetch";
import { publicFetch } from "@/lib/security/public-fetch";
import { isSharedMailDomain, registrableDomain } from "@/lib/spam/domain-utils";
import { contactAvatarKeyFor } from "./avatar";

const MAX_LOGO_BYTES = 1024 * 1024;
const MAX_SVG_BYTES = 512 * 1024;
const LOGO_TIMEOUT_MS = 2500;
const RASTER_TYPES = new Set([
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"image/x-icon",
	"image/vnd.microsoft.icon",
]);

export function parseBimiLogoUrl(txtRecords: string[]): string | null {
	for (const raw of txtRecords) {
		const trimmed = raw.trim();
		if (!/^v=bimi1\b/i.test(trimmed)) continue;
		for (const part of trimmed.split(";")) {
			const [key, ...rest] = part.split("=");
			if (key?.trim().toLowerCase() !== "l") continue;
			const value = rest.join("=").trim();
			if (!value) continue;
			try {
				const parsed = parseRemoteImageUrl(value);
				if (parsed.protocol === "https:") return parsed.href;
			} catch {
				// Ignore invalid BIMI logo URLs and continue scanning TXT records.
			}
		}
	}
	return null;
}

function sanitizeSvgLogo(bytes: Uint8Array): Uint8Array | null {
	if (bytes.byteLength === 0 || bytes.byteLength > MAX_SVG_BYTES) return null;
	const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
	if (!/<svg[\s>]/i.test(text)) return null;
	const cleaned = text
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, "")
		.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
		.replace(/(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
	return new TextEncoder().encode(cleaned);
}

async function fetchVerifiedLogo(
	url: string,
	options: { direct?: boolean; timeoutMs?: number } = {},
): Promise<{ body: Uint8Array; contentType: string } | null> {
	try {
		const validated = parseRemoteImageUrl(url);
		if (validated.protocol !== "https:") return null;
		const fetcher = options.direct ? fetch : publicFetch;
		const response = await fetcher(validated.href, {
			headers: { Accept: "image/svg+xml,image/png,image/jpeg,image/webp,image/gif,*/*;q=0.5" },
			signal: AbortSignal.timeout(options.timeoutMs ?? LOGO_TIMEOUT_MS),
		});
		if (!response.ok) return null;

		const contentType = response.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
		if (contentType !== "image/svg+xml" && !RASTER_TYPES.has(contentType)) return null;

		const declared = Number(response.headers.get("Content-Length") ?? 0);
		if (Number.isFinite(declared) && declared > MAX_LOGO_BYTES) return null;

		const buffer = new Uint8Array(await response.arrayBuffer());
		if (buffer.byteLength < 64 || buffer.byteLength > MAX_LOGO_BYTES) return null;

		if (contentType === "image/svg+xml") {
			const safeSvg = sanitizeSvgLogo(buffer);
			return safeSvg ? { body: safeSvg, contentType: "image/svg+xml" } : null;
		}
		return { body: buffer, contentType };
	} catch {
		return null;
	}
}

async function resolveBimiLogo(domain: string, regDomain: string): Promise<{ body: Uint8Array; contentType: string } | null> {
	const candidates = domain === regDomain ? [domain] : [domain, regDomain];
	for (const host of candidates) {
		try {
			const txt = await queryDns(`default._bimi.${host}`, "TXT");
			const logoUrl = parseBimiLogoUrl(txt);
			if (!logoUrl) continue;
			const logo = await fetchVerifiedLogo(logoUrl);
			if (logo) return logo;
		} catch {
			// Ignore DNS lookup misses/timeouts and continue fallback chain.
		}
	}
	return null;
}

/**
 * Resolves a sender's brand/domain logo via BIMI (`default._bimi.<domain>`) first,
 * then (for non-shared custom domains) falls back to `apple-touch-icon.png` and a
 * verified 200-status domain favicon. Never fetches internal hosts or shared webmail logos.
 */
export async function importBimiOrDomainLogo(
	env: CloudflareEnv,
	userId: string,
	email: string,
): Promise<string | null> {
	const normalizedEmail = email.trim().toLowerCase();
	const domain = normalizedEmail.split("@")[1]?.trim() ?? "";
	if (!domain || isIpLiteral(domain) || isForbiddenHostname(domain)) return null;

	const regDomain = registrableDomain(domain) || domain;
	let logo = await resolveBimiLogo(domain, regDomain);

	if (!logo && !isSharedMailDomain(domain) && !isSharedMailDomain(regDomain)) {
		logo =
			(await fetchVerifiedLogo(`https://${domain}/apple-touch-icon.png`, { timeoutMs: 2000 })) ??
			(await fetchVerifiedLogo(
				`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,
				{ direct: true, timeoutMs: 2000 },
			));
	}

	if (!logo) return null;

	const key = contactAvatarKeyFor(userId, normalizedEmail);
	await env.BUCKET.put(key, logo.body, { httpMetadata: { contentType: logo.contentType } });
	if (logo.body.byteLength <= 32 * 1024) {
		await env.BUCKET.put(avatarPreviewKeyFor(key), logo.body, { httpMetadata: { contentType: logo.contentType } });
	}
	return key;
}

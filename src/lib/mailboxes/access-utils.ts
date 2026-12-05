import { eq } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { licenseSettings } from "@/db/schema";

const SHARE_CACHE_TTL_MS = 30_000;
let cachedSharing: { value: boolean; expiresAt: number } | null = null;
let inFlightSharing: Promise<boolean> | null = null;

export async function isTeamMailboxSharingEnabled(db: AppDatabase): Promise<boolean> {
	const useCache = typeof process !== "undefined" && process.env.NODE_ENV !== "test";
	const now = Date.now();
	if (useCache && cachedSharing && cachedSharing.expiresAt > now) {
		return cachedSharing.value;
	}
	if (useCache && inFlightSharing) return inFlightSharing;

	const lookup = (async () => {
		try {
			const [license] = await db
				.select({ plan: licenseSettings.plan, state: licenseSettings.state })
				.from(licenseSettings)
				.where(eq(licenseSettings.id, "default"))
				.limit(1);

			const enabled = license?.plan === "team" && license.state === "active";
			if (useCache) cachedSharing = { value: enabled, expiresAt: Date.now() + SHARE_CACHE_TTL_MS };
			return enabled;
		} catch {
			return false;
		} finally {
			inFlightSharing = null;
		}
	})();

	if (useCache) inFlightSharing = lookup;
	return lookup;
}

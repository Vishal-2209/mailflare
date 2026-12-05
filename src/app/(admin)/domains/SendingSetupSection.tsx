"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { confirmDestructive } from "@/components/ui/confirm-dialog";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TranslationKey } from "@/lib/i18n/types";
import { requestJson } from "./api";
import ProviderSection from "./ProviderSection";
import ResendDomainSection from "./ResendDomainSection";
import SesSendingConfig from "./SesSendingConfig";
import { canSendByDefault, defaultSendingCopy } from "./platform-utils";
import type { Domain, DomainPlatform, SendingProvider } from "./types";

type Option = Exclude<SendingProvider, "none">;
type Present = Record<Option, boolean | null>;

const OPTIONS: { id: Option; titleKey: TranslationKey; descriptionKey: TranslationKey }[] = [
	{ id: "cloudflare", titleKey: "domains.opt.cfEmail", descriptionKey: "domains.opt.cfSendDesc" },
	{ id: "resend", titleKey: "domains.providerResend", descriptionKey: "domains.opt.resendSendDesc" },
	{ id: "ses", titleKey: "domains.providerSes", descriptionKey: "domains.opt.sesSendDesc" },
];

type Props = {
	domain: Domain;
	platform: DomainPlatform;
	onChange?: (provider: SendingProvider) => void;
	busy?: boolean;
	message?: string | null;
	/** Config UI for Cloudflare sending, rendered by the parent which owns the DNS audit. */
	cloudflareConfig: ReactNode;
	/** Whether Cloudflare sending is fully set up (subdomain enabled, DKIM present). */
	cloudflareOk: boolean;
};

type PresenceResponse = Partial<Present> & {
	resendStatus?: string | null;
	sesVerified?: boolean | null;
	smtpConfigured?: boolean;
	smtpSummary?: string | null;
	smtpSource?: "domain" | "global" | null;
};

export default function SendingSetupSection({ domain, platform, onChange, busy, message, cloudflareConfig, cloudflareOk }: Props) {
	const { t } = useLanguage();
	const queryClient = useQueryClient();
	const [present, setPresent] = useState<Present>({ cloudflare: null, resend: null, ses: null });
	const [resendStatus, setResendStatus] = useState<string | null>(null);
	const [sesStatus, setSesStatus] = useState<string | null>(null);
	const [reload, setReload] = useState(0);
	const [removing, setRemoving] = useState<Option | null>(null);
	const [error, setError] = useState("");
	const [smtpSummary, setSmtpSummary] = useState<string | null>(null);
	const [smtpSource, setSmtpSource] = useState<"domain" | "global" | null>(null);
	const [gmailAddress, setGmailAddress] = useState("");
	const [gmailAppPassword, setGmailAppPassword] = useState("");
	const [smtpBusy, setSmtpBusy] = useState(false);
	const [smtpStatus, setSmtpStatus] = useState("");

	useEffect(() => {
		let active = true;
		requestJson<PresenceResponse>(`/api/domains/${domain.id}/sending`, "GET")
			.then((data) => {
				if (!active) return;
				setPresent({ cloudflare: data.cloudflare ?? null, resend: data.resend ?? null, ses: data.ses ?? null });
				setResendStatus(data.resendStatus ?? null);
				setSesStatus(data.sesVerified === null || data.sesVerified === undefined ? null : data.sesVerified ? "verified" : "pending");
				setSmtpSummary(data.smtpSummary ?? null);
				setSmtpSource(data.smtpSource ?? null);
			})
			.catch(() => { if (active) setPresent({ cloudflare: null, resend: null, ses: null }); });
		return () => { active = false; };
	}, [domain.id, domain.sendingProvider, reload]);

	// A status that changed here changes the domain's row too.
	useEffect(() => {
		void queryClient.invalidateQueries({ queryKey: ["sending-status", domain.id] });
	}, [queryClient, domain.id, resendStatus, sesStatus]);

	async function cleanUp(option: Option, title: string) {
		if (!await confirmDestructive(t("domains.removeSendingConfirm", { title, host: domain.hostname }))) return;
		setRemoving(option);
		setError("");
		try {
			await requestJson(`/api/domains/${domain.id}/sending`, "DELETE", { target: option });
			setReload((value) => value + 1);
		} catch (err) {
			setError(err instanceof Error ? err.message : t("domains.removeConfigFailed"));
		} finally { setRemoving(null); }
	}

	async function saveDomainGmail(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSmtpBusy(true);
		setSmtpStatus("");
		try {
			const data = await requestJson<{ ok: boolean; smtpSummary?: string | null }>(
				`/api/domains/${domain.id}/sending`,
				"PATCH",
				{ smtp: { mode: "gmail", gmailAddress, gmailAppPassword } },
			);
			setSmtpSummary(data.smtpSummary ?? null);
			setSmtpSource("domain");
			setGmailAppPassword("");
			setSmtpStatus("Gmail SMTP verified and saved for this domain.");
			setReload((v) => v + 1);
		} catch (err) {
			setSmtpStatus(err instanceof Error ? err.message : "Failed to verify Gmail SMTP");
		} finally {
			setSmtpBusy(false);
		}
	}

	async function testDomainSmtp() {
		setSmtpBusy(true);
		setSmtpStatus("");
		try {
			const data = await requestJson<{ ok: boolean; message?: string }>(
				`/api/domains/${domain.id}/sending`,
				"PATCH",
				{ verifyOnly: true },
			);
			setSmtpStatus(data.message ?? "SMTP connection verified.");
		} catch (err) {
			setSmtpStatus(err instanceof Error ? err.message : "SMTP test failed");
		} finally {
			setSmtpBusy(false);
		}
	}

	async function clearDomainSmtp() {
		setSmtpBusy(true);
		setSmtpStatus("");
		try {
			await requestJson(`/api/domains/${domain.id}/sending`, "PATCH", { clearSmtp: true });
			setSmtpStatus("Cleared domain-specific SMTP; using global default if configured.");
			setReload((v) => v + 1);
		} catch (err) {
			setSmtpStatus(err instanceof Error ? err.message : "Failed to clear domain SMTP");
		} finally {
			setSmtpBusy(false);
		}
	}

	// true/false when we know whether the option is set up, null when we cannot tell.
	const okFor = (option: Option): boolean | null =>
		option === "cloudflare" ? cloudflareOk
		: option === "resend" ? (resendStatus === null ? null : resendStatus === "verified")
		: (sesStatus === null ? null : sesStatus === "verified");

	const selected = OPTIONS.find((option) => option.id === domain.sendingProvider)?.id;
	// The default choice is named for this installation, and offered only where it works or is already chosen.
	const choices = OPTIONS
		.filter((option) => option.id !== "cloudflare" || selected === "cloudflare" || canSendByDefault(platform))
		.map((option) => (option.id === "cloudflare" ? { ...option, ...defaultSendingCopy(platform) } : option));

	return (
		<ProviderSection<Option>
			title={t("domains.sendingEmail")}
			hint={selected ? t("domains.sendingChoose") : t("domains.sendingNoneSelected")}
			ok={selected ? okFor(selected) : null}
			value={domain.sendingProvider}
			options={choices.map((option) => ({ id: option.id, title: t(option.titleKey), description: t(option.descriptionKey) }))}
			disabled={busy}
			onChange={(provider) => onChange?.(provider)}
			error={message || error}
			key={domain.id}
			storageKey={`${domain.id}:sending`}
			cleanups={OPTIONS.filter((option) => option.id !== selected && present[option.id]).map((option) => ({
				title: t(option.titleKey),
				busy: removing === option.id,
				disabled: removing !== null,
				onClick: () => void cleanUp(option.id, t(option.titleKey)),
			}))}
		>
			{selected === "cloudflare" ? (
				<div className="space-y-4">
					{cloudflareConfig}
					{platform.mailer === "smtp" && (
						<div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<div>
									<p className="text-sm font-medium text-neutral-900">Gmail SMTP for {domain.hostname}</p>
									<p className="text-xs text-neutral-500">
										{smtpSummary
											? `Active: ${smtpSummary} (${smtpSource === "domain" ? "this domain" : "global default"})`
											: "No SMTP set yet — enter a Gmail address and App Password below."}
									</p>
								</div>
								{smtpSummary && (
									<div className="flex gap-2">
										<Button type="button" size="sm" variant="outline" disabled={smtpBusy} onClick={() => void testDomainSmtp()}>
											Test SMTP
										</Button>
										{smtpSource === "domain" && (
											<Button type="button" size="sm" variant="outline" disabled={smtpBusy} onClick={() => void clearDomainSmtp()}>
												Use Global
											</Button>
										)}
									</div>
								)}
							</div>
							<form onSubmit={saveDomainGmail} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
								<div className="space-y-1">
									<Label htmlFor={`gmail-addr-${domain.id}`} className="text-xs">Gmail Address</Label>
									<Input id={`gmail-addr-${domain.id}`} type="email" placeholder="you@gmail.com" value={gmailAddress} onChange={(e) => setGmailAddress(e.target.value)} className="bg-white" required />
								</div>
								<div className="space-y-1">
									<Label htmlFor={`gmail-pass-${domain.id}`} className="text-xs">Google App Password</Label>
									<Input id={`gmail-pass-${domain.id}`} type="password" placeholder="xxxx xxxx xxxx xxxx" value={gmailAppPassword} onChange={(e) => setGmailAppPassword(e.target.value)} className="bg-white" required />
								</div>
								<Button type="submit" size="sm" disabled={smtpBusy}>{smtpBusy ? "Testing..." : "Save & Test"}</Button>
							</form>
							{smtpStatus && <p role="status" className="text-xs text-neutral-700">{smtpStatus}</p>}
							<p className="text-xs text-neutral-500">
								Tip: Verify your @{domain.hostname} address under Gmail &rarr; &ldquo;Send mail as&rdquo; and include <code>include:_spf.google.com</code> in your {domain.hostname} SPF TXT record.
							</p>
						</div>
					)}
				</div>
			)
				: selected === "resend" ? <ResendDomainSection key={domain.id} domainId={domain.id} hostname={domain.hostname} onStatus={setResendStatus} />
				: selected === "ses" ? <SesSendingConfig key={domain.id} domainId={domain.id} hostname={domain.hostname} onStatus={setSesStatus} />
				: null}
		</ProviderSection>
	);
}

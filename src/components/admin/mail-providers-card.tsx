"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type ProviderStatus = {
	smtp: { configured: boolean; source: "database" | "environment" | null; summary: string | null };
	cloudflare: {
		configured: boolean;
		source: "database" | "environment" | null;
		accountId: string | null;
		workerName: string;
		relaySecretConfigured: boolean;
		relaySecretSource: "database" | "environment" | null;
	};
	resend: { configured: boolean; source: string | null };
	aws: { configured: boolean; source: string | null; region: string | null };
	generatedSecret?: string;
};

export function MailProvidersCard() {
	const [status, setStatus] = useState<ProviderStatus | null>(null);
	const [smtpMode, setSmtpMode] = useState<"gmail" | "custom" | "url">("gmail");
	const [gmailAddress, setGmailAddress] = useState("");
	const [gmailAppPassword, setGmailAppPassword] = useState("");
	const [smtpHost, setSmtpHost] = useState("");
	const [smtpPort, setSmtpPort] = useState(465);
	const [smtpSecure, setSmtpSecure] = useState(true);
	const [smtpUser, setSmtpUser] = useState("");
	const [smtpPass, setSmtpPass] = useState("");
	const [smtpUrl, setSmtpUrl] = useState("");
	const [smtpMessage, setSmtpMessage] = useState("");
	const [smtpBusy, setSmtpBusy] = useState(false);

	const [cfAccountId, setCfAccountId] = useState("");
	const [cfToken, setCfToken] = useState("");
	const [cfWorkerName, setCfWorkerName] = useState("mailflare-email-relay");
	const [inboundSecret, setInboundSecret] = useState("");
	const [cfMessage, setCfMessage] = useState("");
	const [cfBusy, setCfBusy] = useState(false);

	async function load() {
		const res = await authFetch("/api/admin/providers", { cache: "no-store" });
		if (!res.ok) return;
		const data = (await res.json()) as ProviderStatus;
		setStatus(data);
		if (data.cloudflare.accountId) setCfAccountId(data.cloudflare.accountId);
		if (data.cloudflare.workerName) setCfWorkerName(data.cloudflare.workerName);
	}

	useEffect(() => {
		void load();
	}, []);

	async function saveSmtp(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSmtpBusy(true);
		setSmtpMessage("");
		try {
			const res = await authFetch("/api/admin/providers", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					smtp: {
						mode: smtpMode,
						gmailAddress,
						gmailAppPassword,
						host: smtpHost,
						port: smtpPort,
						secure: smtpSecure,
						username: smtpUser,
						password: smtpPass,
						smtpUrl,
					},
				}),
			});
			const data = (await res.json()) as ProviderStatus & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to save SMTP settings");
			setStatus(data);
			setGmailAppPassword("");
			setSmtpPass("");
			setSmtpUrl("");
			setSmtpMessage("SMTP settings saved. Select SMTP/Cloudflare as the sending provider on Domains if not already active.");
		} catch (error) {
			setSmtpMessage(error instanceof Error ? error.message : "Failed to save SMTP settings");
		} finally {
			setSmtpBusy(false);
		}
	}

	async function testSmtp() {
		setSmtpBusy(true);
		setSmtpMessage("");
		try {
			const res = await authFetch("/api/admin/providers", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "test-smtp" }),
			});
			const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
			if (!res.ok) throw new Error(data.error ?? "SMTP test failed");
			setSmtpMessage(data.message ?? "SMTP connection verified");
		} catch (error) {
			setSmtpMessage(error instanceof Error ? error.message : "SMTP test failed");
		} finally {
			setSmtpBusy(false);
		}
	}

	async function clearSmtp() {
		setSmtpBusy(true);
		setSmtpMessage("");
		try {
			const res = await authFetch("/api/admin/providers", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ clearSmtp: true }),
			});
			const data = (await res.json()) as ProviderStatus & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to clear SMTP settings");
			setStatus(data);
			setSmtpMessage("Cleared database SMTP override.");
		} catch (error) {
			setSmtpMessage(error instanceof Error ? error.message : "Failed to clear SMTP settings");
		} finally {
			setSmtpBusy(false);
		}
	}

	async function saveCloudflare(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setCfBusy(true);
		setCfMessage("");
		try {
			const res = await authFetch("/api/admin/providers", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					cfAccountId,
					cfToken: cfToken || undefined,
					cfEmailWorkerName: cfWorkerName,
					inboundWebhookSecret: inboundSecret || undefined,
				}),
			});
			const data = (await res.json()) as ProviderStatus & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to save Cloudflare settings");
			setStatus(data);
			setCfToken("");
			setInboundSecret("");
			setCfMessage("Cloudflare & inbound relay settings saved.");
		} catch (error) {
			setCfMessage(error instanceof Error ? error.message : "Failed to save Cloudflare settings");
		} finally {
			setCfBusy(false);
		}
	}

	async function generateRelaySecret() {
		setCfBusy(true);
		setCfMessage("");
		try {
			const res = await authFetch("/api/admin/providers", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ generateInboundSecret: true }),
			});
			const data = (await res.json()) as ProviderStatus & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to generate secret");
			setStatus(data);
			setCfMessage(data.generatedSecret ? `Generated new INBOUND_WEBHOOK_SECRET (copy for Worker): ${data.generatedSecret}` : "Generated new inbound secret.");
		} catch (error) {
			setCfMessage(error instanceof Error ? error.message : "Failed to generate secret");
		} finally {
			setCfBusy(false);
		}
	}

	async function testCloudflare() {
		setCfBusy(true);
		setCfMessage("");
		try {
			const res = await authFetch("/api/admin/providers", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "test-cloudflare" }),
			});
			const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
			if (!res.ok) throw new Error(data.error ?? "Cloudflare verification failed");
			setCfMessage(data.message ?? "Cloudflare token verified");
		} catch (error) {
			setCfMessage(error instanceof Error ? error.message : "Cloudflare verification failed");
		} finally {
			setCfBusy(false);
		}
	}

	return (
		<div id="mail-providers" className="space-y-6">
			<Card className="rounded-3xl border-0 bg-white p-6">
				<CardHeader className="py-0">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<CardTitle>Outbound SMTP (Gmail &amp; Custom SMTP)</CardTitle>
							<CardDescription>
								Configure Gmail App Password or any SMTP relay directly from the UI without editing environment variables.
							</CardDescription>
						</div>
						<Badge variant={status?.smtp.configured ? "default" : "secondary"}>
							{status?.smtp.configured ? `${status.smtp.summary ?? "Configured"} (${status.smtp.source})` : "Not configured"}
						</Badge>
					</div>
				</CardHeader>
				<CardContent className="pt-6">
					<div className="mb-4 flex flex-wrap gap-2">
						<Button type="button" size="sm" variant={smtpMode === "gmail" ? "default" : "outline"} onClick={() => setSmtpMode("gmail")}>
							Gmail SMTP
						</Button>
						<Button type="button" size="sm" variant={smtpMode === "custom" ? "default" : "outline"} onClick={() => setSmtpMode("custom")}>
							Custom SMTP Host
						</Button>
						<Button type="button" size="sm" variant={smtpMode === "url" ? "default" : "outline"} onClick={() => setSmtpMode("url")}>
							SMTP URL
						</Button>
					</div>
					<form onSubmit={saveSmtp} className="space-y-4">
						{smtpMode === "gmail" && (
							<div className="grid gap-4 md:grid-cols-2">
								<div className="space-y-2">
									<Label htmlFor="gmail-address">Gmail Address</Label>
									<Input id="gmail-address" type="email" placeholder="you@gmail.com" value={gmailAddress} onChange={(e) => setGmailAddress(e.target.value)} required />
								</div>
								<div className="space-y-2">
									<Label htmlFor="gmail-app-password">Google App Password</Label>
									<Input id="gmail-app-password" type="password" placeholder="xxxx xxxx xxxx xxxx" value={gmailAppPassword} onChange={(e) => setGmailAppPassword(e.target.value)} required />
								</div>
							</div>
						)}
						{smtpMode === "custom" && (
							<div className="grid gap-4 md:grid-cols-2">
								<div className="space-y-2">
									<Label htmlFor="smtp-host">SMTP Host</Label>
									<Input id="smtp-host" placeholder="smtp.example.com" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} required />
								</div>
								<div className="space-y-2">
									<Label htmlFor="smtp-port">Port</Label>
									<Input id="smtp-port" type="number" min={1} max={65535} value={smtpPort} onChange={(e) => setSmtpPort(Number(e.target.value))} required />
								</div>
								<div className="space-y-2">
									<Label htmlFor="smtp-user">Username</Label>
									<Input id="smtp-user" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} />
								</div>
								<div className="space-y-2">
									<Label htmlFor="smtp-pass">Password</Label>
									<Input id="smtp-pass" type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)} />
								</div>
								<div className="flex items-center gap-3 md:col-span-2">
									<Switch id="smtp-secure" checked={smtpSecure} onCheckedChange={(v) => { setSmtpSecure(v); setSmtpPort(v ? 465 : 587); }} />
									<Label htmlFor="smtp-secure">Use implicit TLS (smtps / port 465)</Label>
								</div>
							</div>
						)}
						{smtpMode === "url" && (
							<div className="space-y-2">
								<Label htmlFor="smtp-url">SMTP Connection URL</Label>
								<Input id="smtp-url" type="password" placeholder="smtps://user%40gmail.com:app-password@smtp.gmail.com:465" value={smtpUrl} onChange={(e) => setSmtpUrl(e.target.value)} required />
							</div>
						)}
						{smtpMessage && <p role="status" className="text-sm text-neutral-700 break-all">{smtpMessage}</p>}
						<div className="flex flex-wrap gap-2">
							<Button type="submit" disabled={smtpBusy}>{smtpBusy ? "Saving..." : "Save SMTP"}</Button>
							<Button type="button" variant="outline" disabled={smtpBusy || !status?.smtp.configured} onClick={() => void testSmtp()}>
								Test SMTP Connection
							</Button>
							{status?.smtp.source === "database" && (
								<Button type="button" variant="outline" disabled={smtpBusy} onClick={() => void clearSmtp()}>
									Clear DB SMTP
								</Button>
							)}
						</div>
					</form>
				</CardContent>
			</Card>

			<Card className="rounded-3xl border-0 bg-white p-6">
				<CardHeader className="py-0">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<CardTitle>Cloudflare DNS, Email Routing &amp; Inbound Relay</CardTitle>
							<CardDescription>
								Add your Cloudflare Account ID &amp; API Token so adding domains in Mailflare manages DNS, Email Routing rules, and Email Sending automatically.
							</CardDescription>
						</div>
						<Badge variant={status?.cloudflare.configured ? "default" : "secondary"}>
							{status?.cloudflare.configured ? `Cloudflare Connected (${status.cloudflare.source})` : "Manual DNS"}
						</Badge>
					</div>
				</CardHeader>
				<CardContent className="pt-6">
					<form onSubmit={saveCloudflare} className="space-y-4">
						<div className="grid gap-4 md:grid-cols-2">
							<div className="space-y-2">
								<Label htmlFor="cf-account-id">Cloudflare Account ID</Label>
								<Input id="cf-account-id" placeholder="32-char hex account ID" value={cfAccountId} onChange={(e) => setCfAccountId(e.target.value)} />
							</div>
							<div className="space-y-2">
								<Label htmlFor="cf-token">Cloudflare API Token (leave blank to keep existing)</Label>
								<Input id="cf-token" type="password" placeholder="Zone:Read, DNS:Edit, Email Routing:Edit, Email Sending:Edit" value={cfToken} onChange={(e) => setCfToken(e.target.value)} />
							</div>
							<div className="space-y-2">
								<Label htmlFor="cf-worker-name">Email Relay Worker Name</Label>
								<Input id="cf-worker-name" placeholder="mailflare-email-relay" value={cfWorkerName} onChange={(e) => setCfWorkerName(e.target.value)} />
							</div>
							<div className="space-y-2">
								<Label htmlFor="inbound-secret">
									Inbound Webhook Secret {status?.cloudflare.relaySecretConfigured ? `(${status.cloudflare.relaySecretSource})` : "(not set)"}
								</Label>
								<Input id="inbound-secret" type="password" placeholder="Leave blank to keep existing" value={inboundSecret} onChange={(e) => setInboundSecret(e.target.value)} />
							</div>
						</div>
						{cfMessage && <p role="status" className="text-sm text-neutral-700 break-all">{cfMessage}</p>}
						<div className="flex flex-wrap gap-2">
							<Button type="submit" disabled={cfBusy}>{cfBusy ? "Saving..." : "Save Cloudflare Settings"}</Button>
							<Button type="button" variant="outline" disabled={cfBusy || !status?.cloudflare.configured} onClick={() => void testCloudflare()}>
								Verify Cloudflare Token
							</Button>
							<Button type="button" variant="outline" disabled={cfBusy} onClick={() => void generateRelaySecret()}>
								Generate Relay Secret
							</Button>
						</div>
					</form>
					<div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-neutral-50 p-4 text-sm text-neutral-700">
						<div>
							<p className="font-medium text-neutral-900">Per-domain providers (Resend &amp; Amazon SES)</p>
							<p className="text-neutral-600">
								Resend: {status?.resend.configured ? `Configured (${status.resend.source})` : "Not set"} · Amazon SES:{" "}
								{status?.aws.configured ? `Configured (${status.aws.region}, ${status.aws.source})` : "Not set"}
							</p>
						</div>
						<Button asChild variant="outline" size="sm">
							<Link href="/domains">Manage Domains &amp; Keys</Link>
						</Button>
					</div>
				</CardContent>
			</Card>
		</div>
	);
}

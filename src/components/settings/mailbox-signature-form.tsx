"use client";

import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { isHtmlSignature } from "@/components/compose/rich-text-utils";
import { EmailHtmlRenderer } from "@/components/messages/email-html-renderer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { createSignatureId, resolveMailboxSignatures } from "@/lib/mailboxes/signatures";
import type { MailboxSignature } from "@/lib/mailboxes/signatures";
import { updateMailboxSignature } from "./utils";

function signatureStateFromMailbox(mailbox: ReturnType<typeof useSelectedMailbox>["selectedMailbox"]) {
	const resolved = resolveMailboxSignatures(mailbox ?? {});
	return {
		signatures: resolved.signatures,
		defaultSignatureId: resolved.defaultSignatureId,
		activeId: resolved.defaultSignatureId ?? resolved.signatures[0]?.id ?? null,
	};
}

export function MailboxSignatureForm() {
	const { t } = useLanguage();
	const { selectedMailbox, setSelectedMailbox, isLoading } = useSelectedMailbox();
	const initial = signatureStateFromMailbox(selectedMailbox);
	const [signatures, setSignatures] = useState<MailboxSignature[]>(initial.signatures);
	const [defaultSignatureId, setDefaultSignatureId] = useState<string | null>(initial.defaultSignatureId);
	const [activeId, setActiveId] = useState<string | null>(initial.activeId);
	const [status, setStatus] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [syncedKey, setSyncedKey] = useState(
		`${selectedMailbox?.id ?? ""}:${JSON.stringify(selectedMailbox?.signatures ?? selectedMailbox?.signature ?? "")}:${selectedMailbox?.defaultSignatureId ?? ""}`,
	);

	const nextSyncKey = `${selectedMailbox?.id ?? ""}:${JSON.stringify(selectedMailbox?.signatures ?? selectedMailbox?.signature ?? "")}:${selectedMailbox?.defaultSignatureId ?? ""}`;
	if (syncedKey !== nextSyncKey) {
		const next = signatureStateFromMailbox(selectedMailbox);
		setSyncedKey(nextSyncKey);
		setSignatures(next.signatures);
		setDefaultSignatureId(next.defaultSignatureId);
		setActiveId(next.activeId);
		setStatus(null);
	}

	const activeSignature = signatures.find((item) => item.id === activeId) ?? signatures[0] ?? null;

	function addSignature() {
		if (signatures.length >= 20) return;
		const item: MailboxSignature = {
			id: createSignatureId(),
			name: signatures.length === 0 ? "Default" : `Signature ${signatures.length + 1}`,
			content: "",
		};
		const nextList = [...signatures, item];
		setSignatures(nextList);
		setActiveId(item.id);
		if (signatures.length === 0) setDefaultSignatureId(item.id);
		setStatus(null);
	}

	function updateActive(patch: Partial<Pick<MailboxSignature, "name" | "content">>) {
		if (!activeSignature) return;
		setSignatures((current) => current.map((item) => (item.id === activeSignature.id ? { ...item, ...patch } : item)));
		setStatus(null);
	}

	function removeSignature(id: string) {
		const nextList = signatures.filter((item) => item.id !== id);
		setSignatures(nextList);
		if (defaultSignatureId === id) {
			setDefaultSignatureId(nextList[0]?.id ?? null);
		}
		if (activeId === id || activeSignature?.id === id) {
			setActiveId(nextList[0]?.id ?? null);
		}
		setStatus(null);
	}

	async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!selectedMailbox) return;
		setSaving(true);
		setStatus(null);
		try {
			const cleaned = signatures
				.map((item, index) => ({
					id: item.id,
					name: item.name.trim() || `Signature ${index + 1}`,
					content: item.content.trim(),
				}))
				.filter((item) => item.content.length > 0 || signatures.length > 1);
			const nextDefault = defaultSignatureId && cleaned.some((item) => item.id === defaultSignatureId)
				? defaultSignatureId
				: null;
			const saved = await updateMailboxSignature(selectedMailbox.id, {
				signatures: cleaned,
				defaultSignatureId: nextDefault,
			});
			setSignatures(saved.signatures);
			setDefaultSignatureId(saved.defaultSignatureId);
			setActiveId((prev) =>
				prev && saved.signatures.some((item) => item.id === prev)
					? prev
					: saved.defaultSignatureId ?? saved.signatures[0]?.id ?? null,
			);
			setSelectedMailbox({
				...selectedMailbox,
				signature: saved.signature,
				signatures: saved.signatures,
				defaultSignatureId: saved.defaultSignatureId,
			});
			setStatus(t("common.saved"));
		} catch (error) {
			setStatus(error instanceof Error ? error.message : t("settings.signature.failed"));
		} finally {
			setSaving(false);
		}
	}

	if (!isLoading && !selectedMailbox) return <p className="text-sm text-neutral-500">{t("settings.signature.selectInbox")}</p>;
	if (isLoading || !selectedMailbox) {
		return (
			<div className="space-y-4">
				<div className="space-y-2">
					<Skeleton className="h-4 w-56" />
					<Skeleton className="h-36 w-full" />
					<p className="text-xs leading-5 text-neutral-500">{t("settings.signature.hint")}</p>
				</div>
				<Button type="button" disabled>{t("settings.signature.save")}</Button>
			</div>
		);
	}

	const address = `${selectedMailbox.localPart}@${selectedMailbox.hostname}`;
	const canManage = selectedMailbox.permission === "full_access";

	return (
		<form onSubmit={onSubmit} className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Label htmlFor="mailboxSignature">{t("settings.signature.for", { address })}</Label>
				{canManage && (
					<Button
						type="button"
						variant="secondary"
						size="sm"
						onClick={addSignature}
						disabled={saving || signatures.length >= 20}
					>
						<Plus className="h-4 w-4" />
						Add signature
					</Button>
				)}
			</div>

			{signatures.length === 0 ? (
				<div className="rounded-lg border border-dashed border-neutral-200 px-4 py-6 text-center text-sm text-neutral-500">
					No signatures configured for {address}. Click &ldquo;Add signature&rdquo; to create one.
				</div>
			) : (
				<>
					<div className="flex flex-wrap gap-2">
						{signatures.map((item) => {
							const selected = item.id === activeSignature?.id;
							const isDefault = item.id === defaultSignatureId;
							return (
								<button
									key={item.id}
									type="button"
									onClick={() => setActiveId(item.id)}
									className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
										selected
											? "border-neutral-900 bg-neutral-900 text-white"
											: "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
									}`}
								>
									<span>{item.name || "Untitled"}</span>
									{isDefault && (
										<span className={`rounded px-1.5 py-0.5 text-[10px] ${selected ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-600"}`}>
											Default
										</span>
									)}
								</button>
							);
						})}
					</div>

					{activeSignature && (
						<div className="space-y-3 rounded-lg border border-neutral-200 p-4">
							<div className="flex flex-wrap items-end justify-between gap-3">
								<div className="min-w-[12rem] flex-1 space-y-1.5">
									<Label htmlFor="mailboxSignatureName">Signature name</Label>
									<Input
										id="mailboxSignatureName"
										value={activeSignature.name}
										onChange={(event) => updateActive({ name: event.target.value })}
										placeholder="e.g. Work, Formal, Short"
										disabled={!canManage || saving}
									/>
								</div>
								{canManage && (
									<div className="flex items-center gap-2">
										<Button
											type="button"
											variant="secondary"
											size="sm"
											disabled={saving}
											onClick={() =>
												setDefaultSignatureId(defaultSignatureId === activeSignature.id ? null : activeSignature.id)
											}
										>
											{defaultSignatureId === activeSignature.id ? "Default (click to clear)" : "Set as default"}
										</Button>
										<Button
											type="button"
											variant="secondary"
											size="sm"
											disabled={saving}
											onClick={() => removeSignature(activeSignature.id)}
											aria-label="Delete signature"
										>
											<Trash2 className="h-4 w-4 text-red-600" />
										</Button>
									</div>
								)}
							</div>

							<div className="space-y-2">
								<Label htmlFor="mailboxSignature">Signature content (Plain text or HTML)</Label>
								<Textarea
									id="mailboxSignature"
									value={activeSignature.content}
									onChange={(event) => updateActive({ content: event.target.value })}
									placeholder={t("settings.signature.placeholder")}
									rows={6}
									disabled={!canManage || saving}
								/>
								<p className="text-xs leading-5 text-neutral-500">
									{t("settings.signature.hint")}
								</p>
							</div>

							{isHtmlSignature(activeSignature.content) && (
								<div className="space-y-2">
									<p className="text-xs font-medium text-neutral-500">{t("settings.signature.preview")}</p>
									<EmailHtmlRenderer
										className="rounded-md border border-neutral-200 bg-white p-4 text-sm text-neutral-900"
										html={activeSignature.content}
										autoAllowRemote
										proxyRemote={false}
									/>
								</div>
							)}
						</div>
					)}
				</>
			)}

			<div className="flex items-center gap-3">
				<Button type="submit" disabled={!canManage || saving}>
					{saving ? t("common.saving") : t("settings.signature.save")}
				</Button>
				{!canManage && <p className="text-sm text-neutral-500">{t("settings.signature.needFullAccess")}</p>}
				{status && <p className="text-sm text-neutral-600">{status}</p>}
			</div>
		</form>
	);
}

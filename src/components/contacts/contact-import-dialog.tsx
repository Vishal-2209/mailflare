"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { TakeoutContactsCard } from "@/components/settings/takeout-contacts-card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { scanTakeoutData } from "@/lib/import/takeout-data-utils";
import type { TakeoutScan } from "@/lib/import/takeout-data-types";
import { isZipSupported } from "@/lib/import/zip-utils";

export function ContactImportDialog({
	open,
	onOpenChange,
	onImported,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onImported: () => void;
}) {
	const { t } = useLanguage();
	const [scan, setScan] = useState<TakeoutScan | null>(null);
	const [scanning, setScanning] = useState(false);
	const [scanId, setScanId] = useState(0);
	const [error, setError] = useState<string | null>(null);

	async function onFiles(files: File[]) {
		setScan(null);
		setError(null);
		if (files.length === 0) return;
		if (!isZipSupported() && files.some((file) => /\.zip$/i.test(file.name))) {
			setError(t("importPage.takeoutDataUnsupported"));
			return;
		}
		setScanning(true);
		try {
			setScan(await scanTakeoutData(files));
			setScanId((id) => id + 1);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : String(caught));
		} finally {
			setScanning(false);
		}
	}

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) {
					setScan(null);
					setError(null);
				}
				onOpenChange(next);
			}}
		>
			<DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Import contacts</DialogTitle>
					<DialogDescription>
						Supports every Google Contacts export format: Google CSV (.csv), Outlook CSV (.csv), vCard (.vcf), or Google Takeout (.zip).
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor="contacts-import-files">Choose contact file(s)</Label>
						<Input
							id="contacts-import-files"
							type="file"
							accept=".csv,.vcf,.zip,text/csv,text/vcard,application/zip"
							multiple
							onChange={(event) => void onFiles(Array.from(event.target.files ?? []))}
							className="block w-full rounded-md border border-neutral-200 bg-white px-3 py-1 text-sm shadow-sm shadow-neutral-200/50 file:mr-3 file:rounded-md file:border-0 file:bg-neutral-100 file:px-3 file:py-1.5 file:text-sm file:font-medium"
						/>
					</div>
					{scanning && <p className="text-xs text-neutral-500">{t("importPage.preparing")}</p>}
					{scan && scan.contacts.length > 0 && (
						<TakeoutContactsCard key={`contacts-${scanId}`} sources={scan.contacts} onImported={onImported} />
					)}
					{scan && scan.contacts.length === 0 && (
						<p className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
							No contact entries found in the selected file(s). Please choose a .csv (Google CSV or Outlook CSV), .vcf (vCard), or Google Takeout .zip file with at least a name and e-mail column.
						</p>
					)}
					{error && <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
				</div>
			</DialogContent>
		</Dialog>
	);
}

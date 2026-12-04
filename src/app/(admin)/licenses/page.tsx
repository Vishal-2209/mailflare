import { CheckCircle2 } from "@/components/icons";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function LicensesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-medium text-neutral-900">Self-Hosted Instance</h1>
        <p className="mt-2 text-sm text-neutral-500">
          All features are enabled for this self-hosted Mailflare deployment.
        </p>
      </div>
      <Card className="rounded-3xl border-0 bg-white p-6">
        <CardHeader className="py-0">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 text-green-700">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>All Features Unlocked</CardTitle>
              <CardDescription>
                Unlimited accounts, custom branding, shared mailboxes, and email forwarding are active.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4 text-sm text-neutral-600">
          Pricing plans and license checks are disabled on this self-hosted instance.
        </CardContent>
      </Card>
    </div>
  );
}

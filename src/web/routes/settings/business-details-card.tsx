import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, StoreIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, readApiError, settingsQueryKeys } from "@/lib/api";
import { MaintenanceError } from "@/lib/maintenance";
import { useBusinessSettings } from "@/lib/use-business-settings";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { businessSettingsSchema } from "../../../shared/settings";
import type { BusinessSettings } from "../../../shared/settings";

interface BusinessDetailsFormProps {
  initialValues: BusinessSettings;
  savedNotice: boolean;
  onDirty: () => void;
  onSaved: () => void;
}

const BusinessDetailsForm = ({
  initialValues,
  savedNotice,
  onDirty,
  onSaved,
}: BusinessDetailsFormProps) => {
  const queryClient = useQueryClient();

  const [form, setForm] = useState<BusinessSettings>(initialValues);
  const [formError, setFormError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: async (values: BusinessSettings) => {
      const response = await api.api.settings.$put({ json: values });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Failed to save business details")
        );
      }

      return await response.json();
    },
    onSuccess: (data) => {
      setFormError(null);
      setForm(data.settings);
      onSaved();
      queryClient.setQueryData(settingsQueryKeys.business, data.settings);
    },
    onError: (error) => {
      if (error instanceof MaintenanceError) {
        return;
      }

      onDirty();
      setFormError(
        error instanceof Error
          ? error.message
          : "Failed to save business details"
      );
    },
  });

  const handleSubmit = (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    onDirty();

    const parsed = businessSettingsSchema.safeParse(form);

    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? "Please check the entered details"
      );

      return;
    }

    setFormError(null);
    saveMutation.mutate(parsed.data);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {formError === null ? null : <ErrorBanner message={formError} />}

      {savedNotice ? (
        <output className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-sm text-emerald-950 dark:text-emerald-200">
          <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>Business details saved.</span>
        </output>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="settings-business-name">Business name</Label>
          <Input
            id="settings-business-name"
            value={form.businessName}
            maxLength={120}
            required
            disabled={saveMutation.isPending}
            onChange={(event) => {
              onDirty();
              setForm((prev) => ({
                ...prev,
                businessName: event.target.value,
              }));
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-business-phone">Business phone</Label>
          <Input
            id="settings-business-phone"
            type="tel"
            value={form.businessPhone}
            maxLength={40}
            disabled={saveMutation.isPending}
            placeholder="Optional phone shown on packing slips"
            onChange={(event) => {
              onDirty();
              setForm((prev) => ({
                ...prev,
                businessPhone: event.target.value,
              }));
            }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="settings-payment-details">
          Payment details (optional)
        </Label>
        <Input
          id="settings-payment-details"
          value={form.paymentDetails}
          maxLength={200}
          disabled={saveMutation.isPending}
          placeholder="e.g. UPI: name@bank"
          onChange={(event) => {
            onDirty();
            setForm((prev) => ({
              ...prev,
              paymentDetails: event.target.value,
            }));
          }}
        />
        <p className="text-muted-foreground text-xs">
          Included in WhatsApp summaries when set.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="settings-whatsapp-header">
            WhatsApp header line (optional)
          </Label>
          <Input
            id="settings-whatsapp-header"
            value={form.whatsappHeader}
            maxLength={200}
            disabled={saveMutation.isPending}
            placeholder="Leave blank to use business name"
            onChange={(event) => {
              onDirty();
              setForm((prev) => ({
                ...prev,
                whatsappHeader: event.target.value,
              }));
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-whatsapp-footer">WhatsApp footer line</Label>
          <Input
            id="settings-whatsapp-footer"
            value={form.whatsappFooter}
            maxLength={200}
            disabled={saveMutation.isPending}
            placeholder="Thank you!"
            onChange={(event) => {
              onDirty();
              setForm((prev) => ({
                ...prev,
                whatsappFooter: event.target.value,
              }));
            }}
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={saveMutation.isPending}>
          {saveMutation.isPending ? "Saving…" : "Save details"}
        </Button>
      </div>
    </form>
  );
};

export const BusinessDetailsCard = () => {
  const { data, isPending, isError, error } = useBusinessSettings();
  const [savedNotice, setSavedNotice] = useState(false);

  let loadError: string | null = null;

  if (isError && !(error instanceof MaintenanceError)) {
    loadError =
      error instanceof Error
        ? error.message
        : "Failed to load business details";
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <StoreIcon className="size-4 shrink-0" />
          Business details
        </CardTitle>
        <CardDescription>
          Shown on packing slips and WhatsApp order summaries.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loadError === null ? null : <ErrorBanner message={loadError} />}
        {isPending ? (
          <p className="text-muted-foreground py-4 text-sm">
            Loading business details…
          </p>
        ) : null}
        {!isPending && data !== undefined ? (
          <BusinessDetailsForm
            key={JSON.stringify(data)}
            initialValues={data}
            savedNotice={savedNotice}
            onDirty={() => {
              setSavedNotice(false);
            }}
            onSaved={() => {
              setSavedNotice(true);
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  );
};

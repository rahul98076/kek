import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  api,
  customerQueryKeys,
  orderQueryKeys,
  prepQueryKeys,
  readApiError,
  reportQueryKeys,
} from "@/lib/api";
import { ErrorBanner } from "@/routes/menu/form-controls";

interface EditableCustomer {
  id: number;
  name: string;
  phone: string | null;
  altPhone: string | null;
  address: string | null;
  notes: string | null;
}

interface CustomerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: EditableCustomer | null;
  onSaved?: (customerId: number) => void;
}

export const CustomerDialog = ({
  open,
  onOpenChange,
  customer,
  onSaved,
}: CustomerDialogProps) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [altPhone, setAltPhone] = useState(customer?.altPhone ?? "");
  const [address, setAddress] = useState(customer?.address ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        phone: phone.trim() || null,
        altPhone: altPhone.trim() || null,
        address: address.trim() || null,
        notes: notes.trim() || null,
      };

      if (customer === null) {
        const res = await api.api.customers.$post({ json: payload });

        if (!res.ok) {
          throw new Error(await readApiError(res, "Could not create customer"));
        }

        const data = await res.json();

        return data.customer.id;
      }

      const patchPayload: Record<string, string | null> = {};
      const nextName = name.trim();
      const nextPhone = phone.trim() || null;
      const nextAltPhone = altPhone.trim() || null;
      const nextAddress = address.trim() || null;
      const nextNotes = notes.trim() || null;

      if (nextName !== customer.name) {
        patchPayload.name = nextName;
      }

      if (nextPhone !== customer.phone) {
        patchPayload.phone = nextPhone;
      }

      if (nextAltPhone !== customer.altPhone) {
        patchPayload.altPhone = nextAltPhone;
      }

      if (nextAddress !== customer.address) {
        patchPayload.address = nextAddress;
      }

      if (nextNotes !== customer.notes) {
        patchPayload.notes = nextNotes;
      }

      const res = await api.api.customers[":id"].$patch({
        param: { id: String(customer.id) },
        json: patchPayload,
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not update customer"));
      }

      const data = await res.json();

      return data.customer.id;
    },
    onSuccess: async (savedId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: customerQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: orderQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
      ]);
      onOpenChange(false);
      onSaved?.(savedId);
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save customer"
      );
    },
  });

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (name.trim().length === 0) {
      setErrorMessage("Name is required");

      return;
    }

    setErrorMessage(null);
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {customer === null ? "Add customer" : "Edit customer"}
          </DialogTitle>
          <DialogDescription>
            Phone numbers are stored as the last 10 digits for duplicate
            matching.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBanner message={errorMessage} />

          <div className="space-y-1.5">
            <Label htmlFor="customer-name">Name</Label>
            <Input
              id="customer-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              required
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="customer-phone">Phone</Label>
              <Input
                id="customer-phone"
                type="tel"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                }}
                placeholder="10-digit mobile"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="customer-alt-phone">Alternate phone</Label>
              <Input
                id="customer-alt-phone"
                type="tel"
                value={altPhone}
                onChange={(event) => {
                  setAltPhone(event.target.value);
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customer-address">Address</Label>
            <Textarea
              id="customer-address"
              rows={2}
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customer-notes">Notes</Label>
            <Textarea
              id="customer-notes"
              rows={2}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
              }}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Save customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

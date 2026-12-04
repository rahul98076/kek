import { UserPlusIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CustomerListItem } from "@/lib/api";

import { extractPhoneSearchDigits } from "../../../shared/order-logic";
import type { DraftNewCustomer } from "./order-form-types";

interface CustomerPickerProps {
  customers: readonly CustomerListItem[];
  selectedCustomerId: number | null;
  isCreatingNew: boolean;
  newCustomer: DraftNewCustomer;
  disabled: boolean;
  onSelectCustomer: (customer: CustomerListItem | null) => void;
  onToggleNewCustomer: (creating: boolean, initialQuery?: string) => void;
  onChangeNewCustomer: (next: DraftNewCustomer) => void;
}

export const CustomerPicker = ({
  customers,
  selectedCustomerId,
  isCreatingNew,
  newCustomer,
  disabled,
  onSelectCustomer,
  onToggleNewCustomer,
  onChangeNewCustomer,
}: CustomerPickerProps) => {
  const [query, setQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selectedCustomer = useMemo(
    () =>
      selectedCustomerId === null
        ? null
        : (customers.find((item) => item.id === selectedCustomerId) ?? null),
    [customers, selectedCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const trimmed = query.trim();

    if (trimmed.length === 0) {
      return customers.slice(0, 8);
    }

    const lower = trimmed.toLowerCase();
    const digits = extractPhoneSearchDigits(trimmed);

    return customers
      .filter((customer) => {
        if (customer.name.toLowerCase().includes(lower)) {
          return true;
        }

        if (
          customer.phone !== null &&
          (customer.phone.includes(lower) ||
            (digits !== null && customer.phone.includes(digits)))
        ) {
          return true;
        }

        if (
          customer.altPhone !== null &&
          (customer.altPhone.toLowerCase().includes(lower) ||
            (digits !== null &&
              customer.altPhone.replaceAll(/\D/gu, "").includes(digits)))
        ) {
          return true;
        }

        return false;
      })
      .slice(0, 8);
  }, [customers, query]);

  if (isCreatingNew) {
    return (
      <div className="border-border bg-muted/20 space-y-3 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">New customer</span>
          {disabled ? null : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                onToggleNewCustomer(false);
              }}
            >
              Pick existing instead
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="new-customer-name">Name</Label>
            <Input
              id="new-customer-name"
              disabled={disabled}
              value={newCustomer.name}
              onChange={(event) => {
                onChangeNewCustomer({
                  ...newCustomer,
                  name: event.target.value,
                });
              }}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="new-customer-phone">Phone</Label>
            <Input
              id="new-customer-phone"
              type="tel"
              disabled={disabled}
              value={newCustomer.phone}
              onChange={(event) => {
                onChangeNewCustomer({
                  ...newCustomer,
                  phone: event.target.value,
                });
              }}
              placeholder="10-digit mobile"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="new-customer-alt-phone">Alternate phone</Label>
            <Input
              id="new-customer-alt-phone"
              type="tel"
              disabled={disabled}
              value={newCustomer.altPhone}
              onChange={(event) => {
                onChangeNewCustomer({
                  ...newCustomer,
                  altPhone: event.target.value,
                });
              }}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="new-customer-notes">Customer notes</Label>
            <Input
              id="new-customer-notes"
              disabled={disabled}
              value={newCustomer.notes}
              onChange={(event) => {
                onChangeNewCustomer({
                  ...newCustomer,
                  notes: event.target.value,
                });
              }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="new-customer-address">Address</Label>
          <Textarea
            id="new-customer-address"
            rows={2}
            disabled={disabled}
            value={newCustomer.address}
            onChange={(event) => {
              onChangeNewCustomer({
                ...newCustomer,
                address: event.target.value,
              });
            }}
          />
        </div>
      </div>
    );
  }

  if (selectedCustomer !== null) {
    return (
      <div className="border-border flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
        <div className="min-w-0">
          <div className="font-medium">{selectedCustomer.name}</div>
          <div className="text-muted-foreground text-xs">
            {selectedCustomer.phone ?? "No phone"}
            {selectedCustomer.address !== null &&
            selectedCustomer.address.length > 0
              ? ` · ${selectedCustomer.address}`
              : ""}
          </div>
        </div>
        {disabled ? null : (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label="Change customer"
            onClick={() => {
              onSelectCustomer(null);
              setQuery("");
            }}
          >
            <XIcon className="size-4" />
            Change
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[220px] flex-1 space-y-1">
          <Label htmlFor="customer-search">Customer</Label>
          <Input
            id="customer-search"
            disabled={disabled}
            value={query}
            onFocus={() => {
              setDropdownOpen(true);
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              setDropdownOpen(true);
            }}
            placeholder="Search by name or phone..."
            autoComplete="off"
          />

          {dropdownOpen && !disabled ? (
            <div className="border-border bg-popover absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border shadow-md">
              {filteredCustomers.length === 0 ? (
                <div className="text-muted-foreground px-3 py-2 text-xs">
                  No matching customers
                </div>
              ) : (
                filteredCustomers.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    className="hover:bg-muted flex w-full items-center justify-between px-3 py-2 text-left text-sm"
                    onClick={() => {
                      onSelectCustomer(customer);
                      setDropdownOpen(false);
                    }}
                  >
                    <span className="font-medium">{customer.name}</span>
                    <span className="text-muted-foreground font-mono text-xs">
                      {customer.phone ?? "No phone"}
                    </span>
                  </button>
                ))
              )}

              <button
                type="button"
                className="border-border text-primary hover:bg-muted flex w-full items-center gap-1.5 border-t px-3 py-2 text-left text-xs font-medium"
                onClick={() => {
                  setDropdownOpen(false);
                  onToggleNewCustomer(true, query.trim());
                }}
              >
                <UserPlusIcon className="size-3.5" />
                Create new customer
                {query.trim().length > 0 ? ` "${query.trim()}"` : ""}
              </button>
            </div>
          ) : null}
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => {
            setDropdownOpen(false);
            onToggleNewCustomer(true, query.trim());
          }}
        >
          <UserPlusIcon className="size-4" />
          New customer
        </Button>
      </div>
    </div>
  );
};

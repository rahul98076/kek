import { useQuery } from "@tanstack/react-query";
import { PlusIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, customerQueryKeys, readApiError } from "@/lib/api";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { CustomerDialog } from "./customer-dialog";

export const CustomersPage = () => {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  const customersQuery = useQuery({
    queryKey: customerQueryKeys.list(search.trim()),
    queryFn: async () => {
      const trimmed = search.trim();

      const res = await api.api.customers.$get({
        query: trimmed.length > 0 ? { search: trimmed } : {},
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load customers"));
      }

      const data = await res.json();

      return data.customers;
    },
  });

  const customerList = customersQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
          <p className="text-muted-foreground text-sm">
            Search customers, view order history, and keep contact details up to
            date.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            setDialogOpen(true);
          }}
        >
          <PlusIcon className="size-4" />
          Add customer
        </Button>
      </div>

      <div className="max-w-md space-y-1.5">
        <Label htmlFor="customers-search" className="sr-only">
          Search customers
        </Label>
        <div className="relative">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 size-4" />
          <Input
            id="customers-search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
            placeholder="Search by name or phone..."
            className="pl-8"
          />
        </div>
      </div>

      {customersQuery.isError && (
        <ErrorBanner
          message={
            customersQuery.error instanceof Error
              ? customersQuery.error.message
              : "Could not load customers"
          }
        />
      )}

      {customersQuery.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading customers...</p>
      ) : null}

      {!customersQuery.isLoading && customerList.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-muted-foreground text-sm">
              {search.trim().length > 0
                ? "No customers match your search."
                : "No customers yet. Add your first customer or create an order."}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {customerList.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {customerList.map((customer) => (
            <Link
              key={customer.id}
              to={`/customers/${customer.id}`}
              className="block"
            >
              <Card className="hover:border-primary/40 h-full transition-colors">
                <CardContent className="flex items-start justify-between gap-3 py-4">
                  <div className="min-w-0 space-y-1">
                    <div className="truncate font-medium">{customer.name}</div>
                    <div className="text-muted-foreground text-sm">
                      {customer.phone ?? "No phone"}
                      {customer.altPhone !== null &&
                      customer.altPhone.length > 0
                        ? ` · ${customer.altPhone}`
                        : ""}
                    </div>
                    {customer.address !== null &&
                    customer.address.length > 0 ? (
                      <div className="text-muted-foreground line-clamp-1 text-xs">
                        {customer.address}
                      </div>
                    ) : null}
                  </div>
                  <Badge variant="secondary" className="shrink-0">
                    {customer.orderCount}{" "}
                    {customer.orderCount === 1 ? "order" : "orders"}
                  </Badge>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      ) : null}

      {dialogOpen ? (
        <CustomerDialog open onOpenChange={setDialogOpen} customer={null} />
      ) : null}
    </div>
  );
};

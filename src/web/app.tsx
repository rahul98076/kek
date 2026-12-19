import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { AppLayout } from "@/components/app-layout";
import { MaintenanceError, onDbGenerationChange } from "@/lib/maintenance";
import { startThemeSync } from "@/lib/theme";
import { hasUnsavedChanges } from "@/lib/unsaved-changes";
import { CalendarPage } from "@/routes/calendar/calendar-page";
import { CustomerDetailPage } from "@/routes/customers/customer-detail-page";
import { CustomersPage } from "@/routes/customers/customers-page";
import { HelpPage } from "@/routes/help/help-page";
import { InventoryPage } from "@/routes/inventory/inventory-page";
import { MenuPage } from "@/routes/menu/menu-page";
import { OrderDetailPage } from "@/routes/orders/order-detail-page";
import { OrderFormPage } from "@/routes/orders/order-form-page";
import { OrdersPage } from "@/routes/orders/orders-page";
import { PackingPage } from "@/routes/packing/packing-page";
import { PrepPage } from "@/routes/prep/prep-page";
import { PrintSlipsPage } from "@/routes/print/print-slips-page";
import { ReportsPage } from "@/routes/reports/reports-page";
import { SettingsPage } from "@/routes/settings/settings-page";
import { WhatsNewPage } from "@/routes/whats-new/whats-new-page";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        if (error instanceof MaintenanceError && error.code === "maintenance") {
          return failureCount < 25;
        }

        return failureCount < 1;
      },
      retryDelay: (attemptIndex, error) => {
        if (error instanceof MaintenanceError && error.code === "maintenance") {
          return Math.min(500 * 2 ** attemptIndex, 4000);
        }

        return Math.min(1000 * 2 ** attemptIndex, 5000);
      },
    },
  },
});

export const App = () => {
  const [generationKey, setGenerationKey] = useState(0);

  useEffect(() => startThemeSync(), []);

  useEffect(
    () =>
      onDbGenerationChange((reason) => {
        if (reason === "restart" && hasUnsavedChanges()) {
          return;
        }

        queryClient.clear();
        setGenerationKey((prev) => prev + 1);
      }),
    []
  );

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes key={generationKey}>
          <Route path="print/slips" element={<PrintSlipsPage />} />
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/orders" replace />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/new" element={<OrderFormPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="orders/:id/edit" element={<OrderFormPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="prep" element={<PrepPage />} />
            <Route path="packing" element={<PackingPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="menu" element={<MenuPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/:id" element={<CustomerDetailPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="help" element={<HelpPage />} />
            <Route path="whats-new" element={<WhatsNewPage />} />
            <Route path="*" element={<Navigate to="/orders" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

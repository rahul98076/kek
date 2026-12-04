import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { AppLayout } from "@/components/app-layout";
import { CustomerDetailPage } from "@/routes/customers/customer-detail-page";
import { CustomersPage } from "@/routes/customers/customers-page";
import { InventoryPage } from "@/routes/inventory/inventory-page";
import { MenuPage } from "@/routes/menu/menu-page";
import { OrderDetailPage } from "@/routes/orders/order-detail-page";
import { OrderFormPage } from "@/routes/orders/order-form-page";
import { OrdersPage } from "@/routes/orders/orders-page";
import { PlaceholderPage } from "@/routes/placeholder";
import { PrepPage } from "@/routes/prep/prep-page";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/orders" replace />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/new" element={<OrderFormPage />} />
          <Route path="orders/:id" element={<OrderDetailPage />} />
          <Route path="orders/:id/edit" element={<OrderFormPage />} />
          <Route
            path="calendar"
            element={<PlaceholderPage title="Calendar" />}
          />
          <Route path="prep" element={<PrepPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="menu" element={<MenuPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="customers/:id" element={<CustomerDetailPage />} />
          <Route path="reports" element={<PlaceholderPage title="Reports" />} />
          <Route
            path="settings"
            element={<PlaceholderPage title="Settings" />}
          />
          <Route path="*" element={<Navigate to="/orders" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </QueryClientProvider>
);

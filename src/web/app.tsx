import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { AppLayout } from "@/components/app-layout";
import { MenuPage } from "@/routes/menu/menu-page";
import { PlaceholderPage } from "@/routes/placeholder";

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
          <Route path="orders" element={<PlaceholderPage title="Orders" />} />
          <Route
            path="calendar"
            element={<PlaceholderPage title="Calendar" />}
          />
          <Route path="prep" element={<PlaceholderPage title="Prep" />} />
          <Route
            path="inventory"
            element={<PlaceholderPage title="Inventory" />}
          />
          <Route path="menu" element={<MenuPage />} />
          <Route
            path="customers"
            element={<PlaceholderPage title="Customers" />}
          />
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

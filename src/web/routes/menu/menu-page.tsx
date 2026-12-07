import { useQuery } from "@tanstack/react-query";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, menuQueryKeys, readApiError } from "@/lib/api";

import { ErrorBanner } from "./form-controls";
import { ProductsTab } from "./products-tab";
import { SeasonsTab } from "./seasons-tab";
import { StockItemsTab } from "./stock-items-tab";

export const MenuPage = () => {
  const productsQuery = useQuery({
    queryKey: menuQueryKeys.products,
    queryFn: async () => {
      const response = await api.api.products.$get();

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not load menu"));
      }

      return await response.json();
    },
  });

  const stockItemsQuery = useQuery({
    queryKey: menuQueryKeys.stockItems,
    queryFn: async () => {
      const response = await api.api["stock-items"].$get();

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not load stock items")
        );
      }

      return await response.json();
    },
  });

  const seasonsQuery = useQuery({
    queryKey: menuQueryKeys.seasons,
    queryFn: async () => {
      const response = await api.api.seasons.$get();

      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not load seasons"));
      }

      return await response.json();
    },
  });

  const firstError =
    productsQuery.error ?? stockItemsQuery.error ?? seasonsQuery.error;

  const isLoading =
    productsQuery.isPending ||
    stockItemsQuery.isPending ||
    seasonsQuery.isPending;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Menu</h1>
        <p className="text-muted-foreground text-sm">
          Products, variants, kitchen stock items, and seasons.
        </p>
      </div>

      {firstError !== null && (
        <ErrorBanner
          message={
            firstError instanceof Error
              ? firstError.message
              : "Could not load menu data"
          }
        />
      )}

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Loading menu...</p>
      ) : (
        <Tabs defaultValue="products" className="space-y-4">
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="products">Products</TabsTrigger>
            <TabsTrigger value="stock">Stock items</TabsTrigger>
            <TabsTrigger value="seasons">Seasons</TabsTrigger>
          </TabsList>

          <TabsContent value="products">
            <ProductsTab
              products={productsQuery.data?.products ?? []}
              stockItems={stockItemsQuery.data?.stockItems ?? []}
              activeSeason={
                seasonsQuery.data?.seasons.find((season) => season.isActive) ??
                null
              }
            />
          </TabsContent>

          <TabsContent value="stock">
            <StockItemsTab
              stockItems={stockItemsQuery.data?.stockItems ?? []}
            />
          </TabsContent>

          <TabsContent value="seasons">
            <SeasonsTab
              seasons={seasonsQuery.data?.seasons ?? []}
              products={productsQuery.data?.products ?? []}
              productsLoaded={productsQuery.isSuccess}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
};

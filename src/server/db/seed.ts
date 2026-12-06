import { count } from "drizzle-orm";

import type {
  ProductCategory,
  StockGroup,
  StockUnit,
} from "../../shared/domain";
import { openDatabase } from "./client";
import type { Db } from "./client";
import {
  products,
  seasons,
  seasonVariants,
  stockItems,
  variantComponents,
  variants,
} from "./schema";

interface StockSeed {
  name: string;
  unit: StockUnit;
  group: StockGroup;
  isEggless?: boolean;
  egglessOf?: string;
  refPrice: number;
  refQty: number;
}

interface VariantSeed {
  label: string;
  price: number;
  isEggless?: boolean;
  components: Record<string, number>;
}

interface ProductSeed {
  name: string;
  category: ProductCategory;
  variants: VariantSeed[];
}

const cakeStock = (
  name: string,
  halfPrice: number,
  fullPrice: number,
  withEggless: boolean
): StockSeed[] => {
  const items: StockSeed[] = [
    {
      name: `${name} 1/2 kg`,
      unit: "pc",
      group: "cake_half",
      refPrice: halfPrice,
      refQty: 1,
    },
    {
      name: `${name} 1 kg`,
      unit: "pc",
      group: "cake_full",
      refPrice: fullPrice,
      refQty: 1,
    },
  ];

  if (withEggless) {
    items.push(
      {
        name: `${name} 1/2 kg (Eggless)`,
        unit: "pc",
        group: "cake_half",
        isEggless: true,
        egglessOf: `${name} 1/2 kg`,
        refPrice: halfPrice,
        refQty: 1,
      },
      {
        name: `${name} 1 kg (Eggless)`,
        unit: "pc",
        group: "cake_full",
        isEggless: true,
        egglessOf: `${name} 1 kg`,
        refPrice: fullPrice,
        refQty: 1,
      }
    );
  }

  return items;
};

const STOCK: StockSeed[] = [
  ...cakeStock("Dark Fruit Rum Cake", 800, 1550, true),
  ...cakeStock("Date & Walnut Cake", 800, 1550, true),
  ...cakeStock("Light Fruit Cake", 750, 1500, false),
  ...cakeStock("Coconut Cake", 550, 1000, false),
  {
    name: "Box Dark Fruit Cake",
    unit: "g",
    group: "box_cake",
    refPrice: 1550,
    refQty: 1000,
  },
  {
    name: "Box Dark Fruit Cake (Eggless)",
    unit: "g",
    group: "box_cake",
    isEggless: true,
    egglessOf: "Box Dark Fruit Cake",
    refPrice: 1550,
    refQty: 1000,
  },
  { name: "Marzipan", unit: "g", group: "sweet", refPrice: 1200, refQty: 500 },
  {
    name: "Marzipan (Eggless)",
    unit: "g",
    group: "sweet",
    isEggless: true,
    egglessOf: "Marzipan",
    refPrice: 1200,
    refQty: 500,
  },
  { name: "Milkcream", unit: "g", group: "sweet", refPrice: 1200, refQty: 500 },
  {
    name: "Guava Cheese",
    unit: "g",
    group: "sweet",
    refPrice: 800,
    refQty: 500,
  },
  { name: "Jujubes", unit: "g", group: "sweet", refPrice: 500, refQty: 500 },
  {
    name: "Marshmallows",
    unit: "g",
    group: "sweet",
    refPrice: 500,
    refQty: 500,
  },
  {
    name: "Almond Rocks",
    unit: "g",
    group: "chocolate",
    refPrice: 1000,
    refQty: 500,
  },
  {
    name: "Rum n Raisin",
    unit: "g",
    group: "chocolate",
    refPrice: 1000,
    refQty: 500,
  },
  {
    name: "Plain Chocolates",
    unit: "g",
    group: "chocolate",
    refPrice: 1500,
    refQty: 1000,
  },
  { name: "Nevries", unit: "pc", group: "pieces", refPrice: 500, refQty: 12 },
  {
    name: "Brownies (6 pc box)",
    unit: "pc",
    group: "baked",
    refPrice: 700,
    refQty: 1,
  },
  {
    name: "Macarons (6 pc box)",
    unit: "pc",
    group: "baked",
    refPrice: 450,
    refQty: 1,
  },
  {
    name: "Black Raisin Wine 1 L",
    unit: "pc",
    group: "drink",
    refPrice: 550,
    refQty: 1,
  },
];

const cakeProduct = (
  name: string,
  halfPrice: number,
  fullPrice: number,
  withEggless: boolean
): ProductSeed => {
  const list: VariantSeed[] = [
    {
      label: "1/2 kg",
      price: halfPrice,
      components: { [`${name} 1/2 kg`]: 1 },
    },
    { label: "1 kg", price: fullPrice, components: { [`${name} 1 kg`]: 1 } },
  ];

  if (withEggless) {
    list.push(
      {
        label: "1/2 kg",
        price: halfPrice,
        isEggless: true,
        components: { [`${name} 1/2 kg (Eggless)`]: 1 },
      },
      {
        label: "1 kg",
        price: fullPrice,
        isEggless: true,
        components: { [`${name} 1 kg (Eggless)`]: 1 },
      }
    );
  }

  return { name, category: "cake", variants: list };
};

const weighed = (
  stockName: string,
  quarterPrice: number,
  halfPrice: number,
  isEggless = false
): VariantSeed[] => [
  {
    label: "1/4 kg",
    price: quarterPrice,
    isEggless,
    components: { [stockName]: 250 },
  },
  {
    label: "1/2 kg",
    price: halfPrice,
    isEggless,
    components: { [stockName]: 500 },
  },
  {
    label: "1 kg",
    price: halfPrice * 2,
    isEggless,
    components: { [stockName]: 1000 },
  },
];

const single = (
  name: string,
  category: ProductCategory,
  label: string,
  price: number,
  components: Record<string, number>
): ProductSeed => ({
  name,
  category,
  variants: [{ label, price, components }],
});

const PRODUCTS: ProductSeed[] = [
  cakeProduct("Dark Fruit Rum Cake", 800, 1550, true),
  cakeProduct("Date & Walnut Cake", 800, 1550, true),
  cakeProduct("Light Fruit Cake", 750, 1500, false),
  cakeProduct("Coconut Cake", 550, 1000, false),
  {
    name: "Marzipan",
    category: "sweet",
    variants: [
      ...weighed("Marzipan", 600, 1200),
      ...weighed("Marzipan (Eggless)", 600, 1200, true),
    ],
  },
  {
    name: "Milkcream",
    category: "sweet",
    variants: weighed("Milkcream", 600, 1200),
  },
  {
    name: "Guava Cheese",
    category: "sweet",
    variants: weighed("Guava Cheese", 400, 800),
  },
  {
    name: "Jujubes",
    category: "sweet",
    variants: weighed("Jujubes", 250, 500),
  },
  {
    name: "Marshmallows",
    category: "sweet",
    variants: weighed("Marshmallows", 250, 500),
  },
  single("Nevries", "sweet", "1 dozen", 500, { Nevries: 12 }),
  {
    name: "Almond Rocks",
    category: "chocolate",
    variants: weighed("Almond Rocks", 500, 1000),
  },
  {
    name: "Rum n Raisin",
    category: "chocolate",
    variants: weighed("Rum n Raisin", 500, 1000),
  },
  single("Brownies", "baked", "6 pc box", 700, { "Brownies (6 pc box)": 1 }),
  single("Macarons", "baked", "6 pc box", 450, { "Macarons (6 pc box)": 1 }),
  {
    name: "Assorted Sweets Box",
    category: "box",
    variants: [
      {
        label: "Small (approx. 1/2 kg)",
        price: 850,
        components: {
          "Box Dark Fruit Cake": 150,
          Marzipan: 50,
          "Guava Cheese": 75,
          Jujubes: 75,
          "Plain Chocolates": 50,
          Nevries: 2,
        },
      },
      {
        label: "Large (approx. 1 kg)",
        price: 1650,
        components: {
          "Box Dark Fruit Cake": 300,
          Marzipan: 100,
          "Guava Cheese": 200,
          Jujubes: 150,
          "Plain Chocolates": 100,
          Nevries: 4,
        },
      },
    ],
  },
  single("Black Raisin Wine", "drink", "1 L (less sweet)", 550, {
    "Black Raisin Wine 1 L": 1,
  }),
];

const CHRISTMAS_2026 = {
  name: "Christmas 2026",
  orderPrefix: "XMAS26",
  startsOn: "2026-12-01",
  endsOn: "2026-12-31",
  isActive: true,
};

/** Seeds the starter menu once. Returns false when the menu already has products. */
export const seedMenu = (db: Db): boolean =>
  db.transaction(
    (tx) => {
      const [existing] = tx.select({ n: count() }).from(products).all();

      if (existing !== undefined && existing.n > 0) {
        return false;
      }

      const stockIds = new Map<string, number>();

      for (const [sortOrder, item] of STOCK.entries()) {
        const counterpartId =
          item.egglessOf === undefined ? null : stockIds.get(item.egglessOf);

        if (counterpartId === undefined) {
          throw new Error(`Seed: eggless counterpart missing for ${item.name}`);
        }

        const row = tx
          .insert(stockItems)
          .values({
            name: item.name,
            unit: item.unit,
            group: item.group,
            isEggless: item.isEggless ?? false,
            egglessCounterpartId: counterpartId,
            refPrice: item.refPrice,
            refQty: item.refQty,
            sortOrder,
          })
          .returning({ id: stockItems.id })
          .get();

        stockIds.set(item.name, row.id);
      }

      const season = tx
        .insert(seasons)
        .values(CHRISTMAS_2026)
        .returning({ id: seasons.id })
        .get();

      for (const [productOrder, product] of PRODUCTS.entries()) {
        const productRow = tx
          .insert(products)
          .values({
            name: product.name,
            category: product.category,
            sortOrder: productOrder,
          })
          .returning({ id: products.id })
          .get();

        for (const [variantOrder, variant] of product.variants.entries()) {
          const variantRow = tx
            .insert(variants)
            .values({
              productId: productRow.id,
              label: variant.label,
              price: variant.price,
              isEggless: variant.isEggless ?? false,
              sortOrder: variantOrder,
            })
            .returning({ id: variants.id })
            .get();

          for (const [stockName, quantity] of Object.entries(
            variant.components
          )) {
            const stockItemId = stockIds.get(stockName);

            if (stockItemId === undefined) {
              throw new Error(`Seed: unknown stock item ${stockName}`);
            }

            tx.insert(variantComponents)
              .values({ variantId: variantRow.id, stockItemId, quantity })
              .run();
          }

          tx.insert(seasonVariants)
            .values({ seasonId: season.id, variantId: variantRow.id })
            .run();
        }
      }

      return true;
    },
    { behavior: "immediate" }
  );

if (import.meta.main) {
  const { db, sqlite } = openDatabase();
  const seeded = seedMenu(db);
  sqlite.close();
  console.log(
    seeded ? "Seeded starter menu." : "Menu already present; nothing to seed."
  );
}

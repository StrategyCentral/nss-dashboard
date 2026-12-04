import type { Catalogue } from '../StorePicker';

export type StoreInfo = {
  id: number; platform: string; platformName: string; group: string; groupLabel: string; color: string; name: string; isMain: boolean; status: string;
  storeUrl: string; adminUrl: string; sellerUrl: string; accountRef: string; idLabel: string; currency: string; feePct: number; notes: string;
  connection: string; connUrl: string; canConnect: string; lastSync: string | null; lastSyncNote: string; source: string;
  salesRows: number; lastSaleDay: string | null; listingsLive: number; listingsPlanned: number; listingsTotal: number; custom: boolean;
};

export type Listing = { productId: number; status: string; url: string; price: number | null; name: string; sku: string; parentId: number | null; listPrice: number | null };
export type SaleRow = { id: number; day: string; product_id: number | null; product_name: string; order_ref: string; units: number; gross: number; fees: number; refunded: number; source: string };
export type CatalogueProduct = { id: number; parentId: number | null; name: string; sku: string; price: number | null };

export type Detail = {
  store: StoreInfo;
  hasKeys: { wooKey: boolean; gumroad: boolean };
  siteStore: { url: string; usedBy: number | null } | null;
  days: number; from: string; to: string; bucket: string;
  numbers: {
    source: string; error: string; gross: number; orders: number; units: number; fees: number; net: number;
    series: { key: string; gross: number; orders: number }[];
    products: { productId: number | null; name: string; sku: string; units: number; gross: number }[];
    productsNote: string;
  };
  listings: Listing[];
  sales: SaleRow[];
  salesBySource: Record<string, number>;
  productCount: number;
  products: CatalogueProduct[];
  catalogue: Catalogue;
  canEdit: boolean;
};

export type TabProps = { d: Detail; reload: () => void; act: (body: object) => Promise<any> };

export type LicenseStatus = 'active' | 'suspended' | 'expired';
export type LicensePlan = 'free_trial' | 'free';

export interface StoreDoc {
  id: string;
  code: string;
  name: string;
  category: 'Bodega' | 'Tienda de ropa' | 'Minimarket';
  ownerEmail: string;
  whatsapp: string;
  pinHash: string; // Formato: pbkdf2$saltHex$hashHex (nunca texto plano)
  licenseStatus: LicenseStatus;
  licensePlan: LicensePlan;
  isAdminBlocked: boolean;
  trialCapSnapshot: number;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeDoc {
  id: string;
  storeId: string;
  name: string;
  pinHash: string; // Formato: pbkdf2$saltHex$hashHex
  active: boolean;
  createdAt: string;
}

export interface ShiftDoc {
  id: string;
  storeId: string;
  employeeId: string;
  employeeName: string;
  openedAt: string;
  closedAt: string | null;
  totalSales: number;
  saleCount: number;
  sentWhatsapp: boolean;
}

export interface SaleDoc {
  id: string;
  storeId: string;
  rawVoiceText: string;
  itemName: string;
  amount: number;
  employeeId: string;
  employeeName: string;
  shiftId: string;
  barcode: string | null;
  createdAt: string;
}

export interface CatalogItemDoc {
  id: string;
  storeId: string;
  name: string;
  normalizedKey: string;
  barcode: string;
  referencePrice: number;
  salesCount: number;
  totalRevenue: number;
  updatedAt: string;
}

export interface TrialConfigDoc {
  trialCap: number;
  registeredTrialCount: number;
  supportWhatsapp: string;
  updatedAt: string;
}

export type SimulatorScreen =
  | 'role_selector'
  | 'owner_auth'
  | 'employee_auth'
  | 'shift_pos'
  | 'catalog_cleanup'
  | 'my_store'
  | 'super_admin'
  | 'license_blocked';

export type ActiveSession =
  | {
      role: 'owner';
      storeId: string;
      userEmail: string;
      displayName: string;
      shiftId: string | null;
    }
  | {
      role: 'employee';
      storeId: string;
      employeeId: string;
      displayName: string;
      shiftId: string;
    };

export type AppTab = 'simulator' | 'code' | 'schema' | 'admin';

export type AndroidFileCategory = 'gradle' | 'security' | 'data' | 'ui';

export interface AndroidFile {
  path: string;
  name: string;
  language: 'kotlin' | 'gradle' | 'rules' | 'yaml' | 'xml' | 'json' | 'toml' | 'markdown' | 'properties';
  category: AndroidFileCategory;
  summary: string;
  content: string;
}

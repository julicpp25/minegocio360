import type {
  CatalogItemDoc,
  EmployeeDoc,
  SaleDoc,
  ShiftDoc,
  StoreDoc,
  TrialConfigDoc,
} from '../types/pos';

// Hashes precalculados PBKDF2-SHA256 (100000 iteraciones) — nunca guardamos PIN en texto plano.
// Para la demo interactiva: Dueños usan PIN 1234 y colaboradores usan PIN 2468,
// regenerados dinámicamente en el arranque si el navegador aún no tiene hashes reales.
export const DEMO_DEFAULT_OWNER_PIN = '1234';
export const DEMO_DEFAULT_EMP_PIN = '2468';

export const INITIAL_TRIAL_CONFIG: TrialConfigDoc = {
  trialCap: 100,
  registeredTrialCount: 5,
  supportWhatsapp: '51987654321',
  updatedAt: '2026-12-22T15:00:00.000Z',
};

export const INITIAL_GOOGLE_ACCOUNTS = [
  { email: 'juliocporrasp1985@gmail.com', name: 'Julio Porras' },
  { email: 'bodega.elsol.lima@gmail.com', name: 'Rosa Huamán' },
  { email: 'modas.gamarranorte@gmail.com', name: 'Carlos Quispe' },
];

export interface SeedDataset {
  stores: StoreDoc[];
  employees: EmployeeDoc[];
  shifts: ShiftDoc[];
  sales: SaleDoc[];
  catalog: CatalogItemDoc[];
}

export const PLACEHOLDER_HASH_OWNER =
  'pbkdf2$100000$a1b2c3d4e5f60718293a4b5c6d7e8f90$0000000000000000000000000000000000000000000000000000000000000000';

export function buildSeedDataset(ownerPinHash: string, empPinHash: string): SeedDataset {
  const stores: StoreDoc[] = [
    {
      id: 'store_donaclara',
      code: 'BDC-482K',
      name: 'Bodega Doña Clara',
      category: 'Bodega',
      ownerEmail: 'juliocporrasp1985@gmail.com',
      whatsapp: '51994112233',
      pinHash: ownerPinHash,
      licenseStatus: 'active',
      licensePlan: 'free_trial',
      isAdminBlocked: false,
      trialCapSnapshot: 100,
      createdAt: '2026-12-10T09:15:00.000Z',
      updatedAt: '2026-12-22T14:20:00.000Z',
    },
    {
      id: 'store_modasgamarra',
      code: 'MGN-719R',
      name: 'Modas Gamarra Norte',
      category: 'Tienda de ropa',
      ownerEmail: 'modas.gamarranorte@gmail.com',
      whatsapp: '51981554422',
      pinHash: ownerPinHash,
      licenseStatus: 'active',
      licensePlan: 'free_trial',
      isAdminBlocked: false,
      trialCapSnapshot: 100,
      createdAt: '2026-12-12T11:40:00.000Z',
      updatedAt: '2026-12-21T19:05:00.000Z',
    },
    {
      id: 'store_elsol',
      code: 'BES-305M',
      name: 'Bodega El Sol',
      category: 'Bodega',
      ownerEmail: 'bodega.elsol.lima@gmail.com',
      whatsapp: '51972338811',
      pinHash: ownerPinHash,
      licenseStatus: 'suspended',
      licensePlan: 'free_trial',
      isAdminBlocked: true,
      trialCapSnapshot: 100,
      createdAt: '2026-12-08T08:00:00.000Z',
      updatedAt: '2026-12-20T17:12:00.000Z',
    },
    {
      id: 'store_ropaurbana',
      code: 'TRU-624P',
      name: 'Tienda Ropa Urbana',
      category: 'Tienda de ropa',
      ownerEmail: 'ventas.urbana.pe@gmail.com',
      whatsapp: '51965441100',
      pinHash: ownerPinHash,
      licenseStatus: 'active',
      licensePlan: 'free',
      isAdminBlocked: false,
      trialCapSnapshot: 100,
      createdAt: '2026-12-03T13:22:00.000Z',
      updatedAt: '2026-12-22T10:30:00.000Z',
    },
    {
      id: 'store_santarosa',
      code: 'MSR-881N',
      name: 'Minimarket Santa Rosa',
      category: 'Minimarket',
      ownerEmail: 'santarosa.mercado@gmail.com',
      whatsapp: '51955220099',
      pinHash: ownerPinHash,
      licenseStatus: 'expired',
      licensePlan: 'free_trial',
      isAdminBlocked: false,
      trialCapSnapshot: 100,
      createdAt: '2026-11-28T07:50:00.000Z',
      updatedAt: '2026-12-19T22:00:00.000Z',
    },
    {
      id: 'store_confeccionessur',
      code: 'CFS-540T',
      name: 'Confecciones Sur',
      category: 'Tienda de ropa',
      ownerEmail: 'confecciones.sur@gmail.com',
      whatsapp: '51944887766',
      pinHash: ownerPinHash,
      licenseStatus: 'active',
      licensePlan: 'free_trial',
      isAdminBlocked: false,
      trialCapSnapshot: 100,
      createdAt: '2026-12-15T16:10:00.000Z',
      updatedAt: '2026-12-22T12:45:00.000Z',
    },
  ];

  const employees: EmployeeDoc[] = [
    {
      id: 'emp_lucia',
      storeId: 'store_donaclara',
      name: 'Lucía',
      pinHash: empPinHash,
      active: true,
      createdAt: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'emp_mateo',
      storeId: 'store_donaclara',
      name: 'Mateo',
      pinHash: empPinHash,
      active: true,
      createdAt: '2026-12-11T10:00:00.000Z',
    },
    {
      id: 'emp_andrea',
      storeId: 'store_modasgamarra',
      name: 'Andrea',
      pinHash: empPinHash,
      active: true,
      createdAt: '2026-12-12T12:00:00.000Z',
    },
    {
      id: 'emp_diego',
      storeId: 'store_elsol',
      name: 'Diego',
      pinHash: empPinHash,
      active: false,
      createdAt: '2026-12-09T09:00:00.000Z',
    },
  ];

  const shifts: ShiftDoc[] = [
    {
      id: 'shift_demo_1',
      storeId: 'store_modasgamarra',
      employeeId: 'emp_andrea',
      employeeName: 'Andrea',
      openedAt: '2026-12-22T14:00:00.000Z',
      closedAt: null,
      totalSales: 295.0,
      saleCount: 5,
      sentWhatsapp: false,
    },
    {
      id: 'shift_demo_2',
      storeId: 'store_donaclara',
      employeeId: 'emp_lucia',
      employeeName: 'Lucía',
      openedAt: '2026-12-22T13:15:00.000Z',
      closedAt: null,
      totalSales: 142.5,
      saleCount: 4,
      sentWhatsapp: false,
    },
  ];

  const sales: SaleDoc[] = [
    {
      id: 'sale_1',
      storeId: 'store_modasgamarra',
      rawVoiceText: 'buzo, ochenta soles',
      itemName: 'Buzo',
      amount: 80.0,
      employeeId: 'emp_andrea',
      employeeName: 'Andrea',
      shiftId: 'shift_demo_1',
      barcode: null,
      createdAt: '2026-12-22T14:12:00.000Z',
    },
    {
      id: 'sale_2',
      storeId: 'store_modasgamarra',
      rawVoiceText: 'dos polos, sesenta soles',
      itemName: 'Dos polos',
      amount: 60.0,
      employeeId: 'emp_andrea',
      employeeName: 'Andrea',
      shiftId: 'shift_demo_1',
      barcode: null,
      createdAt: '2026-12-22T14:35:00.000Z',
    },
    {
      id: 'sale_3',
      storeId: 'store_modasgamarra',
      rawVoiceText: 'buzo, ochenta soles',
      itemName: 'Buzo',
      amount: 80.0,
      employeeId: 'emp_andrea',
      employeeName: 'Andrea',
      shiftId: 'shift_demo_1',
      barcode: null,
      createdAt: '2026-12-22T15:02:00.000Z',
    },
    {
      id: 'sale_4',
      storeId: 'store_modasgamarra',
      rawVoiceText: 'gorra negra, veinticinco soles',
      itemName: 'Gorra negra',
      amount: 25.0,
      employeeId: 'emp_andrea',
      employeeName: 'Andrea',
      shiftId: 'shift_demo_1',
      barcode: '7750123400129',
      createdAt: '2026-12-22T15:18:00.000Z',
    },
    {
      id: 'sale_5',
      storeId: 'store_modasgamarra',
      rawVoiceText: 'casaca corta, cincuenta soles',
      itemName: 'Casaca corta',
      amount: 50.0,
      employeeId: 'emp_andrea',
      employeeName: 'Andrea',
      shiftId: 'shift_demo_1',
      barcode: null,
      createdAt: '2026-12-22T15:44:00.000Z',
    },
    {
      id: 'sale_6',
      storeId: 'store_donaclara',
      rawVoiceText: 'arroz cinco kilos, veintidós soles',
      itemName: 'Arroz cinco kilos',
      amount: 22.0,
      employeeId: 'emp_lucia',
      employeeName: 'Lucía',
      shiftId: 'shift_demo_2',
      barcode: null,
      createdAt: '2026-12-22T13:30:00.000Z',
    },
    {
      id: 'sale_7',
      storeId: 'store_donaclara',
      rawVoiceText: 'gaseosa tres litros, doce cincuenta',
      itemName: 'Gaseosa tres litros',
      amount: 12.5,
      employeeId: 'emp_lucia',
      employeeName: 'Lucía',
      shiftId: 'shift_demo_2',
      barcode: '7750885012041',
      createdAt: '2026-12-22T13:45:00.000Z',
    },
    {
      id: 'sale_8',
      storeId: 'store_donaclara',
      rawVoiceText: 'buzo escolar, ochenta soles',
      itemName: 'Buzo escolar',
      amount: 80.0,
      employeeId: 'emp_lucia',
      employeeName: 'Lucía',
      shiftId: 'shift_demo_2',
      barcode: null,
      createdAt: '2026-12-22T14:04:00.000Z',
    },
    {
      id: 'sale_9',
      storeId: 'store_donaclara',
      rawVoiceText: 'aceite botella grande, veintiocho soles',
      itemName: 'Aceite botella grande',
      amount: 28.0,
      employeeId: 'emp_lucia',
      employeeName: 'Lucía',
      shiftId: 'shift_demo_2',
      barcode: null,
      createdAt: '2026-12-22T14:22:00.000Z',
    },
  ];

  const catalog: CatalogItemDoc[] = [
    {
      id: 'cat_gorra',
      storeId: 'store_modasgamarra',
      name: 'Gorra negra',
      normalizedKey: 'gorra negra',
      barcode: '7750123400129',
      referencePrice: 25.0,
      salesCount: 1,
      totalRevenue: 25.0,
      updatedAt: '2026-12-22T15:20:00.000Z',
    },
    {
      id: 'cat_gaseosa',
      storeId: 'store_donaclara',
      name: 'Gaseosa tres litros',
      normalizedKey: 'gaseosa tres litros',
      barcode: '7750885012041',
      referencePrice: 12.5,
      salesCount: 1,
      totalRevenue: 12.5,
      updatedAt: '2026-12-22T13:50:00.000Z',
    },
  ];

  return { stores, employees, shifts, sales, catalog };
}

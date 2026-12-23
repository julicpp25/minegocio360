import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Barcode,
  Check,
  ChevronRight,
  Clock,
  ExternalLink,
  LogOut,
  Mic,
  MicOff,
  Plus,
  Shield,
  ShieldAlert,
  Store,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ActiveSession,
  CatalogItemDoc,
  EmployeeDoc,
  LicenseStatus,
  SaleDoc,
  ShiftDoc,
  SimulatorScreen,
  StoreDoc,
  TrialConfigDoc,
} from '../types/pos';
import { formatPinHashPreview, isValidPinFormat } from '../utils/pinHash';
import {
  buildShiftWhatsappMessage,
  buildWhatsappUrl,
  formatSoles,
  parseVoiceSale,
} from '../utils/voiceParser';
import { BarcodeSvg } from './BarcodeSvg';

interface PhoneSimulatorProps {
  screen: SimulatorScreen;
  onScreenChange: (screen: SimulatorScreen) => void;
  stores: StoreDoc[];
  employees: EmployeeDoc[];
  shifts: ShiftDoc[];
  sales: SaleDoc[];
  catalog: CatalogItemDoc[];
  trialConfig: TrialConfigDoc;
  googleAccounts: { email: string; name: string }[];
  session: ActiveSession | null;
  activeStore: StoreDoc | null;
  onRegisterOwner: (payload: {
    email: string;
    storeName: string;
    category: StoreDoc['category'];
    whatsapp: string;
    pin: string;
  }) => Promise<{ ok: boolean; error?: string; store?: StoreDoc }>;
  onLoginOwner: (payload: {
    email: string;
    pin: string;
  }) => Promise<{ ok: boolean; error?: string; store?: StoreDoc }>;
  onLoginEmployee: (payload: {
    storeCode: string;
    employeeName: string;
    pin: string;
  }) => Promise<{ ok: boolean; error?: string; store?: StoreDoc }>;
  onRecordSale: (payload: {
    rawVoiceText: string;
    itemName: string;
    amount: number;
  }) => void;
  onCloseShift: (sentWhatsapp: boolean) => void;
  onAssignBarcode: (payload: {
    normalizedKey: string;
    itemName: string;
    barcode: string;
    referencePrice: number;
  }) => void;
  onAddEmployee: (storeId: string, name: string, pin: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleEmployeeActive: (employeeId: string, active: boolean) => void;
  onUpdateLicense: (storeId: string, status: LicenseStatus) => void;
  onDeleteStore: (storeId: string) => void;
  onLogout: () => void;
}

const SAMPLE_VOICE_PHRASES = [
  'buzo, ochenta soles',
  'dos polos, sesenta soles',
  'gaseosa tres litros, doce cincuenta',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function PhoneSimulator({
  screen,
  onScreenChange,
  stores,
  employees,
  shifts,
  sales,
  catalog,
  trialConfig,
  googleAccounts,
  session,
  activeStore,
  onRegisterOwner,
  onLoginOwner,
  onLoginEmployee,
  onRecordSale,
  onCloseShift,
  onAssignBarcode,
  onAddEmployee,
  onToggleEmployeeActive,
  onUpdateLicense,
  onDeleteStore,
  onLogout,
}: PhoneSimulatorProps) {
  // Owner auth form state
  const [ownerMode, setOwnerMode] = useState<'register' | 'login'>('register');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedEmail, setSelectedEmail] = useState(googleAccounts[0]?.email ?? '');
  const [customEmail, setCustomEmail] = useState('');
  const [storeName, setStoreName] = useState('');
  const [storeCategory, setStoreCategory] = useState<StoreDoc['category']>('Bodega');
  const [whatsapp, setWhatsapp] = useState('994551122');
  const [ownerPin, setOwnerPin] = useState('');
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [ownerBusy, setOwnerBusy] = useState(false);

  // Employee auth form state
  const [empCode, setEmpCode] = useState('BDC-482K');
  const [empName, setEmpName] = useState('Lucía');
  const [empPin, setEmpPin] = useState('2468');
  const [empError, setEmpError] = useState<string | null>(null);
  const [empBusy, setEmpBusy] = useState(false);

  // Shift / Voice sale state
  const [voiceInput, setVoiceInput] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [closeSheetOpen, setCloseSheetOpen] = useState(false);
  const [lastCreatedNote, setLastCreatedNote] = useState<string | null>(null);

  // Catalog cleanup state
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null);
  const [barcodeDraft, setBarcodeDraft] = useState('');
  const [structuredNameDraft, setStructuredNameDraft] = useState('');

  // My Store employee form state
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpPin, setNewEmpPin] = useState('');
  const [newEmpError, setNewEmpError] = useState<string | null>(null);
  const [adminPlanFilter, setAdminPlanFilter] = useState<'all' | 'free_trial' | 'free'>('all');

  const isSuperAdmin =
    activeStore?.ownerEmail.toLowerCase() === 'juliocporrasp1985@gmail.com' ||
    (session?.role === 'owner' &&
      session.userEmail.toLowerCase() === 'juliocporrasp1985@gmail.com');

  const showBottomBar =
    screen === 'shift_pos' ||
    screen === 'catalog_cleanup' ||
    screen === 'my_store' ||
    screen === 'super_admin';

  const storeSales = useMemo(() => {
    if (!activeStore) return [];
    return sales
      .filter((s) => s.storeId === activeStore.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [activeStore, sales]);

  const activeShift = useMemo(() => {
    if (!session?.shiftId) return null;
    return shifts.find((sh) => sh.id === session.shiftId) ?? null;
  }, [session, shifts]);

  const shiftSales = useMemo(() => {
    if (!activeStore) return [];
    if (session?.shiftId) {
      return storeSales.filter((s) => s.shiftId === session.shiftId);
    }
    return storeSales;
  }, [activeStore, session, storeSales]);

  const shiftTotal = useMemo(
    () => shiftSales.reduce((acc, s) => acc + s.amount, 0),
    [shiftSales]
  );

  // Phase 2 aggregation: group voice sales by normalized item name
  const topSellingItems = useMemo(() => {
    if (!activeStore) return [];
    const grouped = new Map<
      string,
      {
        key: string;
        name: string;
        count: number;
        totalRevenue: number;
        avgPrice: number;
        barcode: string | null;
      }
    >();
    for (const sale of storeSales) {
      const key = sale.itemName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
      const catalogMatch = catalog.find(
        (c) => c.storeId === activeStore.id && c.normalizedKey === key
      );
      const prev = grouped.get(key);
      if (prev) {
        const nextCount = prev.count + 1;
        const nextRev = prev.totalRevenue + sale.amount;
        grouped.set(key, {
          ...prev,
          count: nextCount,
          totalRevenue: nextRev,
          avgPrice: nextRev / nextCount,
          barcode: catalogMatch?.barcode ?? sale.barcode ?? prev.barcode,
        });
      } else {
        grouped.set(key, {
          key,
          name: catalogMatch?.name ?? sale.itemName,
          count: 1,
          totalRevenue: sale.amount,
          avgPrice: sale.amount,
          barcode: catalogMatch?.barcode ?? sale.barcode,
        });
      }
    }
    return Array.from(grouped.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
  }, [activeStore, catalog, storeSales]);

  const freeTrialUsed = stores.filter((s) => s.licensePlan === 'free_trial').length;

  async function handleOwnerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setOwnerError(null);
    if (!selectedEmail.trim()) {
      setOwnerError('Selecciona una cuenta Google del celular.');
      return;
    }
    if (!isValidPinFormat(ownerPin)) {
      setOwnerError('El PIN debe contener entre 4 y 6 dígitos.');
      return;
    }
    setOwnerBusy(true);
    try {
      if (ownerMode === 'register') {
        if (storeName.trim().length < 2) {
          setOwnerError('Ingresa el nombre de tu tienda.');
          return;
        }
        const res = await onRegisterOwner({
          email: selectedEmail.trim(),
          storeName: storeName.trim(),
          category: storeCategory,
          whatsapp: whatsapp.trim(),
          pin: ownerPin.trim(),
        });
        if (!res.ok) {
          setOwnerError(res.error ?? 'No se pudo registrar la tienda.');
        } else if (res.store) {
          setLastCreatedNote(
            `Tienda ${res.store.code} creada con hash PBKDF2 (${formatPinHashPreview(res.store.pinHash)})`
          );
          setOwnerPin('');
          setStoreName('');
        }
      } else {
        const res = await onLoginOwner({
          email: selectedEmail.trim(),
          pin: ownerPin.trim(),
        });
        if (!res.ok) {
          setOwnerError(res.error ?? 'Credenciales incorrectas.');
        } else {
          setOwnerPin('');
        }
      }
    } finally {
      setOwnerBusy(false);
    }
  }

  async function handleEmployeeSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEmpError(null);
    setEmpBusy(true);
    try {
      const res = await onLoginEmployee({
        storeCode: empCode.trim().toUpperCase(),
        employeeName: empName.trim(),
        pin: empPin.trim(),
      });
      if (!res.ok) {
        setEmpError(res.error ?? 'No se pudo iniciar el turno.');
      } else {
        setLastCreatedNote(null);
      }
    } finally {
      setEmpBusy(false);
    }
  }

  function submitVoiceText(textToParse: string) {
    setVoiceError(null);
    const parsed = parseVoiceSale(textToParse);
    if (!parsed) {
      setVoiceError('No entendí el monto. Prueba: "buzo, ochenta soles" o "polo 35".');
      return;
    }
    onRecordSale({
      rawVoiceText: parsed.rawText,
      itemName: parsed.itemName,
      amount: parsed.amount,
    });
    setVoiceInput('');
    setLastCreatedNote(`Venta guardada: ${parsed.itemName} · ${formatSoles(parsed.amount)}`);
  }

  function toggleSpeechCapture() {
    if (isListening) {
      setIsListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'Tu navegador no permite dictado directo; escribe la frase o pulsa un ejemplo debajo.'
      );
      return;
    }
    try {
      const recognition = new Ctor();
      recognition.lang = 'es-PE';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setIsListening(true);
      setVoiceError(null);

      recognition.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript ?? '';
        if (transcript) {
          setVoiceInput(transcript);
          submitVoiceText(transcript);
        }
      };
      recognition.onerror = () => {
        setVoiceError('No se captó audio. Puedes escribir o probar una frase rápida.');
        setIsListening(false);
      };
      recognition.onend = () => {
        setIsListening(false);
      };
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Error al abrir el micrófono.');
    }
  }

  function openBarcodeEditor(item: { key: string; name: string; barcode: string | null }) {
    setEditingItemKey(item.key);
    setStructuredNameDraft(item.name);
    if (item.barcode) {
      setBarcodeDraft(item.barcode);
    } else {
      const hash = Math.abs(
        Array.from(item.key).reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7)
      )
        .toString()
        .padStart(6, '0')
        .slice(0, 6);
      setBarcodeDraft(`7750${hash}9`);
    }
  }

  const whatsappCloseText = useMemo(() => {
    if (!activeStore) return '';
    return buildShiftWhatsappMessage({
      storeName: activeStore.name,
      storeCode: activeStore.code,
      employeeName: session?.displayName ?? 'Dueño',
      openedAt: activeShift?.openedAt ?? new Date().toISOString(),
      closedAt: new Date().toISOString(),
      totalSales: shiftTotal,
      saleCount: shiftSales.length,
      topLines: shiftSales
        .slice(0, 5)
        .map((s) => `${s.itemName}: ${formatSoles(s.amount)}`),
    });
  }, [activeShift, activeStore, session, shiftSales, shiftTotal]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.active),
    [employees]
  );

  return (
    <div className="flex flex-col items-center">
      {/* Compact quick-screen jump strip */}
      <div className="w-full max-w-[390px] mb-3 flex items-center gap-1 overflow-x-auto pb-1">
        {(
          [
            { id: 'role_selector', label: 'Inicio' },
            { id: 'owner_auth', label: 'Dueño' },
            { id: 'employee_auth', label: 'Colaborador' },
            { id: 'shift_pos', label: 'Caja' },
            { id: 'catalog_cleanup', label: 'Catálogo' },
            { id: 'my_store', label: 'Mi tienda' },
            { id: 'super_admin', label: 'Admin' },
            { id: 'license_blocked', label: 'Bloqueo' },
          ] as { id: SimulatorScreen; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => onScreenChange(tab.id)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              screen === tab.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Realistic Android Phone Frame */}
      <div className="w-full max-w-[390px] bg-slate-900 rounded-[40px] p-2.5 shadow-xl shadow-slate-900/15 border border-slate-800">
        <div className="bg-white rounded-[31px] overflow-hidden flex flex-col h-[700px] relative">
          {/* Android Status Bar */}
          <div className="h-7 px-5 flex items-center justify-between bg-white text-[11px] font-medium text-slate-500 shrink-0 select-none">
            <span className="tabular-nums">14:32</span>
            <div className="w-16 h-4 bg-slate-900 rounded-full" aria-hidden="true" />
            <span>5G · 92%</span>
          </div>

          {/* Screen Body */}
          <div className="flex-1 overflow-y-auto slim-scroll flex flex-col bg-[#F8FAFC]">
            {/* 1. ROLE SELECTOR (2 caminos claros) */}
            {screen === 'role_selector' && (
              <div className="flex-1 flex flex-col justify-between p-6 bg-white">
                <div className="pt-8">
                  <div className="w-12 h-12 rounded-2xl bg-[#ECF7F3] text-[#0E7C5B] flex items-center justify-center mb-5">
                    <Store className="w-6 h-6" />
                  </div>
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                    VozCaja POS
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Registra tus ventas hablando, lleva el control de turnos y envía el cierre por
                    WhatsApp al instante.
                  </p>
                  <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-2">
                    <span>Modo offline Firestore</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {freeTrialUsed}/{trialConfig.trialCap} cupos prueba
                    </span>
                  </div>
                </div>

                <div className="space-y-3 pb-4">
                  <button
                    onClick={() => {
                      setOwnerMode('register');
                      onScreenChange('owner_auth');
                    }}
                    className="w-full min-h-[58px] px-4 py-3.5 rounded-2xl bg-[#0E7C5B] hover:bg-[#0B6549] text-white flex items-center justify-between transition-colors text-left"
                  >
                    <div>
                      <div className="text-sm font-semibold">Soy dueño / Mi tienda</div>
                      <div className="text-[11px] text-emerald-100 mt-0.5">
                        Correo + PIN (o cuenta Google)
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    onClick={() => onScreenChange('employee_auth')}
                    className="w-full min-h-[58px] px-4 py-3.5 rounded-2xl bg-white hover:bg-slate-50 text-slate-900 border border-slate-200 flex items-center justify-between transition-colors text-left"
                  >
                    <div>
                      <div className="text-sm font-semibold">Soy colaborador / Turno</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Código de tienda + nombre + PIN
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
                  </button>
                </div>
              </div>
            )}

            {/* 2. OWNER AUTH & STORE REGISTRATION */}
            {screen === 'owner_auth' && (
              <div className="flex-1 flex flex-col p-5 bg-white">
                <button
                  onClick={() => onScreenChange('role_selector')}
                  className="self-start flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 py-1 mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Volver
                </button>

                <h2 className="text-xl font-bold text-slate-900">Acceso de dueño</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Usa tu cuenta Google del celular y un PIN protegido con PBKDF2-SHA256.
                </p>

                {/* Segmented tabs */}
                <div className="mt-4 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    onClick={() => {
                      setOwnerMode('register');
                      setOwnerError(null);
                    }}
                    className={`py-2 text-xs font-medium rounded-lg transition-colors ${
                      ownerMode === 'register'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Registrar tienda
                  </button>
                  <button
                    onClick={() => {
                      setOwnerMode('login');
                      setOwnerError(null);
                    }}
                    className={`py-2 text-xs font-medium rounded-lg transition-colors ${
                      ownerMode === 'login'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Ya tengo tienda
                  </button>
                </div>

                <form onSubmit={handleOwnerSubmit} className="mt-4 space-y-3 flex-1 flex flex-col">
                  {/* Direct practical Email input + optional Google picker */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Tu correo
                    </label>
                    <input
                      type="email"
                      value={selectedEmail}
                      onChange={(e) => setSelectedEmail(e.target.value)}
                      placeholder="tunegocio@gmail.com"
                      className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#0E7C5B]"
                    />
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="w-full py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 transition-colors"
                    >
                      Elegir cuenta Google del celular (opcional)
                    </button>
                  </div>

                  {ownerMode === 'register' && (
                    <>
                      <div className="text-[11px] text-slate-500 flex items-center justify-between px-1">
                        <span>Licencia inicial: Activa (free_trial)</span>
                        <span className="font-mono tabular-nums font-medium text-slate-700">
                          {freeTrialUsed} / {trialConfig.trialCap}
                        </span>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Nombre de la tienda
                        </label>
                        <input
                          type="text"
                          value={storeName}
                          onChange={(e) => setStoreName(e.target.value)}
                          placeholder="Ej. Bodega La Esperanza"
                          className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#0E7C5B]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Rubro
                          </label>
                          <select
                            value={storeCategory}
                            onChange={(e) =>
                              setStoreCategory(e.target.value as StoreDoc['category'])
                            }
                            className="w-full px-2.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#0E7C5B]"
                          >
                            <option value="Bodega">Bodega</option>
                            <option value="Tienda de ropa">Tienda de ropa</option>
                            <option value="Minimarket">Minimarket</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            WhatsApp
                          </label>
                          <input
                            type="tel"
                            value={whatsapp}
                            onChange={(e) => setWhatsapp(e.target.value)}
                            placeholder="994112233"
                            className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#0E7C5B] tabular-nums"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      PIN de negocio (4 a 6 dígitos)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={ownerPin}
                      onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, ''))}
                      placeholder={ownerMode === 'login' ? 'Demo: 1234' : 'Ej. 4580'}
                      className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 font-mono tracking-widest focus:outline-none focus:border-[#0E7C5B]"
                    />
                  </div>

                  {ownerError && (
                    <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                      {ownerError}
                    </p>
                  )}

                  <div className="mt-auto pt-3">
                    <button
                      type="submit"
                      disabled={ownerBusy}
                      className="w-full min-h-[48px] rounded-xl bg-[#0E7C5B] hover:bg-[#0B6549] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                    >
                      {ownerBusy
                        ? 'Calculando hash seguro...'
                        : ownerMode === 'register'
                        ? 'Crear tienda y código único'
                        : 'Entrar a mi tienda'}
                    </button>
                  </div>
                </form>

                {/* Simulated Android Credential Manager bottom sheet */}
                {pickerOpen && (
                  <div className="absolute inset-0 bg-slate-900/45 flex items-end z-20">
                    <div className="w-full bg-white rounded-t-3xl p-5 space-y-3 shadow-2xl">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">
                          Elegir cuenta Google
                        </h3>
                        <button
                          type="button"
                          onClick={() => setPickerOpen(false)}
                          className="p-1.5 text-slate-500 hover:text-slate-800"
                          aria-label="Cerrar selector"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {googleAccounts.map((acc) => (
                          <button
                            key={acc.email}
                            type="button"
                            onClick={() => {
                              setSelectedEmail(acc.email);
                              setPickerOpen(false);
                            }}
                            className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 rounded-lg px-2"
                          >
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                {acc.name}
                              </div>
                              <div className="text-[11px] text-slate-500">{acc.email}</div>
                            </div>
                            {selectedEmail === acc.email && (
                              <Check className="w-4 h-4 text-[#0E7C5B]" />
                            )}
                          </button>
                        ))}
                      </div>
                      <div className="pt-2 border-t border-slate-100 flex gap-2">
                        <input
                          type="email"
                          value={customEmail}
                          onChange={(e) => setCustomEmail(e.target.value)}
                          placeholder="Otro correo Gmail..."
                          className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#0E7C5B]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (customEmail.includes('@')) {
                              setSelectedEmail(customEmail.trim());
                              setCustomEmail('');
                              setPickerOpen(false);
                            }
                          }}
                          className="px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
                        >
                          Usar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. EMPLOYEE AUTH */}
            {screen === 'employee_auth' && (
              <div className="flex-1 flex flex-col p-5 bg-white">
                <button
                  onClick={() => onScreenChange('role_selector')}
                  className="self-start flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 py-1 mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Volver
                </button>

                <h2 className="text-xl font-bold text-slate-900">Ingreso de colaborador</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Se valida contra el hash del colaborador y abre tu turno con hora de entrada.
                </p>

                <form onSubmit={handleEmployeeSubmit} className="mt-5 space-y-3.5 flex-1 flex flex-col">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Código de tienda
                    </label>
                    <input
                      type="text"
                      value={empCode}
                      onChange={(e) => setEmpCode(e.target.value.toUpperCase())}
                      placeholder="Ej. BDC-482K"
                      className="w-full px-3 py-2.5 text-sm font-mono uppercase rounded-xl border border-slate-200 focus:outline-none focus:border-[#0E7C5B]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nombre del colaborador
                    </label>
                    <input
                      type="text"
                      value={empName}
                      onChange={(e) => setEmpName(e.target.value)}
                      placeholder="Ej. Lucía"
                      className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#0E7C5B]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      PIN personal
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={empPin}
                      onChange={(e) => setEmpPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="4 a 6 dígitos"
                      className="w-full px-3 py-2.5 text-sm font-mono tracking-widest rounded-xl border border-slate-200 focus:outline-none focus:border-[#0E7C5B]"
                    />
                  </div>

                  {empError && (
                    <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                      {empError}
                    </p>
                  )}

                  {/* Quiet helper list of active demo employees */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[11px] text-slate-500 mb-1.5">
                      Accesos de prueba (PIN 2468):
                    </div>
                    <div className="space-y-1">
                      {activeEmployees.slice(0, 3).map((emp) => {
                        const st = stores.find((s) => s.id === emp.storeId);
                        if (!st) return null;
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => {
                              setEmpCode(st.code);
                              setEmpName(emp.name);
                              setEmpPin('2468');
                              setEmpError(null);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 text-[11px] text-slate-700 flex items-center justify-between"
                          >
                            <span>
                              <span className="font-mono font-medium">{st.code}</span> · {emp.name}
                            </span>
                            <span className="text-[#0E7C5B] font-medium">Usar</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-auto pt-3">
                    <button
                      type="submit"
                      disabled={empBusy}
                      className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <UserCheck className="w-4 h-4" />
                      {empBusy ? 'Validando PIN...' : 'Iniciar turno'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* 4. LICENSE BLOCKED SCREEN */}
            {screen === 'license_blocked' && (
              <div className="flex-1 flex flex-col justify-center p-6 bg-white">
                <div className="w-12 h-12 rounded-2xl bg-red-50 text-[#B91C1C] flex items-center justify-center mb-4">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <h2 className="text-xl font-bold text-slate-900">Operación bloqueada</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  La licencia de{' '}
                  <span className="font-semibold text-slate-900">
                    {activeStore?.name ?? 'Bodega El Sol'}
                  </span>{' '}
                  ({activeStore?.code ?? 'BES-305M'}) está{' '}
                  <span className="font-semibold text-[#B91C1C]">
                    {activeStore?.licenseStatus === 'expired' ? 'expirada' : 'suspendida'}
                  </span>
                  . El registro de ventas queda pausado hasta reactivarla.
                </p>

                <div className="mt-5 py-3 border-y border-slate-100 text-xs text-slate-500 space-y-1">
                  <div>Plan: {activeStore?.licensePlan ?? 'free_trial'}</div>
                  <div>
                    Regla Firestore:{' '}
                    <span className="font-mono text-slate-700">storeHasActiveLicense() == false</span>
                  </div>
                </div>

                <a
                  href={buildWhatsappUrl(
                    trialConfig.supportWhatsapp,
                    `Hola, necesito reactivar la licencia de mi tienda ${activeStore?.name ?? 'demo'} (${activeStore?.code ?? 'BES-305M'}).`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-6 w-full min-h-[48px] rounded-xl bg-[#0E7C5B] hover:bg-[#0B6549] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  Contactar por WhatsApp
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  onClick={onLogout}
                  className="mt-2 w-full py-2.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Volver al inicio
                </button>
              </div>
            )}

            {/* 5. PHASE 1: SHIFT & VOICE SALE POS */}
            {screen === 'shift_pos' && activeStore && (
              <div className="flex-1 flex flex-col bg-[#F8FAFC]">
                {/* Header */}
                <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {activeStore.name}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <span className="font-mono">{activeStore.code}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{session?.displayName ?? 'Dueño'}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => onScreenChange('catalog_cleanup')}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#0E7C5B] bg-[#ECF7F3] rounded-lg whitespace-nowrap shrink-0 flex items-center gap-1"
                  >
                    <Barcode className="w-3.5 h-3.5" />
                    Fase 2
                  </button>
                </div>

                {/* Shift Total */}
                <div className="px-4 pt-4 pb-3 bg-white border-b border-slate-100">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Entrada:{' '}
                      {activeShift
                        ? new Date(activeShift.openedAt).toLocaleTimeString('es-PE', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Turno actual'}
                    </span>
                    <span className="tabular-nums">{shiftSales.length} ventas</span>
                  </div>
                  <div className="mt-1 text-3xl font-bold font-mono tracking-tight text-slate-900 tabular-nums">
                    {formatSoles(shiftTotal)}
                  </div>
                </div>

                {/* Sales List */}
                <div className="flex-1 overflow-y-auto slim-scroll px-4 py-3 space-y-2">
                  {lastCreatedNote && (
                    <div className="text-[11px] text-[#0E7C5B] bg-[#ECF7F3] rounded-lg px-3 py-1.5">
                      {lastCreatedNote}
                    </div>
                  )}

                  {shiftSales.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      Aún no hay ventas en este turno. Pulsa el micrófono o elige un ejemplo.
                    </div>
                  ) : (
                    shiftSales.map((sale) => (
                      <div
                        key={sale.id}
                        className="bg-white border border-slate-200/80 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {sale.itemName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            &ldquo;{sale.rawVoiceText}&rdquo; ·{' '}
                            {new Date(sale.createdAt).toLocaleTimeString('es-PE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        <div className="text-xs font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                          {formatSoles(sale.amount)}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Voice input thumb zone */}
                <div className="p-3.5 bg-white border-t border-slate-200 space-y-2.5">
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                    {SAMPLE_VOICE_PHRASES.map((phrase) => (
                      <button
                        key={phrase}
                        type="button"
                        onClick={() => submitVoiceText(phrase)}
                        className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-700 whitespace-nowrap shrink-0 transition-colors"
                      >
                        + {phrase}
                      </button>
                    ))}
                  </div>

                  {voiceError && (
                    <p className="text-[11px] text-[#B91C1C] leading-snug">{voiceError}</p>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={voiceInput}
                      onChange={(e) => setVoiceInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && voiceInput.trim()) {
                          e.preventDefault();
                          submitVoiceText(voiceInput);
                        }
                      }}
                      placeholder='Ej. "buzo, ochenta soles"'
                      className="flex-1 min-w-0 px-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#0E7C5B]"
                    />
                    <button
                      type="button"
                      onClick={() => submitVoiceText(voiceInput)}
                      disabled={!voiceInput.trim()}
                      aria-label="Registrar venta"
                      className="w-10 h-10 rounded-xl bg-slate-900 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleSpeechCapture}
                      aria-label={isListening ? 'Detener micrófono' : 'Dictar venta por voz'}
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        isListening
                          ? 'bg-[#B91C1C] text-white'
                          : 'bg-[#0E7C5B] hover:bg-[#0B6549] text-white'
                      }`}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setCloseSheetOpen(true)}
                      className="flex-1 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 transition-colors"
                    >
                      Cerrar turno y WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={onLogout}
                      aria-label="Cerrar sesión"
                      className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* WhatsApp Closing Bottom Sheet */}
                {closeSheetOpen && (
                  <div className="absolute inset-0 bg-slate-900/45 flex items-end z-20">
                    <div className="w-full bg-white rounded-t-3xl p-5 space-y-3 shadow-2xl">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">
                          Resumen de cierre
                        </h3>
                        <button
                          onClick={() => setCloseSheetOpen(false)}
                          className="p-1 text-slate-500"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <pre className="text-[11px] leading-relaxed bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 whitespace-pre-wrap font-sans text-slate-700 max-h-48 overflow-y-auto">
                        {whatsappCloseText}
                      </pre>
                      <a
                        href={buildWhatsappUrl(activeStore.whatsapp, whatsappCloseText)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => {
                          onCloseShift(true);
                          setCloseSheetOpen(false);
                        }}
                        className="w-full min-h-[46px] rounded-xl bg-[#0E7C5B] hover:bg-[#0B6549] text-white text-xs font-semibold flex items-center justify-center gap-2"
                      >
                        Enviar por WhatsApp y cerrar turno
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 6. PHASE 2: CATALOG CLEANUP */}
            {screen === 'catalog_cleanup' && activeStore && (
              <div className="flex-1 flex flex-col bg-[#F8FAFC]">
                <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
                  <button
                    onClick={() => onScreenChange('shift_pos')}
                    className="flex items-center gap-1 text-xs font-medium text-slate-700"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Caja
                  </button>
                  <span className="text-xs font-bold text-slate-900">
                    Orden asíncrono (Fase 2)
                  </span>
                  <span className="w-10" />
                </div>

                <div className="flex-1 overflow-y-auto slim-scroll p-4 space-y-2.5">
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Más vendidos por voz en <span className="font-semibold">{activeStore.name}</span>
                    . Asigna un código de barras/QR en tus ratos libres.
                  </p>

                  {topSellingItems.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      Registra ventas por voz primero para ordenar tu catálogo.
                    </div>
                  ) : (
                    topSellingItems.map((item) => (
                      <div
                        key={item.key}
                        className="bg-white border border-slate-200 rounded-xl p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-slate-900">{item.name}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {item.count} {item.count === 1 ? 'venta' : 'ventas'} ·{' '}
                              {formatSoles(item.totalRevenue)}
                            </div>
                          </div>
                          <button
                            onClick={() => openBarcodeEditor(item)}
                            className="text-[11px] font-medium text-[#0E7C5B] hover:underline shrink-0"
                          >
                            {item.barcode ? 'Editar QR' : 'Asignar QR'}
                          </button>
                        </div>

                        {item.barcode && editingItemKey !== item.key && (
                          <div className="pt-1 flex justify-center">
                            <BarcodeSvg code={item.barcode} height={28} />
                          </div>
                        )}

                        {editingItemKey === item.key && (
                          <div className="pt-2 border-t border-slate-100 space-y-2">
                            <input
                              type="text"
                              value={structuredNameDraft}
                              onChange={(e) => setStructuredNameDraft(e.target.value)}
                              placeholder="Nombre estructurado"
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                            />
                            <input
                              type="text"
                              value={barcodeDraft}
                              onChange={(e) => setBarcodeDraft(e.target.value)}
                              placeholder="EAN-13 o QR"
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200"
                            />
                            <div className="flex justify-center">
                              <BarcodeSvg code={barcodeDraft} height={26} />
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => {
                                  if (!barcodeDraft.trim()) return;
                                  onAssignBarcode({
                                    normalizedKey: item.key,
                                    itemName: structuredNameDraft.trim() || item.name,
                                    barcode: barcodeDraft.trim(),
                                    referencePrice: Number(item.avgPrice.toFixed(2)),
                                  });
                                  setEditingItemKey(null);
                                }}
                                className="flex-1 py-1.5 rounded-lg bg-[#0E7C5B] text-white text-xs font-medium"
                              >
                                Guardar SKU
                              </button>
                              <button
                                onClick={() => setEditingItemKey(null)}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 7. MI TIENDA (Código + Colaboradores) */}
            {screen === 'my_store' && activeStore && (
              <div className="flex-1 flex flex-col bg-[#F8FAFC]">
                <div className="px-4 py-3 bg-white border-b border-slate-200">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {activeStore.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Código: <span className="font-mono font-semibold text-slate-800">{activeStore.code}</span> · {activeStore.licensePlan} ({activeStore.licenseStatus})
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto slim-scroll p-4 space-y-3">
                  <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="text-xs font-semibold text-slate-900">Agregar colaborador</div>
                    <div className="grid grid-cols-[1fr_88px] gap-2">
                      <input
                        type="text"
                        value={newEmpName}
                        onChange={(e) => setNewEmpName(e.target.value)}
                        placeholder="Nombre"
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                      />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={newEmpPin}
                        onChange={(e) => setNewEmpPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="PIN"
                        className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200"
                      />
                    </div>
                    {newEmpError && <p className="text-[11px] text-[#B91C1C]">{newEmpError}</p>}
                    <button
                      type="button"
                      onClick={async () => {
                        setNewEmpError(null);
                        const res = await onAddEmployee(activeStore.id, newEmpName, newEmpPin);
                        if (!res.ok) {
                          setNewEmpError(res.error ?? 'Error al guardar colaborador.');
                        } else {
                          setNewEmpName('');
                          setNewEmpPin('');
                        }
                      }}
                      className="w-full py-2 rounded-lg bg-[#0E7C5B] text-white text-xs font-semibold"
                    >
                      Guardar colaborador
                    </button>
                  </div>

                  <div className="space-y-2">
                    {employees
                      .filter((e) => e.storeId === activeStore.id)
                      .map((emp) => (
                        <div
                          key={emp.id}
                          className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-semibold text-slate-900">{emp.name}</div>
                            <div className="text-[10.5px] text-slate-500">
                              {emp.active ? 'Habilitado' : 'Revocado'} · pinHash PBKDF2
                            </div>
                          </div>
                          <button
                            onClick={() => onToggleEmployeeActive(emp.id, !emp.active)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                              emp.active
                                ? 'bg-red-50 text-[#B91C1C]'
                                : 'bg-[#ECF7F3] text-[#0E7C5B]'
                            }`}
                          >
                            {emp.active ? 'Revocar' : 'Reactivar'}
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {/* 8. SUPER ADMIN INTEGRADO */}
            {screen === 'super_admin' && (
              <div className="flex-1 flex flex-col bg-[#F8FAFC]">
                <div className="px-4 py-3 bg-white border-b border-slate-200">
                  <div className="text-sm font-bold text-slate-900">Super Admin</div>
                  <div className="text-[11px] text-slate-500">
                    {stores.length} tiendas · {freeTrialUsed}/{trialConfig.trialCap} free_trial
                  </div>
                </div>

                <div className="px-4 pt-3 flex gap-1">
                  {(['all', 'free_trial', 'free'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setAdminPlanFilter(p)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                        adminPlanFilter === p
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {p === 'all' ? 'Todas' : p}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto slim-scroll p-4 space-y-2">
                  {stores
                    .filter((s) => adminPlanFilter === 'all' || s.licensePlan === adminPlanFilter)
                    .map((st) => (
                      <div
                        key={st.id}
                        className="bg-white border border-slate-200 rounded-xl p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {st.name} · <span className="font-mono">{st.code}</span>
                            </div>
                            <div className="text-[10.5px] text-slate-500 truncate">
                              {st.ownerEmail}
                            </div>
                          </div>
                          <span
                            className={`text-[10.5px] font-medium shrink-0 ${
                              st.licenseStatus === 'active'
                                ? 'text-[#0E7C5B]'
                                : 'text-[#B91C1C]'
                            }`}
                          >
                            {st.licenseStatus}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() =>
                              onUpdateLicense(
                                st.id,
                                st.licenseStatus === 'active' ? 'suspended' : 'active'
                              )
                            }
                            className="flex-1 py-1.5 text-[11px] font-medium rounded-lg bg-slate-900 text-white"
                          >
                            {st.licenseStatus === 'active' ? 'Suspender' : 'Activar'}
                          </button>
                          <button
                            onClick={() => onDeleteStore(st.id)}
                            aria-label="Eliminar tienda"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[#B91C1C]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Unified Material 3 Bottom Navigation Bar */}
          {showBottomBar && (
            <div className="h-14 bg-white border-t border-slate-200 grid grid-flow-col auto-cols-fr shrink-0 px-1">
              <button
                onClick={() => onScreenChange('shift_pos')}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  screen === 'shift_pos' ? 'text-[#0E7C5B]' : 'text-slate-500'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>Caja</span>
              </button>
              <button
                onClick={() => onScreenChange('catalog_cleanup')}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  screen === 'catalog_cleanup' ? 'text-[#0E7C5B]' : 'text-slate-500'
                }`}
              >
                <Barcode className="w-4 h-4" />
                <span>Catálogo</span>
              </button>
              <button
                onClick={() => onScreenChange('my_store')}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  screen === 'my_store' ? 'text-[#0E7C5B]' : 'text-slate-500'
                }`}
              >
                <Store className="w-4 h-4" />
                <span>Mi tienda</span>
              </button>
              {isSuperAdmin && (
                <button
                  onClick={() => onScreenChange('super_admin')}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                    screen === 'super_admin' ? 'text-[#0E7C5B]' : 'text-slate-500'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  <span>Admin</span>
                </button>
              )}
            </div>
          )}

          {/* Android Gesture Bar */}
          <div className="h-5 bg-white flex items-center justify-center shrink-0">
            <div className="w-28 h-1 rounded-full bg-slate-300" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );
}

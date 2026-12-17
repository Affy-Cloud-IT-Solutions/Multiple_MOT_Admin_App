import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { resetToLogin, isOnLoginScreen } from '../navigation/NavigationService';
import { isTokenExpired, msUntilAccessTokenRefresh, requestTokenRefresh, RefreshOutcome } from '../utils/authSession';

export interface Customer {
  id: string;
  _id?: string;
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  preferredContact: 'SMS' | 'Email' | 'WhatsApp';
  address?: string;
  createdDate: string;
  garageId?: string;
  garageIds?: string[];
  garageConsent?: boolean;
  garageConsentDate?: string;
}

export interface Vehicle {
  id: string;
  _id?: string;
  customerId: string;
  registrationNumber: string;
  make: string;
  model: string;
  year: string;
  motExpiryDate: string;
  lastServiceDate?: string;
  status: 'Active' | 'Sold' | 'Scrapped' | 'Pending' | 'Rejected';
  rejectionReason?: string;
}

export interface AlertNotification {
  id: string;
  _id?: string;
  type: 'NEW_VEHICLE' | 'SOLD' | 'BOOKED' | 'GARAGE_REGISTRATION' | string;
  customerName: string;
  customerId?: string;
  customerEmail?: string;
  customerMobile?: string;
  registrationNumber: string;
  makeModel: string;
  date: string;
  status: 'Pending' | 'Approved' | 'Acknowledged' | 'In Progress' | 'InProgress' | 'Completed' | 'Rejected' | 'Cancelled';
  serviceStartedAt?: string;
  serviceStartedBy?: string;
  serviceCompletedAt?: string;
  serviceCompletedBy?: string;
  serviceNotes?: string;
  rejectionReason?: string;
  garageId?: string;
  serviceName?: string;
  serviceId?: string;
  services?: { name: string; category?: string; price?: number; duration?: number }[];
  hasMot?: boolean;
  isDateOnly?: boolean;
  price?: number;
  duration?: number;
  slotTime?: string;
  slotNumber?: number;
  stationId?: string;
  stationName?: string;
  rescheduled?: boolean;
  cancellationReason?: string;
  invoiceId?: string;
  hasInvoice?: boolean;
  invoiceTotal?: number;
  paymentStatus?: 'Pending' | 'Paid' | 'Partially Paid';
  paidAt?: string | null;
  mobilityOption?: 'dropOff' | 'collectAndDeliver' | 'courtesyCar';
  deliveryFee?: number;
  engineBracket?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLog {
  id: string;
  date: string;
  activity: string;
  details: string;
}

export interface Garage {
  id: string;
  _id?: string;
  name: string;
  logoUrl?: string;
  images?: string[];
  address: string;
  city?: string;
  postcode?: string;
  latitude?: number;
  longitude?: number;
  vtsNumber?: string;
  motAuthorisedExaminerNumber?: string;
  businessRegistrationNumber?: string;
  legalDeclaration?: boolean;
  email: string;
  phone: string;
  openingTime?: string;
  closingTime?: string;
  description?: string;
  services?: any[];
  workingDays?: string[];
  slots?: string[];
  locationConfigured?: boolean;
  servicesConfigured?: boolean;
  documentsConfigured?: boolean;
  /** Setup steps to go through again after the whole application was rejected */
  redoSteps?: ('location' | 'services')[];
  /** Computed by the backend: which setup steps are done (location, services, documents) */
  profileCompletion?: { complete: boolean; steps: { location: boolean; services: boolean; documents: boolean }; missing: string[]; percent?: number };
  /** Approved AND profile complete - only then do customers see this garage */
  isVisibleToCustomers?: boolean;
  verificationStatus?: 'Pending' | 'Verified' | 'Rejected' | 'Expired';
  rejectionReason?: string;
  verificationDocuments?: { id?: string; _id?: string; name: string; fileUrl: string; documentType?: string; status?: 'Pending' | 'Verified' | 'Rejected'; rejectionReason?: string; verifiedAt?: string; uploadDate?: string }[];
  stations?: {
    id?: string;
    _id?: string;
    name: string;
    type?: string;
    slotDuration?: number;
    status: 'Pending' | 'Approved' | 'Rejected';
    requestedAt?: string;
    approvedAt?: string;
    rejectionReason?: string;
    isActive?: boolean;
  }[];
  rating?: number;
  distance?: number;
  status: 'Approved' | 'Pending' | 'Suspended' | 'Rejected' | 'Blacklisted';
  staffCount?: number;
  bookingsCount?: number;
  customerCount?: number;
  isClaimed?: boolean;
  isImported?: boolean;
  source?: 'EXCEL_IMPORT' | 'ORGANIC' | string;
  internalPhone?: string;
  claimToken?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'super_admin' | 'staff' | 'customer' | 'garage_admin';
  customerId?: string;
  garageId?: string;
}

export const isPlatformAdminRole = (role?: string | null): boolean => {
  const r = String(role || '').trim().toLowerCase();
  return r === 'admin' || r === 'super_admin';
};

export interface ServiceCcPricing {
  enabled: boolean;
  up_to_1200?: number;
  '1201_to_1500'?: number;
  '1501_to_2000'?: number;
  '2001_to_2400'?: number;
  '2401_to_3500'?: number;
  '3501_plus'?: number;
}

/** A Super Admin category with the services garages can offer in it (garage setup) */
export interface ServiceCatalogGroup {
  id: string;
  name: string;
  description?: string;
  icon: string;
  iconColor: string;
  iconBg: string;
  services: {
    id?: string;
    _id?: string;
    name: string;
    category: string;
    price: number;
    duration: number;
    description?: string;
    icon: string;
    ccPricing?: ServiceCcPricing;
  }[];
}

export interface ServicingTierPrice {
  interim: number;
  full: number;
  major: number;
  oilChange?: number;
}

export interface GaragePricing {
  pricingModel?: 'TIERED_CC' | 'FLAT';
  useOverride?: boolean;
  labourRates?: {
    mechanical: number;
    ev: number;
  };
  servicing?: any;
  servicingTiers: {
    up_to_1200: ServicingTierPrice;
    '1201_to_1500': ServicingTierPrice;
    '1501_to_2000': ServicingTierPrice;
    '2001_to_2400': ServicingTierPrice;
    '2401_to_3500': ServicingTierPrice;
    '3501_plus': ServicingTierPrice;
  };
  mot?: {
    enabled?: boolean;
    class4Standalone?: number;
    comboWithFullMajor?: number;
    comboWithInterim?: number;
  };
  delivery?: {
    dropOff?: { enabled: boolean; price: number; leadDays: number; maxMiles: number };
    collectAndDeliver?: { enabled: boolean; price: number; leadDays: number; maxMiles: number };
    courtesyCar?: { enabled: boolean; price: number; leadDays: number };
  };
  customProducts?: Array<{
    name: string;
    category?: string;
    price: number;
    description?: string;
    isActive?: boolean;
  }>;
}

export const DEFAULT_UK_BENCHMARK_PRICING: GaragePricing = {
  pricingModel: 'TIERED_CC',
  useOverride: true,
  labourRates: { mechanical: 60, ev: 75 },
  servicingTiers: {
    up_to_1200: { interim: 103, full: 123, major: 136, oilChange: 79 },
    '1201_to_1500': { interim: 112, full: 129, major: 143, oilChange: 85 },
    '1501_to_2000': { interim: 118, full: 136, major: 149, oilChange: 89 },
    '2001_to_2400': { interim: 124, full: 143, major: 162, oilChange: 99 },
    '2401_to_3500': { interim: 133, full: 149, major: 176, oilChange: 109 },
    '3501_plus': { interim: 149, full: 162, major: 189, oilChange: 129 },
  },
  mot: {
    enabled: true,
    class4Standalone: 54.85,
  },
  delivery: {
    dropOff: { enabled: true, price: 0, leadDays: 0, maxMiles: 15 },
    collectAndDeliver: { enabled: false, price: 15, leadDays: 1, maxMiles: 5 },
    courtesyCar: { enabled: false, price: 20, leadDays: 2 },
  },
  customProducts: [],
};

export interface ServiceCategory {
  id?: string;
  _id?: string;
  name: string;
  description?: string;
  icon: string;
  iconBg: string;
  iconColor: string;
  sortOrder?: number;
  isActive?: boolean;
  isDefault?: boolean;
}

export interface InventoryHistoryItem {
  _id?: string;
  action: 'CREATED' | 'RESTOCK' | 'USED_IN_JOB' | 'AUDIT_ADJUSTMENT' | 'MANUAL_EDIT' | 'DAMAGE_WASTE';
  quantityChange: number;
  quantityAfter: number;
  reason?: string;
  performedByName?: string;
  createdAt: string;
}

export interface DynamicInventoryCategory {
  _id: string;
  id?: string;
  garageId?: string;
  name: string;
  subCategories: string[];
  description?: string;
  isActive?: boolean;
}

export interface DynamicInventoryUnit {
  _id: string;
  id?: string;
  garageId?: string;
  name: string;
  description?: string;
  isActive?: boolean;
}

export interface InventoryItem {
  _id: string;
  id?: string;
  garageId: string;
  name: string;
  sku?: string;
  partNumber?: string;
  category: string;
  subCategory?: string;
  description?: string;
  brand?: string;
  unit: string;
  status: 'Active' | 'Inactive' | 'Out of Stock';
  quantity: number;
  minStockThreshold?: number;
  costPrice?: number;
  sellingPrice: number;
  isActive?: boolean;
  stockStatus?: 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Active' | 'Inactive';
  lastRestockedAt?: string;
  history?: InventoryHistoryItem[];
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryCategoryStat {
  _id: string;
  itemCount: number;
  totalQuantity: number;
  totalValue: number;
}

export interface InvoiceLineItem {
  _id?: string;
  itemType: 'SERVICE' | 'PART' | 'LABOUR' | 'OTHER';
  inventoryItemId?: string;
  partNumber?: string;
  description: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  totalPrice: number;
  stockDeducted?: boolean;
  deductedQuantity?: number;
}

export interface Invoice {
  _id: string;
  invoiceNumber: string;
  bookingId: string;
  garageId: any;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerMobile?: string;
  customerAddress?: string;
  registrationNumber: string;
  makeModel?: string;
  items: InvoiceLineItem[];
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  discountType?: 'FLAT' | 'PERCENT';
  discountValue?: number;
  discountAmount?: number;
  grandTotal: number;
  status: 'Draft' | 'Issued' | 'Paid' | 'Cancelled';
  paymentStatus: 'Pending' | 'Paid' | 'Partially Paid';
  paymentMethod: 'Card' | 'Cash' | 'Bank Transfer' | 'Online' | 'Pending';
  notes?: string;
  issuedAt?: string;
  paidAt?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryStats {
  totalItems: number;
  activeCount: number;
  inactiveCount: number;
  outOfStockCount: number;
  stockValue: number;
  totalStockUnits?: number;
  totalCostValue?: number;
  totalRetailValue?: number;
  potentialProfit?: number;
  lowStockCount?: number;
  inStockCount?: number;
  categories?: InventoryCategoryStat[];
  recentAdjustments?: any[];
}

interface DataContextType {
  customers: Customer[];
  vehicles: Vehicle[];
  alerts: AlertNotification[];
  audits: AuditLog[];
  garages: Garage[];
  serviceCategories: ServiceCategory[];
  fetchServiceCategories: () => Promise<ServiceCategory[]>;
  fetchServiceCatalog: () => Promise<ServiceCatalogGroup[]>;
  createServiceCategory: (catData: Partial<ServiceCategory>) => Promise<ServiceCategory>;
  updateServiceCategory: (categoryId: string, updates: Partial<ServiceCategory>) => Promise<ServiceCategory>;
  deleteServiceCategory: (categoryId: string) => Promise<void>;
  fetchPlatformServices: (params?: any) => Promise<any[]>;
  createPlatformService: (serviceData: any) => Promise<any>;
  deletePlatformService: (serviceId: string) => Promise<void>;
  fetchPendingCustomServices: () => Promise<any[]>;
  pendingCustomServicesCount: number;
  setPendingCustomServicesCount: React.Dispatch<React.SetStateAction<number>>;
  approveCustomService: (serviceId: string) => Promise<any>;
  rejectCustomService: (serviceId: string, reason?: string) => Promise<any>;
  selectCatalogServices: (garageId: string, selectedServices: any[]) => Promise<any>;
  token: string | null;
  refreshToken: string | null;
  setToken: (token: string | null) => void;
  setRefreshToken: (token: string | null) => void;
  setTokens: (accessToken: string | null, refreshToken: string | null) => void;
  refreshAccessToken: () => Promise<string | null>;
  /** Refreshes the session; only an 'invalid' outcome means the user must log in again */
  refreshSession: () => Promise<RefreshOutcome>;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  logout: () => Promise<void>;
  isLoggingOut: boolean;
  user: UserProfile | null;
  setUser: (user: UserProfile | null) => void;
  refreshData: (activeToken?: string | null) => Promise<void>;
  addCustomer: (customer: Omit<Customer, 'id' | 'createdDate'>) => Promise<string>;
  addVehicle: (vehicle: Omit<Vehicle, 'id'>) => Promise<void>;
  updateVehicleStatus: (vehicleId: string, status: 'Active' | 'Sold' | 'Scrapped' | 'Pending') => Promise<void>;
  addAlert: (alert: Omit<AlertNotification, 'id' | 'status' | 'date'> & { status?: 'Pending' | 'Approved' | 'Acknowledged' | 'Rejected', date?: string }) => Promise<void>;
  approveAlert: (alertId: string) => Promise<void>;
  acknowledgeAlert: (alertId: string) => Promise<void>;
  rejectAlert: (alertId: string, reason: string) => Promise<void>;
  startServiceBooking: (alertId: string) => Promise<void>;
  completeServiceBooking: (alertId: string, notes?: string) => Promise<void>;
  addAudit: (activity: string, details: string) => Promise<void>;
  createStaffAccount: (name: string, email: string, password: string) => Promise<void>;
  fetchStaffList: () => Promise<any[]>;
  deleteStaffAccount: (staffId: string) => Promise<void>;
  rescheduleBooking: (alertId: string, date: string, slot?: string) => Promise<void>;
  cancelBooking: (alertId: string, reason?: string) => Promise<void>;
  lookupVehicle: (vrn: string) => Promise<any>;
  fetchGarages: () => Promise<Garage[]>;
  updateGarageStatus: (garageId: string, status: string, verificationStatus?: string, rejectionReason?: string) => Promise<void>;
  updateGarageDocumentStatus: (garageId: string, docId: string, status: 'Verified' | 'Rejected' | 'Pending', rejectionReason?: string) => Promise<any>;
  updateGarageStationStatus: (garageId: string, stationId: string, status: 'Approved' | 'Rejected', rejectionReason?: string) => Promise<any>;
  updateGarageProfile: (garageId: string, updates: Partial<Garage>) => Promise<any>;
  currentGarage: Garage | null;
  fetchCurrentGarage: () => Promise<Garage | null>;
  uploadGarageDocument: (garageId: string, documentName: string, fileUrl: string, documentType?: string) => Promise<any>;
  submitCurrentGarageForReview: () => Promise<any>;
  fetchGarageServices: (garageId: string) => Promise<any>;
  fetchServiceCatalogTemplates: () => Promise<{ categories: string[]; templates: any[] }>;
  addGarageService: (garageId: string, serviceData: any) => Promise<any>;
  updateGarageService: (garageId: string, serviceId: string, updates: any) => Promise<any>;
  deleteGarageService: (garageId: string, serviceId: string) => Promise<any>;
  seedGarageDefaultServices: (garageId: string) => Promise<any>;
  isProfileMandatory: boolean;
  requireFullProfileForVisibility: boolean;
  isConciergeMode: boolean;
  bookingMode: 'CONCIERGE_CALL' | 'HYBRID' | 'DIRECT_ONLINE';
  conciergePhoneNumber: string;
  conciergeWhatsappNumber: string;
  conciergeEmail: string;
  hideDirectGaragePhone: boolean;
  getPlatformSettings: () => Promise<any>;
  updatePlatformSettings: (settingsOrBool: any) => Promise<any>;
  bulkImportGaragesExcel: (formData: any) => Promise<any>;
  bookingLeads: any[];
  fetchBookingLeads: (status?: string, search?: string) => Promise<any[]>;
  updateBookingLead: (id: string, payload: any) => Promise<any>;
  convertLeadToBooking: (id: string, bookingData: { bookingDate?: string; slotTime?: string; managerNotes?: string }) => Promise<any>;
  fetchGaragePricing: (garageId: string) => Promise<GaragePricing>;
  updateGaragePricing: (garageId: string, pricingData: any) => Promise<any>;
  calculateGarageQuote: (garageId: string, quoteParams: any) => Promise<any>;
  inventoryItems: InventoryItem[];
  inventoryStats: InventoryStats | null;
  loadingInventory: boolean;
  fetchInventory: (filters?: { search?: string; category?: string; status?: string }) => Promise<InventoryItem[]>;
  fetchInventoryStats: () => Promise<InventoryStats | null>;
  addInventoryItem: (item: Partial<InventoryItem>) => Promise<InventoryItem>;
  updateInventoryItem: (id: string, updates: Partial<InventoryItem>) => Promise<InventoryItem>;
  adjustInventoryStock: (id: string, delta: number, action?: string, reason?: string) => Promise<InventoryItem>;
  deleteInventoryItem: (id: string) => Promise<void>;
  fetchInventoryCategories: () => Promise<string[]>;
  dynamicCategories: DynamicInventoryCategory[];
  fetchDynamicCategories: () => Promise<DynamicInventoryCategory[]>;
  createDynamicCategory: (name: string, subCategories?: string[], description?: string) => Promise<DynamicInventoryCategory>;
  updateDynamicCategory: (id: string, updates: { name?: string; subCategories?: string[]; description?: string }) => Promise<DynamicInventoryCategory>;
  deleteDynamicCategory: (id: string) => Promise<void>;
  addSubCategoryToCategory: (categoryId: string, subCategory: string) => Promise<DynamicInventoryCategory>;
  removeSubCategoryFromCategory: (categoryId: string, subCategory: string) => Promise<DynamicInventoryCategory>;
  dynamicUnits: DynamicInventoryUnit[];
  fetchDynamicUnits: () => Promise<DynamicInventoryUnit[]>;
  createDynamicUnit: (name: string, description?: string) => Promise<DynamicInventoryUnit>;
  deleteDynamicUnit: (id: string) => Promise<void>;
  seedDefaultInventory: () => Promise<any>;
  fetchBookingInvoice: (bookingId: string) => Promise<{ invoice: Invoice | null; provisional?: any }>;
  saveBookingInvoice: (bookingId: string, invoicePayload: any) => Promise<{ invoice: Invoice; alert?: any }>;
  updateInvoicePayment: (invoiceId: string, paymentData: { paymentStatus: string; paymentMethod?: string; notes?: string }) => Promise<Invoice>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

// Local backend configuration:
// Wi-Fi IP (for physical mobile device & emulator on same network)
export const LOCAL_IP = '192.168.1.15';
// export const BASE_URL = `http://${LOCAL_IP}:5000/api`;
// export const BASE_URL = 'http://10.0.2.2:5000/api'; // Android Emulator alias
export const BASE_URL = 'https://api.ondoorcarservice.com/api'; // Production server
// export const BASE_URL = 'http://localhost:5000/api';

const parseJsonResponse = async (response: Response): Promise<any> => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    if (!response.ok) {
      throw new Error(`Server returned HTTP ${response.status} (${response.statusText || 'Error'})`);
    }
    throw new Error('Unexpected non-JSON response from server');
  }
};

const decodeToken = (tokenStr: string | null) => {
  if (!tokenStr) return null;
  try {
    const payload = tokenStr.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const raw = base64.replace(/[^A-Za-z0-9+/]/g, '');
    let output = '';
    let i = 0;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    
    while (i < raw.length) {
      const char1 = i < raw.length ? raw.charAt(i++) : '';
      const char2 = i < raw.length ? raw.charAt(i++) : '';
      const char3 = i < raw.length ? raw.charAt(i++) : '';
      const char4 = i < raw.length ? raw.charAt(i++) : '';

      const enc1 = char1 ? chars.indexOf(char1) : -1;
      const enc2 = char2 ? chars.indexOf(char2) : -1;
      const enc3 = char3 ? chars.indexOf(char3) : -1;
      const enc4 = char4 ? chars.indexOf(char4) : -1;

      if (enc1 === -1 || enc2 === -1) break;

      const chr1 = (enc1 << 2) | (enc2 >> 4);
      output += String.fromCharCode(chr1);

      if (enc3 !== -1) {
        const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
        output += String.fromCharCode(chr2);
      }
      if (enc4 !== -1 && enc3 !== -1) {
        const chr3 = ((enc3 & 3) << 6) | enc4;
        output += String.fromCharCode(chr3);
      }
    }
    return JSON.parse(output);
  } catch (error) {
    console.error('Error decoding token:', error);
    return null;
  }
};
 
export const DataProvider = ({ children }: { children: ReactNode }) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [alerts, setAlerts] = useState<AlertNotification[]>([]);
  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [garages, setGarages] = useState<Garage[]>([]);
  const [currentGarage, setCurrentGarage] = useState<Garage | null>(null);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [dynamicCategories, setDynamicCategories] = useState<DynamicInventoryCategory[]>([]);
  const [dynamicUnits, setDynamicUnits] = useState<DynamicInventoryUnit[]>([]);
  const [inventoryStats, setInventoryStats] = useState<InventoryStats | null>(null);
  const [loadingInventory, setLoadingInventory] = useState<boolean>(false);
  const [isProfileMandatory, setIsProfileMandatory] = useState<boolean>(false);
  const [bookingMode, setBookingMode] = useState<'CONCIERGE_CALL' | 'HYBRID' | 'DIRECT_ONLINE'>('CONCIERGE_CALL');
  const [conciergePhoneNumber, setConciergePhoneNumber] = useState<string>('9999999999');
  const [conciergeWhatsappNumber, setConciergeWhatsappNumber] = useState<string>('');
  const [conciergeEmail, setConciergeEmail] = useState<string>('');
  const [hideDirectGaragePhone, setHideDirectGaragePhone] = useState<boolean>(true);
  const [bookingLeads, setBookingLeads] = useState<any[]>([]);
  const [serviceCategories, setServiceCategories] = useState<ServiceCategory[]>([]);
  const [pendingCustomServicesCount, setPendingCustomServicesCount] = useState<number>(0);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [token, setTokenState] = useState<string | null>(null);
  const [refreshToken, setRefreshTokenState] = useState<string | null>(null);
  const [user, setUserState] = useState<UserProfile | null>(null);
  // Always hold the latest tokens. Callbacks read these instead of state captured in their closure, so a
  // stale callback can never send a refresh token that has already been rotated (which the server revokes).
  const tokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);

  const setRefreshToken = useCallback((newRefreshToken: string | null) => {
    refreshTokenRef.current = newRefreshToken;
    setRefreshTokenState(newRefreshToken);
    if (newRefreshToken) {
      AsyncStorage.setItem('user_refresh_token', newRefreshToken).catch(err => console.error(err));
    } else {
      AsyncStorage.removeItem('user_refresh_token').catch(err => console.error(err));
    }
  }, []);

  const setToken = useCallback((newToken: string | null) => {
    tokenRef.current = newToken;
    if (!newToken) refreshTokenRef.current = null;
    setTokenState(newToken);
    if (newToken) {
      AsyncStorage.setItem('user_token', newToken).catch(err => console.error(err));
    } else {
      AsyncStorage.removeItem('user_token').catch(err => console.error(err));
      AsyncStorage.removeItem('user_refresh_token').catch(err => console.error(err));
      AsyncStorage.removeItem('user_profile').catch(err => console.error(err));
      setRefreshTokenState(null);
      setUserState(null);
      setCustomers([]);
      setVehicles([]);
      setAudits([]);
      setAlerts([]);
      setGarages([]);
      setCurrentGarage(null);
    }
  }, []);

  const setTokens = useCallback((newToken: string | null, newRefreshToken: string | null) => {
    tokenRef.current = newToken;
    refreshTokenRef.current = newRefreshToken;
    setTokenState(newToken);
    setRefreshTokenState(newRefreshToken);
    if (newToken) {
      AsyncStorage.setItem('user_token', newToken).catch(err => console.error(err));
    } else {
      AsyncStorage.removeItem('user_token').catch(err => console.error(err));
    }
    if (newRefreshToken) {
      AsyncStorage.setItem('user_refresh_token', newRefreshToken).catch(err => console.error(err));
    } else {
      AsyncStorage.removeItem('user_refresh_token').catch(err => console.error(err));
    }
    if (!newToken && !newRefreshToken) {
      AsyncStorage.removeItem('user_profile').catch(err => console.error(err));
      setUserState(null);
      setCustomers([]);
      setVehicles([]);
      setAudits([]);
      setAlerts([]);
      setGarages([]);
      setCurrentGarage(null);
    }
  }, []);

  const setUser = useCallback((newUser: UserProfile | null) => {
    setUserState(newUser);
    if (newUser) {
      AsyncStorage.setItem('user_profile', JSON.stringify(newUser)).catch(err => console.error(err));
    } else {
      AsyncStorage.removeItem('user_profile').catch(err => console.error(err));
    }
  }, []);

  // Mutex/singleton to prevent multiple concurrent refresh calls
  const refreshPromiseRef = useRef<Promise<RefreshOutcome> | null>(null);
  const sessionExpiredAlertShownRef = useRef(false);

  const handleSessionExpired = useCallback(() => {
    if (!tokenRef.current && !refreshTokenRef.current) return;
    // Several requests can fail at once - clear the session and show the alert only once
    if (sessionExpiredAlertShownRef.current) return;
    sessionExpiredAlertShownRef.current = true;
    console.warn('[AUTH] Refresh token expired or revoked. Clearing session and navigating to login.');
    setTokens(null, null);
    setUser(null);
    // Already on Login (e.g. at launch): just clear the session, no popup
    if (isOnLoginScreen()) {
      sessionExpiredAlertShownRef.current = false;
      return;
    }
    resetToLogin();
    Alert.alert(
      'Session Expired',
      'Your session has expired. Please log in again to continue.',
      [{ text: 'OK', onPress: () => { sessionExpiredAlertShownRef.current = false; } }]
    );
  }, [setTokens, setUser]);

  /**
   * Exchanges the refresh token for a new access token (and rotated refresh token).
   * Only one refresh runs at a time; concurrent callers share its result. Tokens are stored on success.
   * The session is NOT cleared here - only an 'invalid' outcome should log the user out.
   */
  const refreshSession = useCallback(async (): Promise<RefreshOutcome> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const refreshTask = (async (): Promise<RefreshOutcome> => {
      try {
        const currentRefreshToken = refreshTokenRef.current || await AsyncStorage.getItem('user_refresh_token');
        console.log('[AUTH] Calling refresh token endpoint...');
        const outcome = await requestTokenRefresh(BASE_URL, currentRefreshToken);

        if (outcome.status === 'ok') {
          console.log('[AUTH] Access token refreshed successfully.');
          setTokens(outcome.accessToken, outcome.refreshToken);
          if (outcome.user) {
            setUserState(prev => ({ ...prev, ...outcome.user }));
            AsyncStorage.setItem('user_profile', JSON.stringify(outcome.user)).catch(e => console.error(e));
          }
        } else if (outcome.status === 'invalid') {
          console.warn('[AUTH] Refresh token rejected by server:', outcome.reason);
        } else {
          console.warn('[AUTH] Could not refresh token right now (keeping session):', outcome.reason);
        }
        return outcome;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = refreshTask;
    return refreshTask;
  }, [setTokens]);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    const outcome = await refreshSession();
    return outcome.status === 'ok' ? outcome.accessToken : null;
  }, [refreshSession]);

  const authFetch = useCallback(async (url: string, options: RequestInit = {}): Promise<Response> => {
    const rawHeaders: Record<string, string> = {};
    if (options.headers) {
      if (options.headers instanceof Headers) {
        options.headers.forEach((value, key) => { rawHeaders[key] = value; });
      } else if (Array.isArray(options.headers)) {
        options.headers.forEach(([k, v]) => { rawHeaders[k] = v; });
      } else {
        Object.assign(rawHeaders, options.headers);
      }
    }

    let activeToken = tokenRef.current || await AsyncStorage.getItem('user_token');
    const hasRefreshToken = !!(refreshTokenRef.current || await AsyncStorage.getItem('user_refresh_token'));

    // Refresh up front when the access token is (about to be) expired, instead of waiting for a 401
    if (hasRefreshToken && (!activeToken || isTokenExpired(activeToken))) {
      const outcome = await refreshSession();
      if (outcome.status === 'ok') {
        activeToken = outcome.accessToken;
      } else if (outcome.status === 'invalid') {
        handleSessionExpired();
      }
    }

    if (activeToken && !rawHeaders['Authorization']) {
      rawHeaders['Authorization'] = `Bearer ${activeToken}`;
    }

    let response = await fetch(url, { ...options, headers: rawHeaders });

    if (response.status === 401 && hasRefreshToken) {
      console.log(`[AUTH] 401 Unauthorized for ${url}. Attempting access token refresh...`);
      const outcome = await refreshSession();
      if (outcome.status === 'ok') {
        rawHeaders['Authorization'] = `Bearer ${outcome.accessToken}`;
        response = await fetch(url, { ...options, headers: rawHeaders });
      } else if (outcome.status === 'invalid') {
        // Only the refresh token being rejected ends the session - not an expired access token
        handleSessionExpired();
      }
      // 'transient': keep the session and return the 401; the next request retries the refresh
    }

    return response;
  }, [refreshSession, handleSessionExpired]);

  // Proactively refresh shortly before the access token expires, so screens that read `token`
  // directly always have a valid one. Transient failures are retried; a rejected refresh token ends the session.
  useEffect(() => {
    if (!token) return;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const delay = msUntilAccessTokenRefresh(token);
    if (delay === null) return;

    const runRefresh = async () => {
      const outcome = await refreshSession();
      if (outcome.status === 'invalid') {
        handleSessionExpired();
      } else if (outcome.status === 'transient') {
        retryTimer = setTimeout(runRefresh, 30 * 1000);
      }
    };
    const timer = setTimeout(runRefresh, delay);
    return () => {
      clearTimeout(timer);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [token, refreshSession, handleSessionExpired]);

  // Timers don't run while the app is in the background, so check again as soon as it comes back
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async nextState => {
      if (nextState !== 'active' || !refreshTokenRef.current) return;
      if (!tokenRef.current || isTokenExpired(tokenRef.current)) {
        const outcome = await refreshSession();
        if (outcome.status === 'invalid') handleSessionExpired();
      }
    });
    return () => subscription.remove();
  }, [refreshSession, handleSessionExpired]);

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      const activeRefreshToken = refreshTokenRef.current || await AsyncStorage.getItem('user_refresh_token');
      if (activeRefreshToken) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        await fetch(`${BASE_URL}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: activeRefreshToken }),
          signal: controller.signal,
        }).catch(err => console.warn('Logout request warning:', err));
        clearTimeout(timer);
      }
    } catch (e) {
      console.warn('Logout error:', e);
    } finally {
      setTokens(null, null);
      setUser(null);
      resetToLogin();
      setIsLoggingOut(false);
    }
  }, [refreshToken, setTokens, setUser]);

  const refreshData = useCallback(async (activeToken?: string | null) => {
    const currentToken = activeToken !== undefined ? activeToken : token;
    if (!currentToken) {
      console.log('[DATA CONTEXT] Skipping data fetch: No token provided.');
      return;
    }
    try {
      console.log(`[DATA CONTEXT] Fetching data from: ${BASE_URL}`);

      const decoded = decodeToken(currentToken);
      const role = decoded?.role || 'customer';
      const customerId = decoded?.customerId;

      console.log(`[DATA CONTEXT] Fetching data for role: ${role}`);

      if (isPlatformAdminRole(role)) {
        // Super Admin: fetches all garages, all platform customers, all vehicles, all audit logs, and pending custom services
        const [garagesRes, customersRes, vehiclesRes, auditsRes, pendingRes] = await Promise.all([
          authFetch(`${BASE_URL}/garages`),
          authFetch(`${BASE_URL}/customers`),
          authFetch(`${BASE_URL}/vehicles`),
          authFetch(`${BASE_URL}/audit`),
          authFetch(`${BASE_URL}/services/pending-custom`),
        ]);

        if (garagesRes.ok) {
          const garagesData = await garagesRes.json();
          setGarages(garagesData);
        }
        if (customersRes.ok) {
          const customersData = await customersRes.json();
          setCustomers(customersData);
        }
        if (vehiclesRes.ok) {
          const vehiclesData = await vehiclesRes.json();
          setVehicles(vehiclesData);
        }
        if (auditsRes.ok) {
          const auditsData = await auditsRes.json();
          setAudits(auditsData);
        }
        if (pendingRes && pendingRes.ok) {
          const pendingData = await pendingRes.json();
          setPendingCustomServicesCount(Array.isArray(pendingData.services) ? pendingData.services.length : 0);
        }
        setAlerts([]); // Super Admin has no personal garage action alerts
      } else if (role === 'staff' || role === 'garage_admin') {
        const activeGarageId = decoded?.garageId || user?.garageId;
        const isGarageAdmin = role === 'garage_admin';
        const fetchPromises: Promise<Response>[] = [
          authFetch(`${BASE_URL}/customers`),
          authFetch(`${BASE_URL}/vehicles`),
          isGarageAdmin ? authFetch(`${BASE_URL}/audit`) : Promise.resolve(new Response(JSON.stringify([]), { status: 200 })),
          authFetch(`${BASE_URL}/alerts`),
        ];

        if (activeGarageId) {
          fetchPromises.push(authFetch(`${BASE_URL}/garages/${activeGarageId}`));
          fetchPromises.push(authFetch(`${BASE_URL}/inventory/stats`));
          fetchPromises.push(authFetch(`${BASE_URL}/inventory`));
        }

        const results = await Promise.all(fetchPromises);
        const customersRes = results[0];
        const vehiclesRes = results[1];
        const auditsRes = results[2];
        const alertsRes = results[3];
        const garageRes = results[4];
        const inventoryStatsRes = results[5];
        const inventoryRes = results[6];

        if (customersRes && customersRes.ok) {
          const customersData = await customersRes.json();
          setCustomers(customersData);
        }
        if (vehiclesRes && vehiclesRes.ok) {
          const vehiclesData = await vehiclesRes.json();
          setVehicles(vehiclesData);
        }
        if (auditsRes && auditsRes.ok) {
          const auditsData = await auditsRes.json();
          setAudits(auditsData);
        }
        if (alertsRes && alertsRes.ok) {
          const alertsData = await alertsRes.json();
          const filteredAlerts = activeGarageId
            ? alertsData.filter((a: any) => !a.garageId || String(a.garageId) === String(activeGarageId))
            : alertsData;
          setAlerts(filteredAlerts);
        }
        if (garageRes && garageRes.ok) {
          const garageData = await garageRes.json();
          setCurrentGarage(garageData);
        }
        if (inventoryStatsRes && inventoryStatsRes.ok) {
          const statsData = await inventoryStatsRes.json();
          setInventoryStats(statsData.stats);
        }
        if (inventoryRes && inventoryRes.ok) {
          const invData = await inventoryRes.json();
          setInventoryItems(invData.items || []);
        }
      } else {
        // Customer: only fetch their own customer profile (which includes vehicles) and their alerts
        const promises = [
          authFetch(`${BASE_URL}/alerts`)
        ];
        if (customerId) {
          promises.push(authFetch(`${BASE_URL}/customers/${customerId}`));
        }

        const [alertsRes, customerRes] = await Promise.all(promises);

        if (alertsRes && alertsRes.ok) {
          const alertsData = await alertsRes.json();
          setAlerts(alertsData);
        }
        if (customerRes && customerRes.ok) {
          const customerData = await customerRes.json();
          setCustomers([customerData]);
          setVehicles(customerData.vehicles || []);
        }
        setAudits([]); // Clear audits for customer
      }

      // Sync platform governance setting
      try {
        const settingsRes = await authFetch(`${BASE_URL}/settings/platform`);
        if (settingsRes && settingsRes.ok) {
          const settingsData = await settingsRes.json();
          if (typeof settingsData.requireFullProfileForVisibility === 'boolean') {
            setIsProfileMandatory(settingsData.requireFullProfileForVisibility);
            AsyncStorage.setItem('platform_setting_require_full_profile', String(settingsData.requireFullProfileForVisibility)).catch(() => {});
          }
        }
      } catch (e) {}
    } catch (error) {
      console.error('[DATA CONTEXT] Error fetching backend data:', error);
    }
  }, [token, user?.garageId, authFetch]);

  // Read stored tokens on mount
  useEffect(() => {
    const initTokens = async () => {
      try {
        const storedToken = await AsyncStorage.getItem('user_token');
        const storedRefreshToken = await AsyncStorage.getItem('user_refresh_token');
        const storedUserJson = await AsyncStorage.getItem('user_profile');

        if (storedToken && !token) {
          tokenRef.current = storedToken;
          setTokenState(storedToken);
        }
        if (storedRefreshToken && !refreshToken) {
          refreshTokenRef.current = storedRefreshToken;
          setRefreshTokenState(storedRefreshToken);
        }
        if (storedUserJson && !user) {
          setUserState(JSON.parse(storedUserJson));
        }
        const storedSetting = await AsyncStorage.getItem('platform_setting_require_full_profile');
        if (storedSetting !== null) {
          setIsProfileMandatory(storedSetting === 'true');
        }
      } catch (e) {
        console.warn('Error reading stored tokens in DataContext:', e);
      }
    };
    initTokens();
  }, []);

  useEffect(() => {
    fetchServiceCategories();
    if (token) {
      refreshData();
    }
  }, [token]);

  const addCustomer = async (customerData: Omit<Customer, 'id' | 'createdDate'>): Promise<string> => {
    try {
      const response = await authFetch(`${BASE_URL}/customers`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(customerData)
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create customer');
      }
      await refreshData();
      return data.customer?.id || data.customer?._id || data.id || data._id || `c_${Date.now()}`;
    } catch (error) {
      console.error('[DATA CONTEXT] addCustomer error:', error);
      throw error;
    }
  };

  const addVehicle = async (vehicleData: Omit<Vehicle, 'id'>): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/vehicles`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(vehicleData)
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to add vehicle');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] addVehicle error:', error);
      throw error;
    }
  };

  const updateVehicleStatus = async (vehicleId: string, status: 'Active' | 'Sold' | 'Scrapped' | 'Pending'): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/vehicles/${vehicleId}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status })
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to update vehicle status');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] updateVehicleStatus error:', error);
      throw error;
    }
  };

  const addAlert = async (alertData: Omit<AlertNotification, 'id' | 'status' | 'date'> & { status?: 'Pending' | 'Approved' | 'Acknowledged' | 'Rejected', date?: string }): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(alertData)
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to submit notification');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] addAlert error:', error);
      throw error;
    }
  };

  const approveAlert = async (alertId: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts/${alertId}/approve`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        }
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to approve notification');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] approveAlert error:', error);
      throw error;
    }
  };

  const acknowledgeAlert = async (alertId: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts/${alertId}/acknowledge`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        }
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to acknowledge notification');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] acknowledgeAlert error:', error);
      throw error;
    }
  };

  const addAudit = async (activity: string, details: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/audit`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ activity, details })
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to log audit activity');
      }
      await refreshData();
    } catch (error) {
      // Audit logging is best-effort: never turn an action that already succeeded into an error for the user
      console.warn('[DATA CONTEXT] addAudit failed (action itself was not affected):', error);
    }
  };

  const createStaffAccount = async (name: string, email: string, password: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/auth/create-staff`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, email, password })
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create staff account');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] createStaffAccount error:', error);
      throw error;
    }
  };

  const fetchStaffList = async (): Promise<any[]> => {
    const decoded = decodeToken(token);
    const role = decoded?.role || user?.role || 'customer';
    if (role !== 'garage_admin') {
      console.log('[DATA CONTEXT] Skipping staff list fetch: Insufficient permissions (role is not garage_admin).');
      return [];
    }

    try {
      const response = await authFetch(`${BASE_URL}/auth/staff`, {
        method: 'GET',
        headers: { 
        }
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch staff list');
      }
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] fetchStaffList error:', error);
      throw error;
    }
  };

  const deleteStaffAccount = async (staffId: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/auth/staff/${staffId}`, {
        method: 'DELETE',
        headers: { 
        }
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete staff account');
      }
    } catch (error) {
      console.error('[DATA CONTEXT] deleteStaffAccount error:', error);
      throw error;
    }
  };

  const rescheduleBooking = async (alertId: string, date: string, slot?: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts/${alertId}/reschedule`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ date, slot })
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to reschedule booking');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] rescheduleBooking error:', error);
      throw error;
    }
  };

  const cancelBooking = async (alertId: string, reason?: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts/${alertId}/cancel`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: reason || '' })
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to cancel booking');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] cancelBooking error:', error);
      throw error;
    }
  };

  const rejectAlert = async (alertId: string, reason: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts/${alertId}/reject`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason })
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || 'Failed to reject booking request');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] rejectAlert error:', error);
      throw error;
    }
  };

  const startServiceBooking = async (alertId: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts/${alertId}/start-service`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        },
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || data.message || 'Failed to start service');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] startServiceBooking error:', error);
      throw error;
    }
  };

  const completeServiceBooking = async (alertId: string, notes?: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/alerts/${alertId}/complete-service`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ notes }),
      });
      if (!response.ok) {
        const data = await parseJsonResponse(response);
        throw new Error(data.error || data.message || 'Failed to complete service');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] completeServiceBooking error:', error);
      throw error;
    }
  };

  const lookupVehicle = async (vrn: string): Promise<any> => {
    let timeoutId: any = null;
    try {
      // authFetch adds the (refreshed) access token
      const headers: Record<string, string> = {};
      const controller = new AbortController();
      timeoutId = setTimeout(() => controller.abort(), 12000);

      const response = await authFetch(`${BASE_URL}/vehicles/dvla/${encodeURIComponent(vrn)}`, {
        method: 'GET',
        headers,
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      let data: any = {};
      try {
        data = await response.json();
      } catch (jsonErr) {
        // If server returned non-JSON (like 502/503/504 HTML error page)
        const busyErr: any = new Error('Government DVSA API is busy, please check again.');
        busyErr.isBusy = true;
        throw busyErr;
      }

      if (!response.ok) {
        // 404 Not Found or explicit VRN invalid -> Vehicle genuinely not found in DVSA registry
        if (
          response.status === 404 ||
          (response.status === 400 && data.error && (
            data.error.toLowerCase().includes('not found') ||
            data.error.toLowerCase().includes('invalid uk registration') ||
            data.error.toLowerCase().includes('invalid')
          ))
        ) {
          const notFoundErr: any = new Error('Vehicle details not found. Please check the registration plate and try again.');
          notFoundErr.isNotFound = true;
          throw notFoundErr;
        }

        // ANY 5xx status (500, 502, 503, 504) or DVSA/busy/unavailable error message -> DVSA is busy
        if (
          response.status >= 500 ||
          (data.error && (
            data.error.toLowerCase().includes('busy') ||
            data.error.toLowerCase().includes('dvsa') ||
            data.error.toLowerCase().includes('unavailable') ||
            data.error.toLowerCase().includes('timeout') ||
            data.error.toLowerCase().includes('temporarily')
          ))
        ) {
          const busyErr: any = new Error('Government DVSA API is busy, please check again.');
          busyErr.isBusy = true;
          throw busyErr;
        }

        const notFoundErr: any = new Error(data.error || 'Vehicle details not found. Please check the registration plate and try again.');
        notFoundErr.isNotFound = true;
        throw notFoundErr;
      }
      return data;
    } catch (error: any) {
      if (timeoutId) clearTimeout(timeoutId);
      console.error('[DATA CONTEXT] lookupVehicle error:', error);
      if (error.isNotFound || error.isBusy) {
        throw error;
      }

      const errMsg = (error?.message || '').toLowerCase();
      const errName = (error?.name || '').toLowerCase();
      const isNetworkFailure =
        errName === 'aborterror' ||
        errMsg.includes('network request failed') ||
        errMsg.includes('network') ||
        errMsg.includes('timeout') ||
        errMsg.includes('timed out') ||
        errMsg.includes('socket') ||
        errMsg.includes('connection') ||
        errMsg.includes('connect') ||
        errMsg.includes('fetch') ||
        errMsg.includes('offline') ||
        errMsg.includes('abort') ||
        errMsg.includes('failed to fetch') ||
        errMsg.includes('econnrefused') ||
        errMsg.includes('etimedout') ||
        errMsg.includes('json');

      if (isNetworkFailure) {
        const busyErr: any = new Error('Government DVSA API is busy, please check again.');
        busyErr.isBusy = true;
        throw busyErr;
      }

      // Default safe fallback for DVSA live lookup failures
      const busyErr: any = new Error('Government DVSA API is busy, please check again.');
      busyErr.isBusy = true;
      throw busyErr;
    }
  };

  const fetchGarages = async (): Promise<Garage[]> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages`, {
        headers: {
        }
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch garages');
      }
      setGarages(data);
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] fetchGarages error:', error);
      throw error;
    }
  };

  const updateGarageStatus = async (garageId: string, status: string, verificationStatus?: string, rejectionReason?: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, verificationStatus, rejectionReason })
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update garage status');
      }
      await refreshData();
    } catch (error) {
      console.error('[DATA CONTEXT] updateGarageStatus error:', error);
      throw error;
    }
  };

  const updateGarageDocumentStatus = async (garageId: string, docId: string, status: 'Verified' | 'Rejected' | 'Pending', rejectionReason?: string): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/documents/${docId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, rejectionReason })
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update document status');
      }
      await refreshData();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] updateGarageDocumentStatus error:', error);
      throw error;
    }
  };

  const updateGarageStationStatus = async (
    garageId: string,
    stationId: string,
    status: 'Approved' | 'Rejected',
    rejectionReason?: string
  ): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/stations/${stationId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, rejectionReason })
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || `Failed to ${status.toLowerCase()} station`);
      }
      await refreshData();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] updateGarageStationStatus error:', error);
      throw error;
    }
  };

  const updateGarageProfile = async (garageId: string, updates: Partial<Garage>): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates)
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update garage profile');
      }
      await refreshData();
      return data.garage;
    } catch (error) {
      console.error('[DATA CONTEXT] updateGarageProfile error:', error);
      throw error;
    }
  };

  const fetchCurrentGarage = useCallback(async (): Promise<Garage | null> => {
    const garageId = user?.garageId || (decodeToken(token)?.garageId);
    if (!garageId) return null;
    try {
      const res = await authFetch(`${BASE_URL}/garages/${garageId}`);
      if (res.ok) {
        const data = await res.json();
        setCurrentGarage(data);
        return data;
      }
    } catch (e) {
      console.error('[DATA CONTEXT] fetchCurrentGarage error:', e);
    }
    return null;
  }, [user?.garageId, token, authFetch]);

  const uploadGarageDocument = async (garageId: string, documentName: string, fileUrl: string, documentType?: string) => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/upload-documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ documentName, fileUrl, documentType })
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to upload document');
      }
      await fetchCurrentGarage();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] uploadGarageDocument error:', error);
      throw error;
    }
  };

  const submitCurrentGarageForReview = async () => {
    try {
      const garageId = user?.garageId || (decodeToken(token)?.garageId);
      if (!garageId) throw new Error('No garage associated with this account');
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/submit-for-review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        }
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to submit garage for review');
      }
      await fetchCurrentGarage();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] submitCurrentGarageForReview error:', error);
      throw error;
    }
  };

  const fetchGarageServices = useCallback(async (garageId: string): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/services`);
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch services');
      }
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] fetchGarageServices error:', error);
      throw error;
    }
  }, [authFetch]);

  const fetchServiceCatalogTemplates = async (): Promise<{ categories: string[]; templates: any[] }> => {
    try {
      const response = await fetch(`${BASE_URL}/garages/templates/catalog`);
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch catalog templates');
      }
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] fetchServiceCatalogTemplates error:', error);
      return {
        categories: ['MOT', 'Servicing', 'Repairs', 'Tyre replacement', 'Diagnostics', 'Brakes', 'Exhaust', 'Custom'],
        templates: [
          { name: 'MOT Test (Class 4)', category: 'MOT', price: 45, duration: 45, description: 'Standard Class 4 MOT Test for cars and light vans.' },
          { name: 'Full Service', category: 'Servicing', price: 155, duration: 120, description: 'Comprehensive 50+ point inspection & fluid change.' },
          { name: 'Interim Service', category: 'Servicing', price: 85, duration: 60, description: 'Essential oil & filter replacement with 25-point safety check.' },
          { name: 'Engine Diagnostic & Scan', category: 'Diagnostics', price: 50, duration: 45, description: 'Full OBD2 computerized diagnostics scan.' },
          { name: 'Front Brake Pads & Discs', category: 'Brakes', price: 130, duration: 60, description: 'Supply & fitment of front brake pads & discs.' },
          { name: 'Tyre Replacement & Balancing', category: 'Tyre replacement', price: 65, duration: 45, description: 'New tyre supply, fitment, and precision balancing.' },
          { name: 'Exhaust Inspection & Repair', category: 'Exhaust', price: 75, duration: 60, description: 'Exhaust leak detection and silencer repair.' }
        ]
      };
    }
  };

  const addGarageService = async (garageId: string, serviceData: any): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/services`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(serviceData)
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to add service');
      }
      await refreshData();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] addGarageService error:', error);
      throw error;
    }
  };

  const updateGarageService = async (garageId: string, serviceId: string, updates: any): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/services/${serviceId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates)
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update service');
      }
      await refreshData();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] updateGarageService error:', error);
      throw error;
    }
  };

  const deleteGarageService = async (garageId: string, serviceId: string): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/services/${serviceId}`, {
        method: 'DELETE',
        headers: {
        }
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete service');
      }
      await refreshData();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] deleteGarageService error:', error);
      throw error;
    }
  };

  const seedGarageDefaultServices = async (garageId: string): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/services/seed-defaults`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        }
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to initialize default services');
      }
      await refreshData();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] seedGarageDefaultServices error:', error);
      throw error;
    }
  };

  const fetchServiceCategories = useCallback(async (): Promise<ServiceCategory[]> => {
    try {
      const response = await authFetch(`${BASE_URL}/service-categories`);
      if (response.ok) {
        const data = await parseJsonResponse(response);
        const list = Array.isArray(data.categories) ? data.categories : [];
        setServiceCategories(list);
        return list;
      }
      return [];
    } catch (error) {
      console.error('[DATA CONTEXT] fetchServiceCategories error:', error);
      return [];
    }
  }, [authFetch]);

  const fetchServiceCatalog = useCallback(async (): Promise<ServiceCatalogGroup[]> => {
    try {
      const response = await authFetch(`${BASE_URL}/services/catalog-grouped?forGarage=true`);
      if (response.ok) {
        const data = await parseJsonResponse(response);
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          return data.categories;
        }
      }
      const altRes = await authFetch(`${BASE_URL}/service-categories/catalog`);
      const altData = await altRes.json().catch(() => ({}));
      if (Array.isArray(altData.categories) && altData.categories.length > 0) {
        return altData.categories;
      }
      // Direct fallback to /services?all=true to ensure all platform catalog services are shown
      const sRes = await authFetch(`${BASE_URL}/services?all=true`);
      if (sRes.ok) {
        const sData = await sRes.json();
        const list = Array.isArray(sData.services) ? sData.services : [];
        if (list.length > 0) {
          const groupMap = new Map();
          list.forEach((s: any) => {
            const cat = (s.category || 'General').trim();
            if (!groupMap.has(cat)) {
              groupMap.set(cat, {
                id: `cat_${cat.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
                name: cat,
                description: `${cat} automotive services`,
                icon: s.icon || 'wrench',
                iconColor: s.iconColor || '#1677FF',
                iconBg: s.iconBg || '#1677FF15',
                services: [],
              });
            }
            groupMap.get(cat).services.push({
              id: s._id || s.id,
              _id: s._id || s.id,
              name: s.name || s.title,
              title: s.title || s.name,
              category: cat,
              price: s.price !== undefined ? Number(s.price) : 45,
              duration: s.duration !== undefined ? Number(s.duration) : 45,
              description: s.description || '',
              icon: s.icon,
              iconColor: s.iconColor,
              iconBg: s.iconBg,
            });
          });
          return Array.from(groupMap.values());
        }
      }
      return [];
    } catch (e) {
      console.error('[DATA CONTEXT] fetchServiceCatalog error:', e);
      return [];
    }
  }, [authFetch]);

  const createServiceCategory = useCallback(async (catData: Partial<ServiceCategory>): Promise<ServiceCategory> => {
    try {
      const response = await authFetch(`${BASE_URL}/service-categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(catData),
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create service category');
      }
      await fetchServiceCategories();
      return data.category;
    } catch (error) {
      console.error('[DATA CONTEXT] createServiceCategory error:', error);
      throw error;
    }
  }, [authFetch, fetchServiceCategories]);

  const updateServiceCategory = useCallback(async (categoryId: string, updates: Partial<ServiceCategory>): Promise<ServiceCategory> => {
    try {
      const response = await authFetch(`${BASE_URL}/service-categories/${categoryId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update service category');
      }
      await fetchServiceCategories();
      return data.category;
    } catch (error) {
      console.error('[DATA CONTEXT] updateServiceCategory error:', error);
      throw error;
    }
  }, [authFetch, fetchServiceCategories]);

  const deleteServiceCategory = useCallback(async (categoryId: string): Promise<void> => {
    try {
      const response = await authFetch(`${BASE_URL}/service-categories/${categoryId}`, {
        method: 'DELETE',
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete service category');
      }
      await fetchServiceCategories();
    } catch (error) {
      console.error('[DATA CONTEXT] deleteServiceCategory error:', error);
      throw error;
    }
  }, [authFetch, fetchServiceCategories]);

  const fetchPlatformServices = useCallback(async (params?: any): Promise<any[]> => {
    try {
      const query = new URLSearchParams(params || {}).toString();
      const url = `${BASE_URL}/services${query ? `?${query}` : ''}`;
      const response = await authFetch(url);
      if (response.ok) {
        const data = await parseJsonResponse(response);
        return Array.isArray(data.services) ? data.services : [];
      }
      return [];
    } catch (e) {
      console.error('[DATA CONTEXT] fetchPlatformServices error:', e);
      return [];
    }
  }, [authFetch]);

  const createPlatformService = useCallback(async (serviceData: any): Promise<any> => {
    const response = await authFetch(`${BASE_URL}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(serviceData),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to create platform service');
    }
    return data.service;
  }, [authFetch]);

  const deletePlatformService = useCallback(async (serviceId: string): Promise<void> => {
    const response = await authFetch(`${BASE_URL}/services/${serviceId}`, {
      method: 'DELETE',
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to delete service');
    }
  }, [authFetch]);

  const fetchPendingCustomServices = useCallback(async (): Promise<any[]> => {
    try {
      const response = await authFetch(`${BASE_URL}/services/pending-custom`);
      if (response.ok) {
        const data = await parseJsonResponse(response);
        const list = Array.isArray(data.services) ? data.services : [];
        setPendingCustomServicesCount(list.length);
        return list;
      }
      return [];
    } catch (e) {
      console.error('[DATA CONTEXT] fetchPendingCustomServices error:', e);
      return [];
    }
  }, [authFetch]);

  const approveCustomService = useCallback(async (serviceId: string): Promise<any> => {
    const response = await authFetch(`${BASE_URL}/services/${serviceId}/approve`, {
      method: 'PUT',
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to approve custom service');
    }
    setPendingCustomServicesCount(prev => Math.max(0, prev - 1));
    return data;
  }, [authFetch]);

  const rejectCustomService = useCallback(async (serviceId: string, reason?: string): Promise<any> => {
    const response = await authFetch(`${BASE_URL}/services/${serviceId}/reject`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason || 'Does not meet criteria' }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to reject custom service');
    }
    setPendingCustomServicesCount(prev => Math.max(0, prev - 1));
    return data;
  }, [authFetch]);

  const selectCatalogServices = useCallback(async (garageId: string, selectedServices: any[]): Promise<any> => {
    const response = await authFetch(`${BASE_URL}/garages/${garageId}/services/select-catalog`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedServices }),
    });
    const data = await parseJsonResponse(response);
    if (!response.ok) {
      throw new Error(data.error || 'Failed to save selected services');
    }
    if (Array.isArray(data.services)) {
      setCurrentGarage((prev) =>
        prev && String(prev._id || prev.id) === String(garageId)
          ? { ...prev, services: data.services, servicesConfigured: true }
          : prev
      );
      setGarages((prev) =>
        prev.map((g) =>
          String(g._id || g.id) === String(garageId)
            ? { ...g, services: data.services, servicesConfigured: true }
            : g
        )
      );
    }
    return data;
  }, [authFetch]);

  const getPlatformSettings = useCallback(async (): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/settings/platform`);
      if (response && response.ok) {
        const data = await response.json();
        if (data) {
          if (typeof data.requireFullProfileForVisibility === 'boolean') {
            setIsProfileMandatory(data.requireFullProfileForVisibility);
            await AsyncStorage.setItem('platform_setting_require_full_profile', String(data.requireFullProfileForVisibility));
          }
          if (data.bookingMode) setBookingMode(data.bookingMode);
          if (data.conciergePhoneNumber) setConciergePhoneNumber(data.conciergePhoneNumber);
          if (data.conciergeWhatsappNumber !== undefined) setConciergeWhatsappNumber(data.conciergeWhatsappNumber);
          if (data.conciergeEmail !== undefined) setConciergeEmail(data.conciergeEmail);
          if (typeof data.hideDirectGaragePhone === 'boolean') setHideDirectGaragePhone(data.hideDirectGaragePhone);
          return data;
        }
      }
    } catch (e) {
      // Remote server gracefully handled via local cache
    }
    const cached = await AsyncStorage.getItem('platform_setting_require_full_profile');
    const val = cached === 'true';
    setIsProfileMandatory(val);
    return {
      requireFullProfileForVisibility: val,
      bookingMode,
      conciergePhoneNumber,
      conciergeWhatsappNumber,
      conciergeEmail,
      hideDirectGaragePhone,
    };
  }, [authFetch, bookingMode, conciergePhoneNumber, conciergeWhatsappNumber, conciergeEmail, hideDirectGaragePhone]);

  const updatePlatformSettings = useCallback(async (payload: any): Promise<any> => {
    const bodyPayload = typeof payload === 'boolean'
      ? { requireFullProfileForVisibility: payload }
      : payload;

    if (bodyPayload.requireFullProfileForVisibility !== undefined) {
      setIsProfileMandatory(bodyPayload.requireFullProfileForVisibility);
      await AsyncStorage.setItem('platform_setting_require_full_profile', String(bodyPayload.requireFullProfileForVisibility));
    }
    if (bodyPayload.isConciergeMode !== undefined) {
      const mode = bodyPayload.isConciergeMode ? 'CONCIERGE_CALL' : 'DIRECT_ONLINE';
      setBookingMode(mode);
      setHideDirectGaragePhone(Boolean(bodyPayload.isConciergeMode));
      bodyPayload.bookingMode = mode;
      bodyPayload.hideDirectGaragePhone = Boolean(bodyPayload.isConciergeMode);
    }
    if (bodyPayload.bookingMode) setBookingMode(bodyPayload.bookingMode);
    if (bodyPayload.conciergePhoneNumber) setConciergePhoneNumber(bodyPayload.conciergePhoneNumber);
    if (bodyPayload.conciergeWhatsappNumber !== undefined) setConciergeWhatsappNumber(bodyPayload.conciergeWhatsappNumber);
    if (bodyPayload.conciergeEmail !== undefined) setConciergeEmail(bodyPayload.conciergeEmail);
    if (typeof bodyPayload.hideDirectGaragePhone === 'boolean') setHideDirectGaragePhone(bodyPayload.hideDirectGaragePhone);

    try {
      const response = await authFetch(`${BASE_URL}/settings/platform`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (response && response.ok) {
        const data = await response.json();
        return data;
      }
    } catch (e) {
      // Server gracefully handled via local cache
    }
    return bodyPayload;
  }, [authFetch]);

  const bulkImportGaragesExcel = useCallback(async (formData: any): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/bulk-import-excel`, {
        method: 'POST',
        body: formData,
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to import garages from spreadsheet');
      }
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] bulkImportGaragesExcel error:', error);
      throw error;
    }
  }, [authFetch]);

  const fetchBookingLeads = useCallback(async (status?: string, search?: string): Promise<any[]> => {
    try {
      const queryParams = new URLSearchParams();
      if (status && status !== 'ALL') queryParams.append('status', status);
      if (search) queryParams.append('search', search);

      const response = await authFetch(`${BASE_URL}/leads?${queryParams.toString()}`);
      const data = await parseJsonResponse(response);
      if (response.ok && Array.isArray(data.leads)) {
        setBookingLeads(data.leads);
        return data.leads;
      }
      return [];
    } catch (error) {
      console.error('[DATA CONTEXT] fetchBookingLeads error:', error);
      return [];
    }
  }, [authFetch]);

  const updateBookingLead = useCallback(async (id: string, payload: any): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/leads/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update lead');
      }
      const updated = data.lead;
      setBookingLeads((prev) => prev.map((l) => (l._id === id ? updated : l)));
      return updated;
    } catch (error) {
      console.error('[DATA CONTEXT] updateBookingLead error:', error);
      throw error;
    }
  }, [authFetch]);

  const convertLeadToBooking = useCallback(async (id: string, bookingData: { bookingDate?: string; slotTime?: string; managerNotes?: string }): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/leads/${id}/convert-to-booking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingData),
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to convert lead to booking');
      }
      if (data.lead) {
        setBookingLeads((prev) => prev.map((l) => (l._id === id || l.id === id ? data.lead : l)));
      }
      await refreshData();
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] convertLeadToBooking error:', error);
      throw error;
    }
  }, [authFetch, refreshData]);

  const fetchGaragePricing = useCallback(async (garageId: string): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/pricing`);
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch garage pricing');
      }
      return data.pricing;
    } catch (error) {
      console.error('[DATA CONTEXT] fetchGaragePricing error:', error);
      throw error;
    }
  }, [authFetch]);

  const updateGaragePricing = useCallback(async (garageId: string, pricingData: any): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/pricing`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pricingData),
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update garage pricing');
      }
      if (data.pricing || Array.isArray(data.services)) {
        setCurrentGarage((prev) =>
          prev && String(prev._id || prev.id) === String(garageId)
            ? {
                ...prev,
                ...(data.pricing ? { pricing: data.pricing } : {}),
                ...(Array.isArray(data.services) ? { services: data.services, servicesConfigured: true } : {}),
              }
            : prev
        );
        setGarages((prev) =>
          prev.map((g) =>
            String(g._id || g.id) === String(garageId)
              ? {
                  ...g,
                  ...(data.pricing ? { pricing: data.pricing } : {}),
                  ...(Array.isArray(data.services) ? { services: data.services, servicesConfigured: true } : {}),
                }
              : g
          )
        );
      }
      return data;
    } catch (error) {
      console.error('[DATA CONTEXT] updateGaragePricing error:', error);
      throw error;
    }
  }, [authFetch]);

  const calculateGarageQuote = useCallback(async (garageId: string, quoteParams: any): Promise<any> => {
    try {
      const response = await authFetch(`${BASE_URL}/garages/${garageId}/calculate-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(quoteParams),
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to calculate garage quote');
      }
      return data?.quote || data;
    } catch (error) {
      console.error('[DATA CONTEXT] calculateGarageQuote error:', error);
      throw error;
    }
  }, [authFetch]);

  // Inventory Management API Calls
  const fetchInventory = useCallback(async (filters?: { search?: string; category?: string; status?: string }): Promise<InventoryItem[]> => {
    try {
      setLoadingInventory(true);
      const queryParams = new URLSearchParams();
      if (filters?.search) queryParams.append('search', filters.search);
      if (filters?.category && filters.category !== 'ALL') queryParams.append('category', filters.category);
      if (filters?.status && filters.status !== 'all') queryParams.append('status', filters.status);

      const qs = queryParams.toString();
      const url = `${BASE_URL}/inventory${qs ? `?${qs}` : ''}`;
      const res = await authFetch(url);
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch inventory');
      }
      const items = Array.isArray(data.data) ? data.data : [];
      setInventoryItems(items);
      return items;
    } catch (err) {
      console.error('[DATA CONTEXT] fetchInventory error:', err);
      throw err;
    } finally {
      setLoadingInventory(false);
    }
  }, [authFetch]);

  const fetchInventoryStats = useCallback(async (): Promise<InventoryStats | null> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/stats`);
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch inventory stats');
      }
      const stats = data.stats || null;
      setInventoryStats(stats);
      return stats;
    } catch (err) {
      console.error('[DATA CONTEXT] fetchInventoryStats error:', err);
      return null;
    }
  }, [authFetch]);

  const addInventoryItem = useCallback(async (itemData: Partial<InventoryItem>): Promise<InventoryItem> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(itemData),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to add inventory item');
      }
      const newItem = data.data;
      setInventoryItems((prev) => [newItem, ...prev]);
      fetchInventoryStats().catch(() => {});
      return newItem;
    } catch (err) {
      console.error('[DATA CONTEXT] addInventoryItem error:', err);
      throw err;
    }
  }, [authFetch, fetchInventoryStats]);

  const updateInventoryItem = useCallback(async (id: string, updates: Partial<InventoryItem>): Promise<InventoryItem> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update inventory item');
      }
      const updated = data.data;
      setInventoryItems((prev) => prev.map((item) => (item._id === id || item.id === id ? updated : item)));
      fetchInventoryStats().catch(() => {});
      return updated;
    } catch (err) {
      console.error('[DATA CONTEXT] updateInventoryItem error:', err);
      throw err;
    }
  }, [authFetch, fetchInventoryStats]);

  const adjustInventoryStock = useCallback(async (id: string, delta: number, action = 'RESTOCK', reason = ''): Promise<InventoryItem> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/${id}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta, action, reason }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to adjust stock');
      }
      const updated = data.data;
      setInventoryItems((prev) => prev.map((item) => (item._id === id || item.id === id ? updated : item)));
      fetchInventoryStats().catch(() => {});
      return updated;
    } catch (err) {
      console.error('[DATA CONTEXT] adjustInventoryStock error:', err);
      throw err;
    }
  }, [authFetch, fetchInventoryStats]);

  const deleteInventoryItem = useCallback(async (id: string): Promise<void> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/${id}`, {
        method: 'DELETE',
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete inventory item');
      }
      setInventoryItems((prev) => prev.filter((item) => item._id !== id && item.id !== id));
      fetchInventoryStats().catch(() => {});
    } catch (err) {
      console.error('[DATA CONTEXT] deleteInventoryItem error:', err);
      throw err;
    }
  }, [authFetch, fetchInventoryStats]);

  const fetchInventoryCategories = useCallback(async (): Promise<string[]> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/categories`);
      const data = await parseJsonResponse(res);
      if (res.ok) {
        if (Array.isArray(data.categories)) {
          setDynamicCategories(data.categories);
        }
        if (Array.isArray(data.allCategories)) {
          return data.allCategories;
        }
      }
      return [];
    } catch (err) {
      console.error('[DATA CONTEXT] fetchInventoryCategories error:', err);
      return [];
    }
  }, [authFetch]);

  const fetchDynamicCategories = useCallback(async (): Promise<DynamicInventoryCategory[]> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/categories`);
      const data = await parseJsonResponse(res);
      if (res.ok && Array.isArray(data.categories)) {
        setDynamicCategories(data.categories);
        return data.categories;
      }
      return [];
    } catch (err) {
      console.error('[DATA CONTEXT] fetchDynamicCategories error:', err);
      return [];
    }
  }, [authFetch]);

  const createDynamicCategory = useCallback(
    async (name: string, subCategories: string[] = [], description = ''): Promise<DynamicInventoryCategory> => {
      try {
        const res = await authFetch(`${BASE_URL}/inventory/categories`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, subCategories, description }),
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          throw new Error(data.error || 'Failed to create category');
        }
        const newCat = data.category;
        setDynamicCategories((prev) => {
          const filtered = prev.filter((c) => c._id !== newCat._id);
          return [...filtered, newCat].sort((a, b) => a.name.localeCompare(b.name));
        });
        return newCat;
      } catch (err) {
        console.error('[DATA CONTEXT] createDynamicCategory error:', err);
        throw err;
      }
    },
    [authFetch]
  );

  const updateDynamicCategory = useCallback(
    async (id: string, updates: { name?: string; subCategories?: string[]; description?: string }): Promise<DynamicInventoryCategory> => {
      try {
        const res = await authFetch(`${BASE_URL}/inventory/categories/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates),
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          throw new Error(data.error || 'Failed to update category');
        }
        const updatedCat = data.category;
        setDynamicCategories((prev) => prev.map((c) => (c._id === id ? updatedCat : c)));
        return updatedCat;
      } catch (err) {
        console.error('[DATA CONTEXT] updateDynamicCategory error:', err);
        throw err;
      }
    },
    [authFetch]
  );

  const deleteDynamicCategory = useCallback(
    async (id: string): Promise<void> => {
      try {
        const res = await authFetch(`${BASE_URL}/inventory/categories/${id}`, {
          method: 'DELETE',
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          throw new Error(data.error || 'Failed to delete category');
        }
        setDynamicCategories((prev) => prev.filter((c) => c._id !== id));
      } catch (err) {
        console.error('[DATA CONTEXT] deleteDynamicCategory error:', err);
        throw err;
      }
    },
    [authFetch]
  );

  const addSubCategoryToCategory = useCallback(
    async (categoryId: string, subCategory: string): Promise<DynamicInventoryCategory> => {
      try {
        const res = await authFetch(`${BASE_URL}/inventory/categories/${categoryId}/subcategories`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subCategory }),
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          throw new Error(data.error || 'Failed to add sub-category');
        }
        const updatedCat = data.category;
        setDynamicCategories((prev) => prev.map((c) => (c._id === categoryId ? updatedCat : c)));
        return updatedCat;
      } catch (err) {
        console.error('[DATA CONTEXT] addSubCategoryToCategory error:', err);
        throw err;
      }
    },
    [authFetch]
  );

  const removeSubCategoryFromCategory = useCallback(
    async (categoryId: string, subCategory: string): Promise<DynamicInventoryCategory> => {
      try {
        const res = await authFetch(
          `${BASE_URL}/inventory/categories/${categoryId}/subcategories/${encodeURIComponent(subCategory)}`,
          {
            method: 'DELETE',
          }
        );
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          throw new Error(data.error || 'Failed to remove sub-category');
        }
        const updatedCat = data.category;
        setDynamicCategories((prev) => prev.map((c) => (c._id === categoryId ? updatedCat : c)));
        return updatedCat;
      } catch (err) {
        console.error('[DATA CONTEXT] removeSubCategoryFromCategory error:', err);
        throw err;
      }
    },
    [authFetch]
  );

  const fetchDynamicUnits = useCallback(async (): Promise<DynamicInventoryUnit[]> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/units`);
      const data = await parseJsonResponse(res);
      if (res.ok && Array.isArray(data.units)) {
        setDynamicUnits(data.units);
        return data.units;
      }
      return [];
    } catch (err) {
      console.error('[DATA CONTEXT] fetchDynamicUnits error:', err);
      return [];
    }
  }, [authFetch]);

  const createDynamicUnit = useCallback(
    async (name: string, description = ''): Promise<DynamicInventoryUnit> => {
      try {
        const res = await authFetch(`${BASE_URL}/inventory/units`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, description }),
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          throw new Error(data.error || 'Failed to create unit');
        }
        const newUnit = data.unit;
        setDynamicUnits((prev) => {
          const filtered = prev.filter((u) => u._id !== newUnit._id);
          return [...filtered, newUnit].sort((a, b) => a.name.localeCompare(b.name));
        });
        return newUnit;
      } catch (err) {
        console.error('[DATA CONTEXT] createDynamicUnit error:', err);
        throw err;
      }
    },
    [authFetch]
  );

  const deleteDynamicUnit = useCallback(
    async (id: string): Promise<void> => {
      try {
        const res = await authFetch(`${BASE_URL}/inventory/units/${id}`, {
          method: 'DELETE',
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          throw new Error(data.error || 'Failed to delete unit');
        }
        setDynamicUnits((prev) => prev.filter((u) => u._id !== id));
      } catch (err) {
        console.error('[DATA CONTEXT] deleteDynamicUnit error:', err);
        throw err;
      }
    },
    [authFetch]
  );

  const seedDefaultInventory = useCallback(async (): Promise<any> => {
    try {
      const res = await authFetch(`${BASE_URL}/inventory/seed-defaults`, {
        method: 'POST',
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to seed starter inventory');
      }
      await Promise.all([
        fetchInventory(),
        fetchInventoryStats(),
      ]);
      return data;
    } catch (err) {
      console.error('[DATA CONTEXT] seedDefaultInventory error:', err);
      throw err;
    }
  }, [authFetch, fetchInventory, fetchInventoryStats]);

  const fetchBookingInvoice = useCallback(async (bookingId: string): Promise<{ invoice: Invoice | null; provisional?: any }> => {
    try {
      const res = await authFetch(`${BASE_URL}/invoices/booking/${bookingId}`);
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch invoice');
      }
      return data;
    } catch (err) {
      console.error('[DATA CONTEXT] fetchBookingInvoice error:', err);
      throw err;
    }
  }, [authFetch]);

  const saveBookingInvoice = useCallback(async (bookingId: string, invoicePayload: any): Promise<{ invoice: Invoice; alert?: any }> => {
    try {
      const res = await authFetch(`${BASE_URL}/invoices/booking/${bookingId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invoicePayload),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save invoice');
      }
      if (data.invoice) {
        setAlerts((prev) =>
          prev.map((a) =>
            String(a.id || a._id) === String(bookingId)
              ? {
                  ...a,
                  invoiceId: data.invoice._id || a.invoiceId,
                  hasInvoice: true,
                  invoiceTotal: data.invoice.grandTotal ?? a.invoiceTotal,
                  paymentStatus: data.invoice.paymentStatus || a.paymentStatus,
                  paidAt: data.invoice.paidAt ?? a.paidAt,
                }
              : a
          )
        );
      }
      // Refresh inventory items, stats, and alerts after parts stock deduction
      Promise.all([
        refreshData(),
        fetchInventory(),
        fetchInventoryStats(),
      ]).catch(e => console.warn('[DATA CONTEXT] Post invoice save refresh error:', e));
      return data;
    } catch (err) {
      console.error('[DATA CONTEXT] saveBookingInvoice error:', err);
      throw err;
    }
  }, [authFetch, refreshData, fetchInventory, fetchInventoryStats]);

  const updateInvoicePayment = useCallback(async (invoiceId: string, paymentData: { paymentStatus: string; paymentMethod?: string; notes?: string }): Promise<Invoice> => {
    try {
      const res = await authFetch(`${BASE_URL}/invoices/${invoiceId}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paymentData),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update payment');
      }
      const updatedInv = data.invoice;
      const targetBookingId = updatedInv?.bookingId ? String(updatedInv.bookingId) : null;
      if (updatedInv) {
        setAlerts((prev) =>
          prev.map((a) => {
            const matchesBooking = targetBookingId && String(a.id || a._id) === targetBookingId;
            const matchesInv = String(a.invoiceId || '') === String(updatedInv._id || invoiceId);
            if (!matchesBooking && !matchesInv) return a;
            return {
              ...a,
              invoiceId: updatedInv._id || a.invoiceId,
              hasInvoice: true,
              invoiceTotal: updatedInv.grandTotal ?? a.invoiceTotal,
              paymentStatus: updatedInv.paymentStatus || paymentData.paymentStatus as any,
              paidAt: updatedInv.paidAt ?? null,
            };
          })
        );
      }
      refreshData().catch(() => {});
      return updatedInv;
    } catch (err) {
      console.error('[DATA CONTEXT] updateInvoicePayment error:', err);
      throw err;
    }
  }, [authFetch]);

  return (
    <DataContext.Provider
      value={{
        customers,
        vehicles,
        alerts,
        audits,
        garages,
        serviceCategories,
        fetchServiceCategories,
        fetchServiceCatalog,
        createServiceCategory,
        updateServiceCategory,
        deleteServiceCategory,
        fetchPlatformServices,
        createPlatformService,
        deletePlatformService,
        fetchPendingCustomServices,
        pendingCustomServicesCount,
        setPendingCustomServicesCount,
        approveCustomService,
        rejectCustomService,
        selectCatalogServices,
        token,
        refreshToken,
        setToken,
        setRefreshToken,
        setTokens,
        refreshAccessToken,
        refreshSession,
        authFetch,
        logout,
        isLoggingOut,
        user,
        setUser,
        refreshData,
        addCustomer,
        addVehicle,
        updateVehicleStatus,
        addAlert,
        approveAlert,
        acknowledgeAlert,
        rejectAlert,
        startServiceBooking,
        completeServiceBooking,
        addAudit,
        createStaffAccount,
        fetchStaffList,
        deleteStaffAccount,
        rescheduleBooking,
        cancelBooking,
        lookupVehicle,
        fetchGarages,
        updateGarageStatus,
        updateGarageDocumentStatus,
        updateGarageStationStatus,
        updateGarageProfile,
        currentGarage,
        fetchCurrentGarage,
        uploadGarageDocument,
        submitCurrentGarageForReview,
        fetchGarageServices,
        fetchServiceCatalogTemplates,
        addGarageService,
        updateGarageService,
        deleteGarageService,
        seedGarageDefaultServices,
        isProfileMandatory,
        requireFullProfileForVisibility: isProfileMandatory,
        isConciergeMode: bookingMode === 'CONCIERGE_CALL',
        bookingMode,
        conciergePhoneNumber,
        conciergeWhatsappNumber,
        conciergeEmail,
        hideDirectGaragePhone,
        getPlatformSettings,
        updatePlatformSettings,
        bulkImportGaragesExcel,
        bookingLeads,
        fetchBookingLeads,
        updateBookingLead,
        convertLeadToBooking,
        fetchGaragePricing,
        updateGaragePricing,
        calculateGarageQuote,
        inventoryItems,
        inventoryStats,
        loadingInventory,
        fetchInventory,
        fetchInventoryStats,
        addInventoryItem,
        updateInventoryItem,
        adjustInventoryStock,
        deleteInventoryItem,
        fetchInventoryCategories,
        dynamicCategories,
        fetchDynamicCategories,
        createDynamicCategory,
        updateDynamicCategory,
        deleteDynamicCategory,
        addSubCategoryToCategory,
        removeSubCategoryFromCategory,
        dynamicUnits,
        fetchDynamicUnits,
        createDynamicUnit,
        deleteDynamicUnit,
        seedDefaultInventory,
        fetchBookingInvoice,
        saveBookingInvoice,
        updateInvoicePayment,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useAppValues = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useAppValues must be used within a DataProvider');
  }
  return context;
};

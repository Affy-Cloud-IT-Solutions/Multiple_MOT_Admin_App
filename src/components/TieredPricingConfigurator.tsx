import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Switch,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme/theme';
import {
  useAppValues,
  GaragePricing,
  ServicingTierPrice,
  ServiceCatalogGroup,
  ServiceCcPricing,
  DEFAULT_UK_BENCHMARK_PRICING,
} from '../context/DataContext';

export interface CatalogServiceSelection {
  id: string;
  serviceId?: string;
  name: string;
  category: string;
  price: string;
  duration: string;
  description: string;
  icon: string;
  selected: boolean;
  ccPricing: ServiceCcPricing;
}

export interface TieredPricingConfiguratorProps {
  garageId?: string;
  pricing: GaragePricing;
  onChange: (updated: GaragePricing) => void;
  isSaving?: boolean;
  onSave?: () => void;
  showSaveButton?: boolean;
  catalogGroups?: ServiceCatalogGroup[];
  catalogSelections?: CatalogServiceSelection[];
  onCatalogSelectionsChange?: (items: CatalogServiceSelection[]) => void;
  garageServices?: any[];
  onGarageServicesRefresh?: () => Promise<any> | void;
}

export const CC_BRACKET_META: Array<{
  key: keyof GaragePricing['servicingTiers'];
  label: string;
  sub: string;
  shortLabel: string;
  examples: string;
  scaleFactor: number;
}> = [
  { key: 'up_to_1200', label: '0 - 1200cc', shortLabel: 'Up to 1.2L', sub: 'City / Small Cars', examples: 'Fiesta 1.0, Polo 1.2, Corsa 1.2', scaleFactor: 0.85 },
  { key: '1201_to_1500', label: '1201 - 1500cc', shortLabel: '1.2L - 1.5L', sub: 'Hatchbacks', examples: 'Focus 1.5, Golf 1.4, Astra 1.4', scaleFactor: 0.92 },
  { key: '1501_to_2000', label: '1501 - 2000cc', shortLabel: '1.5L - 2.0L', sub: 'Family / Saloons', examples: 'BMW 320d, Golf GTi, Passat 2.0', scaleFactor: 1.0 },
  { key: '2001_to_2400', label: '2001 - 2400cc', shortLabel: '2.0L - 2.4L', sub: 'Executive / SUVs', examples: 'Audi A4 2.0T / 2.4, Mondeo 2.2', scaleFactor: 1.1 },
  { key: '2401_to_3500', label: '2401 - 3500cc', shortLabel: '2.4L - 3.5L', sub: 'Large V6 / Pickups', examples: 'BMW 330d 3.0, Ranger 3.2', scaleFactor: 1.25 },
  { key: '3501_plus', label: '3501cc+', shortLabel: '3.5L+ V8', sub: 'High-Displacement', examples: 'Range Rover V8, Porsche 4.0', scaleFactor: 1.45 },
];

export function buildScaledCcPricing(basePrice: number, enabled = true): ServiceCcPricing {
  const safeBase = !isNaN(Number(basePrice)) && Number(basePrice) >= 0 ? Number(basePrice) : 45;
  const out: ServiceCcPricing = { enabled };
  CC_BRACKET_META.forEach((b) => {
    out[b.key] = Math.round(safeBase * b.scaleFactor);
  });
  return out;
}

export function getCatalogRoutineKey(serviceName: string = ''): keyof ServicingTierPrice | null {
  const n = serviceName.trim().toLowerCase();
  if (n.includes('interim')) return 'interim';
  if (n.includes('major')) return 'major';
  if (n.includes('full')) return 'full';
  if (n.includes('oil') && n.includes('filter')) return 'oilChange';
  return null;
}

export function isClass4MotCatalogItem(serviceName: string = '', category: string = ''): boolean {
  const n = serviceName.trim().toLowerCase();
  const c = category.trim().toLowerCase();
  if (n.includes('class 7') || n.includes('safety check')) return false;
  return n.includes('mot test (class 4)') || n === 'mot test' || n === 'class 4 mot' || (c === 'mot' && n.includes('mot'));
}

function buildCcPricingFromTiers(
  tiersMap: GaragePricing['servicingTiers'] | undefined,
  routineKey: keyof ServicingTierPrice,
  fallbackPrice = 45
): ServiceCcPricing {
  const out: ServiceCcPricing = { enabled: true };
  CC_BRACKET_META.forEach((b) => {
    const val = Number(tiersMap?.[b.key]?.[routineKey]);
    out[b.key] = !isNaN(val) && val >= 0 ? val : Math.round(fallbackPrice * b.scaleFactor);
  });
  return out;
}

export function buildCatalogSelections(
  catalog: ServiceCatalogGroup[],
  savedServices: any[] = [],
  servicesConfigured = true
): CatalogServiceSelection[] {
  const norm = (v = '') => v.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const activeSaved = servicesConfigured ? savedServices : [];
  const items: CatalogServiceSelection[] = [];

  catalog.forEach((group) => {
    (group.services || []).forEach((svc, idx) => {
      const savedMatch = activeSaved.find(
        (s) =>
          !s.isCustom &&
          ((svc._id && s.serviceId && String(s.serviceId) === String(svc._id)) ||
            norm(s.name) === norm(svc.name))
      );
      const baseNum = savedMatch ? Number(savedMatch.price) : Number(svc.price ?? 45);
      const existingCc = savedMatch?.ccPricing || svc.ccPricing;
      const ccEnabled = Boolean(existingCc?.enabled);
      const ccPricing: ServiceCcPricing = ccEnabled
        ? {
            enabled: true,
            up_to_1200: Number(existingCc.up_to_1200 ?? Math.round(baseNum * 0.85)),
            '1201_to_1500': Number(existingCc['1201_to_1500'] ?? Math.round(baseNum * 0.92)),
            '1501_to_2000': Number(existingCc['1501_to_2000'] ?? baseNum),
            '2001_to_2400': Number(existingCc['2001_to_2400'] ?? Math.round(baseNum * 1.1)),
            '2401_to_3500': Number(existingCc['2401_to_3500'] ?? Math.round(baseNum * 1.25)),
            '3501_plus': Number(existingCc['3501_plus'] ?? Math.round(baseNum * 1.45)),
          }
        : buildScaledCcPricing(baseNum, false);

      items.push({
        id: String(svc._id || svc.id || `${group.id}_${idx}`),
        serviceId: svc._id || svc.id,
        name: svc.name,
        category: group.name,
        price: String(baseNum),
        duration: String(Number(savedMatch?.duration) || svc.duration || 45),
        description: svc.description || '',
        icon: svc.icon || group.icon || 'wrench',
        selected: Boolean(savedMatch && savedMatch.isActive !== false),
        ccPricing,
      });
    });
  });

  return items;
}

export default function TieredPricingConfigurator({
  garageId: propGarageId,
  pricing,
  onChange,
  isSaving = false,
  onSave,
  showSaveButton = false,
  catalogGroups: propCatalogGroups,
  catalogSelections: propCatalogSelections,
  onCatalogSelectionsChange,
  garageServices: propGarageServices,
  onGarageServicesRefresh,
}: TieredPricingConfiguratorProps) {
  const { theme, isDarkMode } = useAppTheme();
  const {
    user,
    currentGarage,
    garages,
    fetchServiceCatalog,
    addGarageService,
    updateGarageService,
    deleteGarageService,
    fetchCurrentGarage,
  } = useAppValues();

  const isStaffReadOnly = user?.role === 'staff';

  const targetGarageId =
    propGarageId ||
    currentGarage?.id ||
    currentGarage?._id ||
    user?.garageId ||
    (garages[0]?._id || garages[0]?.id || '');

  // Logo brand blue (#012652) with high-contrast electric blue (#1677FF) on dark mode
  const LOGO_BLUE = isDarkMode ? '#1677FF' : '#012652';
  const [selectedBracket, setSelectedBracket] = useState<keyof GaragePricing['servicingTiers']>('1501_to_2000');
  const [activeSection, setActiveSection] = useState<'all' | 'tiers' | 'catalog' | 'custom' | 'mot' | 'delivery' | 'labour_addons'>('all');
  const [allSearch, setAllSearch] = useState<string>('');
  const [allCategoryFilter, setAllCategoryFilter] = useState<string>('All');

  // Dynamic Catalog state (API-driven from Super Admin)
  const [internalCatalog, setInternalCatalog] = useState<ServiceCatalogGroup[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [internalSelections, setInternalSelections] = useState<CatalogServiceSelection[]>([]);
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState<string>('All');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [expandedServiceIds, setExpandedServiceIds] = useState<Record<string, boolean>>({});

  // Custom Service Submission / Edit Form state (requires Super Admin Approval)
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [editingCustomService, setEditingCustomService] = useState<any | null>(null);
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState('Custom');
  const [customDesc, setCustomDesc] = useState('');
  const [customDuration, setCustomDuration] = useState('60');
  const [customBasePrice, setCustomBasePrice] = useState('');
  const [customCcEnabled, setCustomCcEnabled] = useState(true);
  const [customCcValues, setCustomCcValues] = useState<Record<string, string>>({
    up_to_1200: '',
    '1201_to_1500': '',
    '1501_to_2000': '',
    '2001_to_2400': '',
    '2401_to_3500': '',
    '3501_plus': '',
  });
  const [submittingCustom, setSubmittingCustom] = useState(false);
  const [deletingCustomId, setDeletingCustomId] = useState<string | null>(null);

  const effectiveCatalog = propCatalogGroups ?? internalCatalog;
  const effectiveGarageServices = useMemo(() => {
    if (Array.isArray(propGarageServices)) return propGarageServices;
    const matchedGarage = garages.find((g: any) => String(g._id || g.id) === String(targetGarageId));
    return (currentGarage?.services || matchedGarage?.services || []) as any[];
  }, [propGarageServices, currentGarage?.services, garages, targetGarageId]);

  const effectiveSelections = propCatalogSelections ?? internalSelections;
  const updateSelections = useCallback(
    (next: CatalogServiceSelection[]) => {
      if (onCatalogSelectionsChange) {
        onCatalogSelectionsChange(next);
      } else {
        setInternalSelections(next);
      }
    },
    [onCatalogSelectionsChange]
  );

  // Load Super Admin catalog from API if not passed via props
  useEffect(() => {
    if (propCatalogGroups !== undefined) return;
    let active = true;
    setCatalogLoading(true);
    fetchServiceCatalog()
      .then((groups) => {
        if (active) setInternalCatalog(groups || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [propCatalogGroups, fetchServiceCatalog]);

  // Initialize internal selections once catalog + garage services are available
  const selectionsSeededRef = React.useRef(false);
  useEffect(() => {
    if (propCatalogSelections !== undefined) return;
    if (effectiveCatalog.length > 0 && !selectionsSeededRef.current) {
      selectionsSeededRef.current = true;
      setInternalSelections(
        buildCatalogSelections(
          effectiveCatalog,
          effectiveGarageServices,
          Boolean(currentGarage?.servicesConfigured ?? (effectiveGarageServices.length > 0))
        )
      );
    }
  }, [propCatalogSelections, effectiveCatalog, effectiveGarageServices, currentGarage?.servicesConfigured]);

  const matchingGarage = useMemo(
    () =>
      currentGarage && String(currentGarage._id || currentGarage.id) === String(targetGarageId)
        ? currentGarage
        : garages.find((g: any) => String(g._id || g.id) === String(targetGarageId)),
    [currentGarage, garages, targetGarageId]
  );

  const hasSavedServices = useMemo(
    () =>
      (Array.isArray(effectiveGarageServices) && effectiveGarageServices.some((s: any) => s && s.isActive !== false)) ||
      Boolean(matchingGarage?.servicesConfigured),
    [effectiveGarageServices, matchingGarage?.servicesConfigured]
  );

  const tiers = pricing.servicingTiers || DEFAULT_UK_BENCHMARK_PRICING.servicingTiers;
  const currentTier = tiers[selectedBracket] || { interim: 118, full: 136, major: 149, oilChange: 89 };

  const emitPricingChange = (next: GaragePricing) => {
    // Strip stale legacy backend keys so backend updateGaragePricing always uses current UI edits
    const { servicing: _s, mechanicalLabourRate: _m, evLabourRate: _e, ...cleanNext } = next as any;
    onChange(cleanNext);
  };

  const syncCatalogFromTiers = useCallback(
    (nextTiers: GaragePricing['servicingTiers']) => {
      if (!effectiveSelections.length) return;
      let changed = false;
      const nextSelections = effectiveSelections.map((item) => {
        const routineKey = getCatalogRoutineKey(item.name);
        if (!routineKey) return item;
        const stdVal = Number(nextTiers?.['1501_to_2000']?.[routineKey] ?? item.price ?? 45);
        const nextCc = buildCcPricingFromTiers(nextTiers, routineKey, stdVal);
        changed = true;
        return {
          ...item,
          price: String(stdVal),
          ccPricing: nextCc,
        };
      });
      if (changed) {
        updateSelections(nextSelections);
      }
    },
    [effectiveSelections, updateSelections]
  );

  const syncCatalogFromMot = useCallback(
    (motPrice: number) => {
      if (!effectiveSelections.length) return;
      let changed = false;
      const nextSelections = effectiveSelections.map((item) => {
        if (!isClass4MotCatalogItem(item.name, item.category)) return item;
        changed = true;
        return {
          ...item,
          price: String(motPrice),
          ccPricing: item.ccPricing?.enabled
            ? { ...item.ccPricing, '1501_to_2000': motPrice }
            : item.ccPricing,
        };
      });
      if (changed) {
        updateSelections(nextSelections);
      }
    },
    [effectiveSelections, updateSelections]
  );

  const handleUpdatePrice = (serviceKey: keyof ServicingTierPrice, rawVal: string) => {
    const sanitized = rawVal.replace(/[^0-9.]/g, '');
    const num = parseFloat(sanitized) || 0;
    const updatedTiers = {
      ...tiers,
      [selectedBracket]: {
        ...currentTier,
        [serviceKey]: num >= 0 ? num : 0,
      },
    };
    emitPricingChange({
      ...pricing,
      servicingTiers: updatedTiers,
    });
    syncCatalogFromTiers(updatedTiers);
  };

  // Quick Adjustment tools
  const handleQuickPercentAdjust = (percent: number) => {
    Alert.alert(
      `Adjust All Rates by ${percent > 0 ? `+${percent}%` : `${percent}%`}?`,
      `This will recalculate all service prices across all 6 engine brackets by ${percent > 0 ? `+${percent}%` : `${percent}%`}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Apply Adjustment',
          onPress: () => {
            const factor = 1 + percent / 100;
            const updatedTiers: any = {};
            (Object.keys(tiers) as Array<keyof GaragePricing['servicingTiers']>).forEach((bracket) => {
              const b = tiers[bracket];
              updatedTiers[bracket] = {
                interim: Math.round(b.interim * factor),
                full: Math.round(b.full * factor),
                major: Math.round(b.major * factor),
                oilChange: b.oilChange ? Math.round(b.oilChange * factor) : undefined,
              };
            });
            emitPricingChange({
              ...pricing,
              servicingTiers: updatedTiers,
            });
            syncCatalogFromTiers(updatedTiers);
          },
        },
      ]
    );
  };

  const handleCopyCurrentBracketToAll = () => {
    const activeMeta = CC_BRACKET_META.find((m) => m.key === selectedBracket);
    const bracketLabel = activeMeta?.label || selectedBracket;
    Alert.alert(
      'Copy Rates to All Brackets?',
      `This will copy the current rates from ${bracketLabel} to all other 5 engine brackets.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Copy to All',
          onPress: () => {
            const updatedTiers: any = {};
            (Object.keys(tiers) as Array<keyof GaragePricing['servicingTiers']>).forEach((bracket) => {
              updatedTiers[bracket] = { ...currentTier };
            });
            emitPricingChange({
              ...pricing,
              servicingTiers: updatedTiers,
            });
            syncCatalogFromTiers(updatedTiers);
          },
        },
      ]
    );
  };

  const handleMotChange = (field: 'class4Standalone', rawVal: string) => {
    const sanitized = rawVal.replace(/[^0-9.]/g, '');
    const num = parseFloat(sanitized) || 0;
    const validNum = Math.max(0, num);
    emitPricingChange({
      ...pricing,
      mot: {
        enabled: true,
        ...pricing.mot,
        [field]: validNum,
        standalonePrice: validNum,
      } as any,
    });
    if (field === 'class4Standalone') {
      syncCatalogFromMot(validNum);
    }
  };

  const handleDeliveryChange = (
    type: 'dropOff' | 'collectAndDeliver' | 'courtesyCar',
    field: string,
    val: any
  ) => {
    const curDelivery = pricing.delivery || DEFAULT_UK_BENCHMARK_PRICING.delivery || {};
    const curTarget = (curDelivery as any)[type] || {};
    const syncedTarget: any = {
      ...curTarget,
      [field]: val,
    };
    if (field === 'price') syncedTarget.fee = val;

    emitPricingChange({
      ...pricing,
      delivery: {
        ...curDelivery,
        [type]: syncedTarget,
      },
    });
  };

  const handleLabourChange = (field: 'mechanical' | 'ev', rawVal: string) => {
    const num = parseFloat(rawVal) || 0;
    emitPricingChange({
      ...pricing,
      labourRates: {
        mechanical: 60,
        ev: 75,
        ...pricing.labourRates,
        [field]: num,
      },
    });
  };

  // Legacy Custom Add-ons (strictly no hardcoded fake fallback)
  const customProducts = Array.isArray(pricing.customProducts) ? pricing.customProducts : [];

  const handleToggleCustomProduct = (index: number, enabled: boolean) => {
    const list = [...customProducts];
    if (list[index]) {
      list[index] = { ...list[index], enabled } as any;
      onChange({ ...pricing, customProducts: list });
    }
  };

  const handleDeleteCustomProduct = (index: number) => {
    const list = customProducts.filter((_, i) => i !== index);
    onChange({ ...pricing, customProducts: list });
  };

  // Catalog Services Selection & Per-Service CC Pricing Handlers
  const catalogCategoryNames = useMemo(() => {
    const names = Array.from(new Set(effectiveSelections.map((s) => s.category).filter(Boolean)));
    return ['All', ...names];
  }, [effectiveSelections]);

  const filteredCatalogSelections = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return effectiveSelections.filter((item) => {
      if (catalogCategoryFilter !== 'All' && item.category !== catalogCategoryFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [effectiveSelections, catalogCategoryFilter, catalogSearch]);

  const selectedCatalogCount = useMemo(
    () => effectiveSelections.filter((s) => s.selected).length,
    [effectiveSelections]
  );

  const syncPricingFromCatalogItem = useCallback(
    (item: CatalogServiceSelection, nextPriceStr: string, nextCc: ServiceCcPricing) => {
      const routineKey = getCatalogRoutineKey(item.name);
      if (routineKey) {
        const flatNum = Math.max(0, parseFloat(nextPriceStr) || 0);
        const updatedTiers: any = { ...tiers };
        CC_BRACKET_META.forEach((b) => {
          const prevTier = tiers[b.key] || { interim: 118, full: 136, major: 149, oilChange: 89 };
          const ccVal = nextCc?.enabled
            ? Number(nextCc[b.key] ?? flatNum)
            : flatNum;
          updatedTiers[b.key] = {
            ...prevTier,
            [routineKey]: !isNaN(ccVal) && ccVal >= 0 ? ccVal : prevTier[routineKey],
          };
        });
        emitPricingChange({
          ...pricing,
          servicingTiers: updatedTiers,
        });
        return;
      }

      if (isClass4MotCatalogItem(item.name, item.category)) {
        const validMot = Math.max(0, parseFloat(nextPriceStr) || 0);
        emitPricingChange({
          ...pricing,
          mot: {
            enabled: true,
            ...pricing.mot,
            class4Standalone: validMot,
            standalonePrice: validMot,
          } as any,
        });
      }
    },
    [tiers, pricing]
  );

  const handleToggleCatalogItem = (id: string) => {
    updateSelections(
      effectiveSelections.map((item) => {
        if (item.id !== id) return item;
        const nextSelected = !item.selected;
        if (!nextSelected) {
          return { ...item, selected: false };
        }
        const routineKey = getCatalogRoutineKey(item.name);
        if (routineKey) {
          const stdVal = Number(tiers?.['1501_to_2000']?.[routineKey] ?? (parseFloat(item.price) || 45));
          return {
            ...item,
            selected: true,
            price: String(stdVal),
            ccPricing: buildCcPricingFromTiers(tiers, routineKey, stdVal),
          };
        }
        if (isClass4MotCatalogItem(item.name, item.category)) {
          const motRate = Number(pricing.mot?.class4Standalone ?? (pricing.mot as any)?.standalonePrice ?? (parseFloat(item.price) || 54));
          return {
            ...item,
            selected: true,
            price: String(motRate),
          };
        }
        return { ...item, selected: true };
      })
    );
  };

  const handleUpdateCatalogField = (id: string, field: 'price' | 'duration', rawVal: string) => {
    const clean = rawVal.replace(/[^0-9.]/g, '');
    let syncedTarget: CatalogServiceSelection | null = null;
    updateSelections(
      effectiveSelections.map((item) => {
        if (item.id !== id) return item;
        if (field === 'price') {
          const updatedItem: CatalogServiceSelection = item.ccPricing.enabled
            ? {
                ...item,
                price: clean,
                ccPricing: { ...item.ccPricing, '1501_to_2000': parseFloat(clean) || 0 },
              }
            : { ...item, price: clean };
          syncedTarget = updatedItem;
          return updatedItem;
        }
        return { ...item, [field]: clean };
      })
    );
    if (field === 'price' && syncedTarget) {
      syncPricingFromCatalogItem(syncedTarget, (syncedTarget as CatalogServiceSelection).price, (syncedTarget as CatalogServiceSelection).ccPricing);
    }
  };

  const handleToggleServiceCc = (id: string, enabled: boolean) => {
    let syncedTarget: CatalogServiceSelection | null = null;
    updateSelections(
      effectiveSelections.map((item) => {
        if (item.id !== id) return item;
        const base = parseFloat(item.price) || 45;
        const routineKey = getCatalogRoutineKey(item.name);
        const hasValues = CC_BRACKET_META.some((b) => item.ccPricing?.[b.key] !== undefined);
        const nextCc = enabled
          ? hasValues
            ? { ...item.ccPricing, enabled: true }
            : (routineKey ? buildCcPricingFromTiers(tiers, routineKey, base) : buildScaledCcPricing(base, true))
          : { ...item.ccPricing, enabled: false };
        const updatedItem = { ...item, ccPricing: nextCc };
        syncedTarget = updatedItem;
        return updatedItem;
      })
    );
    if (syncedTarget) {
      syncPricingFromCatalogItem(syncedTarget, (syncedTarget as CatalogServiceSelection).price, (syncedTarget as CatalogServiceSelection).ccPricing);
    }
    if (enabled) {
      setExpandedServiceIds((prev) => ({ ...prev, [id]: true }));
    }
  };

  const handleUpdateServiceCcPrice = (id: string, bracketKey: keyof GaragePricing['servicingTiers'], rawVal: string) => {
    const clean = rawVal.replace(/[^0-9.]/g, '');
    const num = parseFloat(clean);
    let syncedTarget: CatalogServiceSelection | null = null;
    updateSelections(
      effectiveSelections.map((item) => {
        if (item.id !== id) return item;
        const nextCc = {
          ...item.ccPricing,
          enabled: true,
          [bracketKey]: isNaN(num) ? 0 : num,
        };
        const updatedItem = {
          ...item,
          price: bracketKey === '1501_to_2000' ? String(isNaN(num) ? 0 : num) : item.price,
          ccPricing: nextCc,
        };
        syncedTarget = updatedItem;
        return updatedItem;
      })
    );
    if (syncedTarget) {
      syncPricingFromCatalogItem(syncedTarget, (syncedTarget as CatalogServiceSelection).price, (syncedTarget as CatalogServiceSelection).ccPricing);
    }
  };

  const handleAutoScaleServiceCc = (id: string) => {
    let syncedTarget: CatalogServiceSelection | null = null;
    updateSelections(
      effectiveSelections.map((item) => {
        if (item.id !== id) return item;
        const base = parseFloat(item.price) || 45;
        const updatedItem = { ...item, ccPricing: buildScaledCcPricing(base, true) };
        syncedTarget = updatedItem;
        return updatedItem;
      })
    );
    if (syncedTarget) {
      syncPricingFromCatalogItem(syncedTarget, (syncedTarget as CatalogServiceSelection).price, (syncedTarget as CatalogServiceSelection).ccPricing);
    }
  };

  // Live & Saved Services across the entire garage (Catalog + Routine CC + MOT + Approved Custom)
  const liveSavedServices = useMemo(() => {
    if (!Array.isArray(effectiveGarageServices)) return [];
    return effectiveGarageServices.filter(
      (s: any) => s && s.isActive !== false && (!s.isCustom || s.status === 'Approved')
    );
  }, [effectiveGarageServices]);

  const allLiveCategoryNames = useMemo(() => {
    const names = Array.from(
      new Set(
        liveSavedServices
          .map((s: any) => (s.isCustom && (!s.category || s.category === 'Others') ? 'Custom' : (s.category || 'Servicing')).trim())
          .filter(Boolean)
      )
    );
    return ['All', ...names];
  }, [liveSavedServices]);

  const filteredLiveSavedServices = useMemo(() => {
    const q = allSearch.trim().toLowerCase();
    return liveSavedServices.filter((s: any) => {
      const cat = (s.isCustom && (!s.category || s.category === 'Others') ? 'Custom' : (s.category || 'Servicing')).trim();
      if (allCategoryFilter !== 'All' && cat.toLowerCase() !== allCategoryFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        (s.name || '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
      );
    });
  }, [liveSavedServices, allCategoryFilter, allSearch]);

  // Garage Custom Services (Super Admin Approval)
  const garageCustomServices = useMemo(
    () => (Array.isArray(effectiveGarageServices) ? effectiveGarageServices.filter((s: any) => s && s.isCustom) : []),
    [effectiveGarageServices]
  );

  const pendingCustomCount = useMemo(
    () => garageCustomServices.filter((s: any) => s.status === 'Pending').length,
    [garageCustomServices]
  );

  const customCategoryOptions = useMemo(() => {
    const fromCatalog = (effectiveCatalog || [])
      .map((g: any) => (g?.name || '').trim())
      .filter((n: string) => Boolean(n) && n.toLowerCase() !== 'custom' && n.toLowerCase() !== 'others');
    return ['Custom', ...Array.from(new Set(fromCatalog))];
  }, [effectiveCatalog]);

  const resetCustomForm = useCallback(() => {
    setEditingCustomService(null);
    setCustomName('');
    setCustomCategory('Custom');
    setCustomDesc('');
    setCustomBasePrice('');
    setCustomDuration('60');
    setCustomCcEnabled(true);
    setCustomCcValues({
      up_to_1200: '',
      '1201_to_1500': '',
      '1501_to_2000': '',
      '2001_to_2400': '',
      '2401_to_3500': '',
      '3501_plus': '',
    });
  }, []);

  const handleAutoScaleCustomForm = (overrideBase?: string) => {
    const base = parseFloat(overrideBase !== undefined ? overrideBase : customBasePrice) || 45;
    const scaled = buildScaledCcPricing(base, true);
    setCustomCcValues({
      up_to_1200: String(scaled.up_to_1200 ?? ''),
      '1201_to_1500': String(scaled['1201_to_1500'] ?? ''),
      '1501_to_2000': String(scaled['1501_to_2000'] ?? ''),
      '2001_to_2400': String(scaled['2001_to_2400'] ?? ''),
      '2401_to_3500': String(scaled['2401_to_3500'] ?? ''),
      '3501_plus': String(scaled['3501_plus'] ?? ''),
    });
  };

  const handleStartEditCustomService = (svc: any) => {
    const cc = svc?.ccPricing || {};
    const ccEnabled = Boolean(cc.enabled);
    const baseNum = Number(svc?.price || 45);
    setEditingCustomService(svc);
    setCustomName(svc?.name || '');
    setCustomCategory(svc?.category && svc.category !== 'Others' ? svc.category : 'Custom');
    setCustomDesc(svc?.description || '');
    setCustomDuration(String(svc?.duration || 60));
    setCustomBasePrice(String(baseNum));
    setCustomCcEnabled(ccEnabled);
    if (ccEnabled) {
      setCustomCcValues({
        up_to_1200: String(cc.up_to_1200 ?? Math.round(baseNum * 0.85)),
        '1201_to_1500': String(cc['1201_to_1500'] ?? Math.round(baseNum * 0.92)),
        '1501_to_2000': String(cc['1501_to_2000'] ?? baseNum),
        '2001_to_2400': String(cc['2001_to_2400'] ?? Math.round(baseNum * 1.1)),
        '2401_to_3500': String(cc['2401_to_3500'] ?? Math.round(baseNum * 1.25)),
        '3501_plus': String(cc['3501_plus'] ?? Math.round(baseNum * 1.45)),
      });
    } else {
      handleAutoScaleCustomForm(String(baseNum));
    }
    setShowCustomForm(true);
  };

  const handleOpenAddCustomService = () => {
    resetCustomForm();
    setActiveSection('custom');
    setShowCustomForm(true);
  };

  const handleSubmitCustomServiceForApproval = async () => {
    const cleanName = customName.trim();
    if (!cleanName || cleanName.length < 2) {
      Alert.alert('Required', 'Please enter a service name (minimum 2 characters).');
      return;
    }
    const baseNum = parseFloat(customBasePrice);
    if (isNaN(baseNum) || baseNum < 0) {
      Alert.alert('Required', 'Please enter a valid price in GBP.');
      return;
    }
    const durNum = parseInt(customDuration, 10) || 60;
    if (!targetGarageId) {
      Alert.alert('Error', 'No garage identified.');
      return;
    }

    const ccPricingPayload: ServiceCcPricing = customCcEnabled
      ? {
          enabled: true,
          up_to_1200: parseFloat(customCcValues.up_to_1200) || Math.round(baseNum * 0.85),
          '1201_to_1500': parseFloat(customCcValues['1201_to_1500']) || Math.round(baseNum * 0.92),
          '1501_to_2000': parseFloat(customCcValues['1501_to_2000']) || baseNum,
          '2001_to_2400': parseFloat(customCcValues['2001_to_2400']) || Math.round(baseNum * 1.1),
          '2401_to_3500': parseFloat(customCcValues['2401_to_3500']) || Math.round(baseNum * 1.25),
          '3501_plus': parseFloat(customCcValues['3501_plus']) || Math.round(baseNum * 1.45),
        }
      : { enabled: false };

    const effectivePrice =
      ccPricingPayload.enabled && ccPricingPayload['1501_to_2000'] !== undefined
        ? ccPricingPayload['1501_to_2000']
        : baseNum;

    const chosenCategory = (customCategory || 'Custom').trim() || 'Custom';

    setSubmittingCustom(true);
    try {
      if (editingCustomService) {
        const editId = editingCustomService._id || editingCustomService.id;
        const wasRejected = editingCustomService.status === 'Rejected';
        const renamedApproved =
          editingCustomService.status === 'Approved' &&
          cleanName.toLowerCase() !== (editingCustomService.name || '').trim().toLowerCase();

        await updateGarageService(targetGarageId, editId, {
          name: cleanName,
          category: chosenCategory,
          price: effectivePrice,
          duration: durNum,
          description: customDesc.trim() || `${cleanName} specialist workshop service`,
          ccPricing: ccPricingPayload,
          resubmit: wasRejected || renamedApproved,
        });
        await (onGarageServicesRefresh ? onGarageServicesRefresh() : fetchCurrentGarage());
        resetCustomForm();
        setShowCustomForm(false);
        Alert.alert(
          wasRejected || renamedApproved ? 'Resubmitted for Approval!' : 'Custom Service Updated!',
          wasRejected || renamedApproved
            ? `"${cleanName}" has been updated and sent to Super Admin for verification.`
            : `"${cleanName}" rates have been saved.`
        );
      } else {
        await addGarageService(targetGarageId, {
          name: cleanName,
          category: chosenCategory,
          isCustom: true,
          price: effectivePrice,
          duration: durNum,
          description: customDesc.trim() || `${cleanName} specialist workshop service`,
          ccPricing: ccPricingPayload,
        });
        await (onGarageServicesRefresh ? onGarageServicesRefresh() : fetchCurrentGarage());
        resetCustomForm();
        setShowCustomForm(false);
        Alert.alert(
          'Submitted for Approval!',
          `"${cleanName}" has been sent to Super Admin for verification. Once approved, it will go live for customers under ${chosenCategory}.`
        );
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save custom service.');
    } finally {
      setSubmittingCustom(false);
    }
  };

  const handleDeleteGarageCustomService = (svc: any) => {
    const sId = svc._id || svc.id;
    if (!sId || !targetGarageId) return;
    Alert.alert(
      'Delete Custom Service?',
      `Remove "${svc.name}" from your workshop?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeletingCustomId(sId);
            try {
              await deleteGarageService(targetGarageId, sId);
              await (onGarageServicesRefresh ? onGarageServicesRefresh() : fetchCurrentGarage());
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to delete custom service.');
            } finally {
              setDeletingCustomId(null);
            }
          },
        },
      ]
    );
  };

  const mot = pricing.mot || DEFAULT_UK_BENCHMARK_PRICING.mot!;
  const delivery = pricing.delivery || DEFAULT_UK_BENCHMARK_PRICING.delivery!;
  const labourRates = pricing.labourRates || { mechanical: 60, ev: 75 };

  const activeMeta = CC_BRACKET_META.find((m) => m.key === selectedBracket) || CC_BRACKET_META[2];

  return (
    <View style={styles.container}>
      {/* Top Banner: Header */}
      <View style={[styles.presetBanner, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
        <View style={styles.presetBannerContent}>
          <View style={styles.presetTitleRow}>
            <View style={[styles.presetIconWrap, { backgroundColor: theme.colors.primary + '18' }]}>
              <MaterialCommunityIcons name="speedometer" size={18} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.presetBannerTitle, { color: theme.colors.text }]} numberOfLines={1}>
                UK Benchmark Pricing
              </Text>
              <Text style={[styles.presetBannerSub, { color: theme.colors.placeholder }]} numberOfLines={2}>
                Set rates for 6 engine bands, MOT test & extra services.
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Empty / Unconfigured Services Notice */}
      {!hasSavedServices && (
        <View
          style={[
            styles.presetBanner,
            {
              backgroundColor: isDarkMode ? '#78350F26' : '#FFFBEB',
              borderColor: isDarkMode ? '#F59E0B55' : '#FDE68A',
            },
          ]}
        >
          <View style={styles.presetBannerContent}>
            <View style={styles.presetTitleRow}>
              <View style={[styles.presetIconWrap, { backgroundColor: '#F59E0B20' }]}>
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.presetBannerTitle, { color: isDarkMode ? '#FBBF24' : '#92400E' }]}>
                  Services Are Not Added Yet
                </Text>
                <Text style={[styles.presetBannerSub, { color: isDarkMode ? '#FDE68A' : '#B45309' }]}>
                  Customers currently see an empty service list for this workshop. Add services from the catalog or create custom services, then save your rates below.
                </Text>
              </View>
            </View>
            {!isStaffReadOnly && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.applyDefaultBtn, { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }]}
                  onPress={() => setActiveSection('catalog')}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="plus-box-multiple-outline" size={14} color="#FFFFFF" style={{ marginRight: 5 }} />
                  <Text style={[styles.applyDefaultBtnText, { color: '#FFFFFF' }]}>Add Services</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.applyDefaultBtn, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
                  onPress={() => {
                    setActiveSection('custom');
                    resetCustomForm();
                    setShowCustomForm(true);
                  }}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="star-plus-outline" size={14} color={LOGO_BLUE} style={{ marginRight: 5 }} />
                  <Text style={[styles.applyDefaultBtnText, { color: theme.colors.text }]}>Add Custom</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.applyDefaultBtn, { backgroundColor: '#10B98115', borderColor: '#10B98140' }]}
                  onPress={() => setActiveSection('tiers')}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="cash-check" size={14} color="#059669" style={{ marginRight: 5 }} />
                  <Text style={[styles.applyDefaultBtnText, { color: '#059669' }]}>Set & Save Rates</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Horizontal Scrollable Subtabs Bar: Never overlaps or clips on small screens */}
      <View style={styles.subTabsContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subTabsContent}
        >
          <TouchableOpacity
            style={[
              styles.subTabPill,
              activeSection === 'all'
                ? { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }
                : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => setActiveSection('all')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="view-grid-outline"
              size={15}
              color={activeSection === 'all' ? '#FFFFFF' : theme.colors.placeholder}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subTabText,
                { color: activeSection === 'all' ? '#FFFFFF' : theme.colors.text },
              ]}
            >
              All ({liveSavedServices.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.subTabPill,
              activeSection === 'tiers'
                ? { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }
                : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => setActiveSection('tiers')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="engine"
              size={15}
              color={activeSection === 'tiers' ? '#FFFFFF' : theme.colors.placeholder}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subTabText,
                { color: activeSection === 'tiers' ? '#FFFFFF' : theme.colors.text },
              ]}
            >
              Servicing (6 CC)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.subTabPill,
              activeSection === 'catalog'
                ? { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }
                : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => setActiveSection('catalog')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="tag-multiple"
              size={15}
              color={activeSection === 'catalog' ? '#FFFFFF' : theme.colors.placeholder}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subTabText,
                { color: activeSection === 'catalog' ? '#FFFFFF' : theme.colors.text },
              ]}
            >
              Catalog Services ({selectedCatalogCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.subTabPill,
              activeSection === 'custom'
                ? { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }
                : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => setActiveSection('custom')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="star-plus-outline"
              size={15}
              color={activeSection === 'custom' ? '#FFFFFF' : theme.colors.placeholder}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subTabText,
                { color: activeSection === 'custom' ? '#FFFFFF' : theme.colors.text },
              ]}
            >
              Custom Services ({garageCustomServices.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.subTabPill,
              activeSection === 'mot'
                ? { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }
                : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => setActiveSection('mot')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="shield-car"
              size={15}
              color={activeSection === 'mot' ? '#FFFFFF' : theme.colors.placeholder}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subTabText,
                { color: activeSection === 'mot' ? '#FFFFFF' : theme.colors.text },
              ]}
            >
              MOT Test
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.subTabPill,
              activeSection === 'delivery'
                ? { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }
                : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => setActiveSection('delivery')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="truck-delivery"
              size={15}
              color={activeSection === 'delivery' ? '#FFFFFF' : theme.colors.placeholder}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subTabText,
                { color: activeSection === 'delivery' ? '#FFFFFF' : theme.colors.text },
              ]}
            >
              Collection & Delivery
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.subTabPill,
              activeSection === 'labour_addons'
                ? { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }
                : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => setActiveSection('labour_addons')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="hammer-wrench"
              size={15}
              color={activeSection === 'labour_addons' ? '#FFFFFF' : theme.colors.placeholder}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subTabText,
                { color: activeSection === 'labour_addons' ? '#FFFFFF' : theme.colors.text },
              ]}
            >
              Labour Rates
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 0: ALL SAVED & LIVE SERVICES
          ══════════════════════════════════════════════════════════════════ */}
      {activeSection === 'all' && (
        <View style={styles.sectionWrap}>
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeaderBox}>
              <View style={[styles.sectionIconWrap, { backgroundColor: '#10B98118' }]}>
                <MaterialCommunityIcons name="check-decagram-outline" size={22} color="#10B981" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>
                  All Live Saved Services ({liveSavedServices.length})
                </Text>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder }]}>
                  All active services currently saved and visible to customers across Servicing (6 CC), Catalog, MOT, and approved Custom services.
                </Text>
              </View>
            </View>

            {liveSavedServices.length > 0 && (
              <>
                <View style={[styles.catalogSearchBar, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
                  <MaterialCommunityIcons name="magnify" size={18} color={theme.colors.placeholder} style={{ marginRight: 6 }} />
                  <TextInput
                    style={[styles.catalogSearchInput, { color: theme.colors.text }]}
                    placeholder="Search live saved services..."
                    placeholderTextColor={theme.colors.placeholder}
                    value={allSearch}
                    onChangeText={setAllSearch}
                  />
                  {allSearch.length > 0 && (
                    <TouchableOpacity onPress={() => setAllSearch('')}>
                      <MaterialCommunityIcons name="close-circle" size={16} color={theme.colors.placeholder} />
                    </TouchableOpacity>
                  )}
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 10, gap: 6 }}>
                  {allLiveCategoryNames.map((catName) => {
                    const isSel = allCategoryFilter === catName;
                    return (
                      <TouchableOpacity
                        key={catName}
                        onPress={() => setAllCategoryFilter(catName)}
                        style={[
                          styles.catFilterChip,
                          {
                            backgroundColor: isSel ? LOGO_BLUE : (isDarkMode ? '#1E293B' : '#F1F5F9'),
                            borderColor: isSel ? LOGO_BLUE : theme.colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: isSel ? '#FFFFFF' : theme.colors.text }}>
                          {catName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {filteredLiveSavedServices.length === 0 ? (
              <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                <MaterialCommunityIcons name="wrench-outline" size={34} color={theme.colors.placeholder} />
                <Text style={{ marginTop: 8, fontSize: 13, fontFamily: fonts.bold, color: theme.colors.text, textAlign: 'center' }}>
                  {liveSavedServices.length === 0 ? 'No Live Services Saved Yet' : `No live services matched "${allSearch || allCategoryFilter}".`}
                </Text>
                <Text style={{ marginTop: 4, fontSize: 11.5, fontFamily: fonts.regular, color: theme.colors.placeholder, textAlign: 'center', lineHeight: 16 }}>
                  {liveSavedServices.length === 0
                    ? 'Add services from Catalog Services, Custom Services, Servicing (6 CC), or MOT Test and save your rates to publish them here.'
                    : 'Try clearing your search or selecting another category.'}
                </Text>
                {liveSavedServices.length === 0 && !isStaffReadOnly && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 }}>
                    <TouchableOpacity
                      style={[styles.applyDefaultBtn, { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }]}
                      onPress={() => setActiveSection('catalog')}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons name="tag-multiple" size={14} color="#FFFFFF" style={{ marginRight: 5 }} />
                      <Text style={[styles.applyDefaultBtnText, { color: '#FFFFFF' }]}>Browse Catalog</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.applyDefaultBtn, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}
                      onPress={() => {
                        setActiveSection('custom');
                        resetCustomForm();
                        setShowCustomForm(true);
                      }}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons name="star-plus-outline" size={14} color={LOGO_BLUE} style={{ marginRight: 5 }} />
                      <Text style={[styles.applyDefaultBtnText, { color: theme.colors.text }]}>Add Custom</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                {filteredLiveSavedServices.map((svc: any, idx: number) => {
                  const catLabel = (svc.isCustom && (!svc.category || svc.category === 'Others') ? 'Custom' : (svc.category || 'Servicing')).trim();
                  const ccOn = Boolean(svc.ccPricing?.enabled);
                  const ccValues = ccOn
                    ? CC_BRACKET_META.map((b) => Number(svc.ccPricing?.[b.key])).filter((n) => !isNaN(n) && n >= 0)
                    : [];
                  const minCc = ccValues.length > 0 ? Math.min(...ccValues) : Number(svc.price || 0);
                  const maxCc = ccValues.length > 0 ? Math.max(...ccValues) : Number(svc.price || 0);
                  const priceLabel = ccOn && ccValues.length > 0 && minCc !== maxCc
                    ? `£${minCc.toFixed(0)} - £${maxCc.toFixed(0)}`
                    : `£${Number(svc.price || 0).toFixed(2)}`;

                  const sourceTag = svc.isCustom
                    ? 'Custom'
                    : (catLabel.toLowerCase().includes('mot') ? 'MOT' : (ccOn ? '6 CC Tier' : 'Catalog'));

                  const openEditorForService = () => {
                    if (svc.isCustom) {
                      setActiveSection('custom');
                      handleStartEditCustomService(svc);
                      return;
                    }
                    const lowerName = (svc.name || '').toLowerCase();
                    if (lowerName.includes('mot')) {
                      setActiveSection('mot');
                      return;
                    }
                    const inCatalog = effectiveSelections.some(
                      (sel) =>
                        (svc.serviceId && sel.serviceId && String(sel.serviceId) === String(svc.serviceId)) ||
                        sel.name.toLowerCase().trim() === lowerName.trim()
                    );
                    setActiveSection(inCatalog ? 'catalog' : 'tiers');
                  };

                  return (
                    <View
                      key={String(svc._id || svc.id || `${svc.name}_${idx}`)}
                      style={[
                        styles.catalogSvcCard,
                        {
                          backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC',
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.catalogSvcName, { color: theme.colors.text }]}>{svc.name}</Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                            <View style={[styles.catBadgePill, { backgroundColor: '#10B98118' }]}>
                              <Text style={[styles.catBadgeText, { color: '#059669' }]}>LIVE</Text>
                            </View>
                            <View style={[styles.catBadgePill, { backgroundColor: theme.colors.primary + '15' }]}>
                              <Text style={[styles.catBadgeText, { color: theme.colors.primary }]}>{catLabel}</Text>
                            </View>
                            <View style={[styles.catBadgePill, { backgroundColor: isDarkMode ? '#334155' : '#E2E8F0' }]}>
                              <Text style={[styles.catBadgeText, { color: theme.colors.text }]}>{sourceTag}</Text>
                            </View>
                            <Text style={{ fontSize: 11, fontFamily: fonts.regular, color: theme.colors.placeholder }}>
                              • {Number(svc.duration) || 45} mins
                            </Text>
                          </View>
                        </View>

                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontSize: 15, fontFamily: fonts.bold, color: LOGO_BLUE }}>{priceLabel}</Text>
                          {!isStaffReadOnly && (
                            <TouchableOpacity
                              onPress={openEditorForService}
                              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}
                              activeOpacity={0.7}
                            >
                              <MaterialCommunityIcons name="pencil-outline" size={12} color={theme.colors.primary} style={{ marginRight: 3 }} />
                              <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: theme.colors.primary }}>Edit</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>

                      {Boolean(svc.description) && (
                        <Text style={{ fontSize: 11.5, fontFamily: fonts.regular, color: theme.colors.placeholder, marginTop: 6 }} numberOfLines={2}>
                          {svc.description}
                        </Text>
                      )}

                      {ccOn && (
                        <View style={styles.liveCcGrid}>
                          {CC_BRACKET_META.map((b) => (
                            <View
                              key={b.key}
                              style={[
                                styles.liveCcChip,
                                { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
                              ]}
                            >
                              <Text style={{ fontSize: 9.5, fontFamily: fonts.semiBold, color: theme.colors.placeholder }}>
                                {b.shortLabel}
                              </Text>
                              <Text style={{ fontSize: 11.5, fontFamily: fonts.bold, color: theme.colors.text }}>
                                £{Number(svc.ccPricing?.[b.key] ?? svc.price ?? 0).toFixed(0)}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {pendingCustomCount > 0 && (
              <TouchableOpacity
                onPress={() => setActiveSection('custom')}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: 12,
                  padding: 10,
                  borderRadius: 8,
                  backgroundColor: '#F59E0B15',
                  borderWidth: 1,
                  borderColor: '#F59E0B40',
                }}
                activeOpacity={0.75}
              >
                <Text style={{ fontSize: 11.5, fontFamily: fonts.semiBold, color: '#B45309', flex: 1 }}>
                  {pendingCustomCount} custom {pendingCustomCount === 1 ? 'service is' : 'services are'} awaiting Super Admin approval before going live.
                </Text>
                <Text style={{ fontSize: 11.5, fontFamily: fonts.bold, color: '#B45309', marginLeft: 8 }}>View →</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 1: 6-TIER ENGINE SERVICING
          ══════════════════════════════════════════════════════════════════ */}
      {activeSection === 'tiers' && (
        <View style={styles.sectionWrap}>
          {/* Quick Modifier Actions Bar: Scrollable chips with generous touch targets */}
          <View style={styles.quickToolsWrapper}>
            <View style={styles.quickToolsHeader}>
              <MaterialCommunityIcons name="lightning-bolt-outline" size={14} color={theme.colors.primary} style={{ marginRight: 4 }} />
              <Text style={[styles.quickAdjustLabel, { color: theme.colors.placeholder }]}>Quick Rate Tools:</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickAdjustScroll}>
              <TouchableOpacity
                style={[styles.quickAdjustPill, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}
                onPress={() => handleQuickPercentAdjust(5)}
                activeOpacity={0.7}
              >
                <Text style={[styles.quickAdjustText, { color: theme.colors.text }]}>+5% All</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickAdjustPill, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}
                onPress={() => handleQuickPercentAdjust(10)}
                activeOpacity={0.7}
              >
                <Text style={[styles.quickAdjustText, { color: theme.colors.text }]}>+10% All</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickAdjustPill, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}
                onPress={() => handleQuickPercentAdjust(-5)}
                activeOpacity={0.7}
              >
                <Text style={[styles.quickAdjustText, { color: theme.colors.text }]}>-5% All</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickAdjustPill, { backgroundColor: theme.colors.primary + '15', borderColor: theme.colors.primary + '40' }]}
                onPress={handleCopyCurrentBracketToAll}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons name="content-copy" size={12} color={theme.colors.primary} style={{ marginRight: 4 }} />
                <Text style={[styles.quickAdjustText, { color: theme.colors.primary }]}>Copy {activeMeta.shortLabel} to All</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>

          {/* Engine Bracket Selector Section */}
          <View style={styles.bracketSectionHeader}>
            <Text style={[styles.sectionHeading, { color: theme.colors.text }]}>
              Select Engine Displacement (CC):
            </Text>
            <Text style={[styles.sectionSubHeading, { color: theme.colors.placeholder }]}>
              Choose a band to set or tweak its specific service prices
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.bracketPillsContainer}
          >
            {CC_BRACKET_META.map((meta) => {
              const isSelected = selectedBracket === meta.key;
              return (
                <TouchableOpacity
                  key={meta.key}
                  style={[
                    styles.bracketPill,
                    isSelected
                      ? [styles.bracketPillSelected, { backgroundColor: LOGO_BLUE, borderColor: LOGO_BLUE }]
                      : { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
                  ]}
                  onPress={() => setSelectedBracket(meta.key)}
                  activeOpacity={0.7}
                >
                  <View style={styles.bracketPillTop}>
                    <Text
                      style={[
                        styles.bracketPillLabel,
                        { color: isSelected ? '#FFFFFF' : theme.colors.text },
                      ]}
                      numberOfLines={1}
                    >
                      {meta.label}
                    </Text>
                    {isSelected && (
                      <MaterialCommunityIcons name="check-circle" size={14} color="#FFFFFF" style={{ marginLeft: 4 }} />
                    )}
                  </View>
                  <Text
                    style={[
                      styles.bracketPillSub,
                      { color: isSelected ? '#E0E7FF' : theme.colors.placeholder },
                    ]}
                    numberOfLines={1}
                  >
                    {meta.sub}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Active Bracket Details Card: Clean, simple, impossible to overlap */}
          <View style={[styles.bracketDetailsCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.bracketHeaderRow}>
              <View style={styles.bracketBadgeRow}>
                <View style={[styles.bracketCcBadge, { backgroundColor: LOGO_BLUE + '18' }]}>
                  <Text style={[styles.bracketCcBadgeText, { color: LOGO_BLUE }]}>
                    {activeMeta.label}
                  </Text>
                </View>
                <Text style={[styles.bracketCarType, { color: theme.colors.text }]} numberOfLines={1}>
                  {activeMeta.sub}
                </Text>
              </View>
              <Text style={[styles.bracketExamplesText, { color: theme.colors.placeholder }]} numberOfLines={1}>
                e.g. {activeMeta.examples}
              </Text>
            </View>

            {/* 4 Servicing Cards: Interim, Full, Major, Oil */}
            <View style={styles.serviceRatesList}>
              {/* 1. Interim Service */}
              <View style={[styles.serviceItemCard, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
                <View style={styles.serviceItemHeader}>
                  <View style={styles.serviceTitleCol}>
                    <View style={styles.serviceTitleRow}>
                      <View style={[styles.serviceIconWrap, { backgroundColor: '#3B82F618' }]}>
                        <MaterialCommunityIcons name="oil" size={16} color="#3B82F6" />
                      </View>
                      <Text style={[styles.serviceName, { color: theme.colors.text }]}>Interim Service</Text>
                    </View>
                    <Text style={[styles.serviceIntervalText, { color: theme.colors.placeholder }]}>
                      6-Month / 6,000 miles • Oil & filter check
                    </Text>
                  </View>

                  <View style={[styles.priceInputWrap, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                    <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                    <TextInput
                      style={[styles.priceInput, { color: theme.colors.text }]}
                      keyboardType="decimal-pad"
                      value={String(currentTier.interim || '')}
                      onChangeText={(val) => handleUpdatePrice('interim', val)}
                      placeholder="118.00"
                      placeholderTextColor={theme.colors.placeholder}
                      selectTextOnFocus
                    />
                  </View>
                </View>
              </View>

              {/* 2. Full Service (with POPULAR badge safely placed) */}
              <View style={[styles.serviceItemCard, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
                <View style={styles.serviceItemHeader}>
                  <View style={styles.serviceTitleCol}>
                    <View style={styles.serviceTitleRow}>
                      <View style={[styles.serviceIconWrap, { backgroundColor: '#10B98118' }]}>
                        <MaterialCommunityIcons name="car-wrench" size={16} color="#10B981" />
                      </View>
                      <Text style={[styles.serviceName, { color: theme.colors.text }]}>Full Service</Text>
                      <View style={styles.popularBadge}>
                        <Text style={styles.popularBadgeText}>POPULAR</Text>
                      </View>
                    </View>
                    <Text style={[styles.serviceIntervalText, { color: theme.colors.placeholder }]}>
                      12-Month / 12,000 miles • 70+ point check
                    </Text>
                  </View>

                  <View style={[styles.priceInputWrap, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                    <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                    <TextInput
                      style={[styles.priceInput, { color: theme.colors.text }]}
                      keyboardType="decimal-pad"
                      value={String(currentTier.full || '')}
                      onChangeText={(val) => handleUpdatePrice('full', val)}
                      placeholder="136.00"
                      placeholderTextColor={theme.colors.placeholder}
                      selectTextOnFocus
                    />
                  </View>
                </View>
              </View>

              {/* 3. Major Service */}
              <View style={[styles.serviceItemCard, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
                <View style={styles.serviceItemHeader}>
                  <View style={styles.serviceTitleCol}>
                    <View style={styles.serviceTitleRow}>
                      <View style={[styles.serviceIconWrap, { backgroundColor: '#F59E0B18' }]}>
                        <MaterialCommunityIcons name="shield-star" size={16} color="#F59E0B" />
                      </View>
                      <Text style={[styles.serviceName, { color: theme.colors.text }]}>Major Service</Text>
                    </View>
                    <Text style={[styles.serviceIntervalText, { color: theme.colors.placeholder }]}>
                      24-Month / 24,000 miles • Plugs & full filters
                    </Text>
                  </View>

                  <View style={[styles.priceInputWrap, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                    <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                    <TextInput
                      style={[styles.priceInput, { color: theme.colors.text }]}
                      keyboardType="decimal-pad"
                      value={String(currentTier.major || '')}
                      onChangeText={(val) => handleUpdatePrice('major', val)}
                      placeholder="149.00"
                      placeholderTextColor={theme.colors.placeholder}
                      selectTextOnFocus
                    />
                  </View>
                </View>
              </View>

              {/* 4. Oil & Filter Change */}
              <View style={[styles.serviceItemCard, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
                <View style={styles.serviceItemHeader}>
                  <View style={styles.serviceTitleCol}>
                    <View style={styles.serviceTitleRow}>
                      <View style={[styles.serviceIconWrap, { backgroundColor: '#8B5CF618' }]}>
                        <MaterialCommunityIcons name="oil-level" size={16} color="#8B5CF6" />
                      </View>
                      <Text style={[styles.serviceName, { color: theme.colors.text }]}>Oil & Filter Change</Text>
                    </View>
                    <Text style={[styles.serviceIntervalText, { color: theme.colors.placeholder }]}>
                      Engine oil drain, replacement filter & fluid top-up
                    </Text>
                  </View>

                  <View style={[styles.priceInputWrap, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                    <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                    <TextInput
                      style={[styles.priceInput, { color: theme.colors.text }]}
                      keyboardType="decimal-pad"
                      value={String(currentTier.oilChange || '')}
                      onChangeText={(val) => handleUpdatePrice('oilChange', val)}
                      placeholder="89.00"
                      placeholderTextColor={theme.colors.placeholder}
                      selectTextOnFocus
                    />
                  </View>
                </View>
              </View>
            </View>
          </View>

          {/* All 6 Brackets Matrix Overview: Horizontally scrollable so nothing ever clips */}
          <View style={[styles.matrixCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.matrixCardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.matrixCardTitle, { color: theme.colors.text }]}>
                  All 6 Engine Bands Comparison (£)
                </Text>
                <Text style={[styles.matrixCardSub, { color: theme.colors.placeholder }]}>
                  Scroll right to see all rates • Tap any row to edit it
                </Text>
              </View>
              <MaterialCommunityIcons name="gesture-swipe-horizontal" size={18} color={theme.colors.placeholder} />
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.matrixTableInner}>
                {/* Table Header Row */}
                <View style={[styles.matrixHeaderRow, { borderBottomColor: theme.colors.border }]}>
                  <Text style={[styles.matrixHeadCol, styles.colBracket, { color: theme.colors.placeholder }]}>Engine Size</Text>
                  <Text style={[styles.matrixHeadCol, styles.colPrice, { color: theme.colors.placeholder }]}>Interim</Text>
                  <Text style={[styles.matrixHeadCol, styles.colPrice, { color: theme.colors.placeholder }]}>Full</Text>
                  <Text style={[styles.matrixHeadCol, styles.colPrice, { color: theme.colors.placeholder }]}>Major</Text>
                  <Text style={[styles.matrixHeadCol, styles.colPrice, { color: theme.colors.placeholder }]}>Oil Only</Text>
                </View>

                {/* Table Data Rows */}
                {CC_BRACKET_META.map((meta) => {
                  const bTier = tiers[meta.key] || { interim: 0, full: 0, major: 0, oilChange: 0 };
                  const isCurrent = selectedBracket === meta.key;
                  return (
                    <TouchableOpacity
                      key={meta.key}
                      style={[
                        styles.matrixDataRow,
                        isCurrent && { backgroundColor: LOGO_BLUE + '16', borderColor: LOGO_BLUE + '50', borderWidth: 1 },
                      ]}
                      onPress={() => setSelectedBracket(meta.key)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.colBracket}>
                        <Text
                          style={[
                            styles.matrixCellBracket,
                            { color: isCurrent ? LOGO_BLUE : theme.colors.text },
                          ]}
                          numberOfLines={1}
                        >
                          {meta.label}
                        </Text>
                        <Text style={[styles.matrixCellSub, { color: theme.colors.placeholder }]} numberOfLines={1}>
                          {meta.sub}
                        </Text>
                      </View>
                      <Text style={[styles.matrixCellPrice, styles.colPrice, { color: theme.colors.text }]}>£{bTier.interim}</Text>
                      <Text style={[styles.matrixCellPrice, styles.colPrice, { color: theme.colors.text }]}>£{bTier.full}</Text>
                      <Text style={[styles.matrixCellPrice, styles.colPrice, { color: theme.colors.text }]}>£{bTier.major}</Text>
                      <Text style={[styles.matrixCellPrice, styles.colPrice, { color: theme.colors.text }]}>£{bTier.oilChange || '-'}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 2: MOT & BUNDLE DISCOUNTS
          ══════════════════════════════════════════════════════════════════ */}
      {activeSection === 'mot' && (
        <View style={styles.sectionWrap}>
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeaderBox}>
              <View style={[styles.sectionIconWrap, { backgroundColor: theme.colors.primary + '18' }]}>
                <MaterialCommunityIcons name="shield-check" size={22} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>Class 4 MOT Test</Text>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder }]}>
                  Configure your standard Class 4 MOT test price.
                </Text>
              </View>
            </View>

            {/* Standalone MOT Card */}
            <View style={[styles.motItemBox, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
              <View style={styles.motItemTop}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={[styles.motItemTitle, { color: theme.colors.text }]}>Class 4 MOT Price</Text>
                  <Text style={[styles.motItemDesc, { color: theme.colors.placeholder }]}>
                    Standard DVSA government maximum is £54.85
                  </Text>
                </View>
                <View style={[styles.priceInputWrap, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                  <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                  <TextInput
                    style={[styles.priceInput, { color: theme.colors.text }]}
                    keyboardType="decimal-pad"
                    value={String(mot.class4Standalone || '')}
                    onChangeText={(val) => handleMotChange('class4Standalone', val)}
                    placeholder="54.85"
                    placeholderTextColor={theme.colors.placeholder}
                    selectTextOnFocus
                  />
                </View>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 3: DELIVERY & MOBILITY OPTIONS (COMING SOON OVERLAY)
          ══════════════════════════════════════════════════════════════════ */}
      {activeSection === 'delivery' && (
        <View style={styles.comingSoonWrapper}>
          <View style={[styles.sectionWrap, { opacity: 0.16 }]} pointerEvents="none">
            {/* Customer Drop-off */}
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeaderBox}>
              <View style={[styles.sectionIconWrap, { backgroundColor: theme.colors.primary + '18' }]}>
                <MaterialCommunityIcons name="car-side" size={22} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>Customer Drop-off</Text>
                  <View style={[styles.freeBadge, { backgroundColor: '#10B9811C' }]}>
                    <Text style={[styles.freeBadgeText, { color: '#10B981' }]}>Always Free</Text>
                  </View>
                </View>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder, marginTop: 4 }]}>
                  Customer delivers and collects vehicle directly at workshop.
                </Text>
              </View>
            </View>
          </View>

          {/* Collect & Deliver */}
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeaderBox}>
              <View style={[styles.sectionIconWrap, { backgroundColor: '#3B82F618' }]}>
                <MaterialCommunityIcons name="truck-delivery" size={22} color="#3B82F6" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>Collect & Deliver</Text>
                  <Switch
                    value={Boolean(delivery.collectAndDeliver?.enabled)}
                    onValueChange={(val) => handleDeliveryChange('collectAndDeliver', 'enabled', val)}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor="#CBD5E1"
                  />
                </View>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder, marginTop: 2 }]}>
                  Garage collects vehicle from customer address and returns it.
                </Text>
              </View>
            </View>

            {delivery.collectAndDeliver?.enabled && (
              <View style={[styles.deliveryConfigFields, { borderTopColor: theme.colors.border + '60' }]}>
                <View style={styles.deliveryFieldRow}>
                  <Text style={[styles.deliveryFieldLabel, { color: theme.colors.text }]}>Collection Fee (£)</Text>
                  <View style={[styles.smallInputWrap, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}>
                    <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                    <TextInput
                      style={[styles.smallInput, { color: theme.colors.text }]}
                      keyboardType="decimal-pad"
                      value={String(delivery.collectAndDeliver?.price ?? 15)}
                      onChangeText={(val) => handleDeliveryChange('collectAndDeliver', 'price', parseFloat(val) || 0)}
                      placeholder="15.00"
                      placeholderTextColor={theme.colors.placeholder}
                    />
                  </View>
                </View>

                <View style={styles.deliveryFieldRow}>
                  <Text style={[styles.deliveryFieldLabel, { color: theme.colors.text }]}>Max Radius (Miles)</Text>
                  <View style={[styles.smallInputWrap, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}>
                    <TextInput
                      style={[styles.smallInput, { color: theme.colors.text }]}
                      keyboardType="number-pad"
                      value={String(delivery.collectAndDeliver?.maxMiles ?? 5)}
                      onChangeText={(val) => handleDeliveryChange('collectAndDeliver', 'maxMiles', parseInt(val, 10) || 5)}
                      placeholder="5"
                      placeholderTextColor={theme.colors.placeholder}
                    />
                    <Text style={[styles.unitText, { color: theme.colors.placeholder }]}>mi</Text>
                  </View>
                </View>

                <View style={styles.deliveryFieldRow}>
                  <Text style={[styles.deliveryFieldLabel, { color: theme.colors.text }]}>Notice Required (Days)</Text>
                  <View style={[styles.smallInputWrap, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}>
                    <TextInput
                      style={[styles.smallInput, { color: theme.colors.text }]}
                      keyboardType="number-pad"
                      value={String(delivery.collectAndDeliver?.leadDays ?? 1)}
                      onChangeText={(val) => handleDeliveryChange('collectAndDeliver', 'leadDays', parseInt(val, 10) || 1)}
                      placeholder="1"
                      placeholderTextColor={theme.colors.placeholder}
                    />
                    <Text style={[styles.unitText, { color: theme.colors.placeholder }]}>day</Text>
                  </View>
                </View>
              </View>
            )}
          </View>

          {/* Courtesy Car */}
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeaderBox}>
              <View style={[styles.sectionIconWrap, { backgroundColor: '#8B5CF618' }]}>
                <MaterialCommunityIcons name="car-key" size={22} color="#8B5CF6" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>Courtesy / Loan Car</Text>
                  <Switch
                    value={Boolean(delivery.courtesyCar?.enabled)}
                    onValueChange={(val) => handleDeliveryChange('courtesyCar', 'enabled', val)}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor="#CBD5E1"
                  />
                </View>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder, marginTop: 2 }]}>
                  Replacement vehicle for customer while car is in workshop.
                </Text>
              </View>
            </View>

            {delivery.courtesyCar?.enabled && (
              <View style={[styles.deliveryConfigFields, { borderTopColor: theme.colors.border + '60' }]}>
                <View style={styles.deliveryFieldRow}>
                  <Text style={[styles.deliveryFieldLabel, { color: theme.colors.text }]}>Daily Fee (£)</Text>
                  <View style={[styles.smallInputWrap, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}>
                    <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                    <TextInput
                      style={[styles.smallInput, { color: theme.colors.text }]}
                      keyboardType="decimal-pad"
                      value={String(delivery.courtesyCar?.price ?? 20)}
                      onChangeText={(val) => handleDeliveryChange('courtesyCar', 'price', parseFloat(val) || 0)}
                      placeholder="20.00"
                      placeholderTextColor={theme.colors.placeholder}
                    />
                  </View>
                </View>

                <View style={styles.deliveryFieldRow}>
                  <Text style={[styles.deliveryFieldLabel, { color: theme.colors.text }]}>Advance Notice (Days)</Text>
                  <View style={[styles.smallInputWrap, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}>
                    <TextInput
                      style={[styles.smallInput, { color: theme.colors.text }]}
                      keyboardType="number-pad"
                      value={String(delivery.courtesyCar?.leadDays ?? 2)}
                      onChangeText={(val) => handleDeliveryChange('courtesyCar', 'leadDays', parseInt(val, 10) || 2)}
                      placeholder="2"
                      placeholderTextColor={theme.colors.placeholder}
                    />
                    <Text style={[styles.unitText, { color: theme.colors.placeholder }]}>days</Text>
                  </View>
                </View>
              </View>
            )}
          </View>
          </View>

          {/* Frosted Blurred Overlay with Coming Soon Message */}
          <View
            style={[
              styles.comingSoonOverlay,
              { backgroundColor: isDarkMode ? 'rgba(11, 25, 44, 0.78)' : 'rgba(248, 250, 252, 0.82)' },
            ]}
          >
            <View
              style={[
                styles.comingSoonCard,
                {
                  backgroundColor: isDarkMode ? 'rgba(30, 41, 59, 0.96)' : 'rgba(255, 255, 255, 0.96)',
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <View style={[styles.comingSoonIconCircle, { backgroundColor: '#1677FF18' }]}>
                <MaterialCommunityIcons name="truck-delivery-outline" size={28} color="#1677FF" />
              </View>
              <View style={styles.comingSoonPill}>
                <MaterialCommunityIcons name="clock-outline" size={12} color="#1677FF" style={{ marginRight: 4 }} />
                <Text style={styles.comingSoonPillText}>COMING SOON</Text>
              </View>
              <Text style={[styles.comingSoonTitle, { color: theme.colors.text }]}>
                This feature coming soon
              </Text>
              <Text style={[styles.comingSoonSubtitle, { color: theme.colors.placeholder }]}>
                Collection & Delivery and Courtesy Car options are launching soon.
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 1B: SUPER ADMIN CATALOG SERVICES (WITH 6-TIER CC RATES)
          ══════════════════════════════════════════════════════════════════ */}
      {activeSection === 'catalog' && (
        <View style={styles.sectionWrap}>
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeaderBox}>
              <View style={[styles.sectionIconWrap, { backgroundColor: theme.colors.primary + '18' }]}>
                <MaterialCommunityIcons name="tag-multiple" size={22} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>Platform Catalog Services</Text>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder }]}>
                  Select services created by Super Admin (e.g. Engine Cleaning) and configure flat or 6-tier engine CC pricing.
                </Text>
              </View>
            </View>

            {/* Search Input */}
            <View style={[styles.catalogSearchBar, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
              <MaterialCommunityIcons name="magnify" size={18} color={theme.colors.placeholder} style={{ marginRight: 6 }} />
              <TextInput
                style={[styles.catalogSearchInput, { color: theme.colors.text }]}
                placeholder="Search catalog services..."
                placeholderTextColor={theme.colors.placeholder}
                value={catalogSearch}
                onChangeText={setCatalogSearch}
              />
              {catalogSearch.length > 0 && (
                <TouchableOpacity onPress={() => setCatalogSearch('')}>
                  <MaterialCommunityIcons name="close-circle" size={16} color={theme.colors.placeholder} />
                </TouchableOpacity>
              )}
            </View>

            {/* Category Filter Pills */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 10, gap: 6 }}>
              {catalogCategoryNames.map((catName) => {
                const isSel = catalogCategoryFilter === catName;
                return (
                  <TouchableOpacity
                    key={catName}
                    onPress={() => setCatalogCategoryFilter(catName)}
                    style={[
                      styles.catFilterChip,
                      {
                        backgroundColor: isSel ? LOGO_BLUE : (isDarkMode ? '#1E293B' : '#F1F5F9'),
                        borderColor: isSel ? LOGO_BLUE : theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: isSel ? '#FFFFFF' : theme.colors.text }}>
                      {catName}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {catalogLoading ? (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                <Text style={{ marginTop: 8, fontSize: 12, color: theme.colors.placeholder, fontFamily: fonts.regular }}>
                  Loading Super Admin service catalog...
                </Text>
              </View>
            ) : filteredCatalogSelections.length === 0 ? (
              <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                <MaterialCommunityIcons name="toolbox-outline" size={32} color={theme.colors.placeholder} />
                <Text style={{ marginTop: 6, fontSize: 12.5, color: theme.colors.placeholder, fontFamily: fonts.medium, textAlign: 'center' }}>
                  No platform catalog services found in "{catalogCategoryFilter}".
                </Text>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                {filteredCatalogSelections.map((svc) => {
                  const isExpanded = Boolean(expandedServiceIds[svc.id]);
                  const ccOn = Boolean(svc.ccPricing?.enabled);
                  return (
                    <View
                      key={svc.id}
                      style={[
                        styles.catalogSvcCard,
                        {
                          backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC',
                          borderColor: svc.selected ? LOGO_BLUE : theme.colors.border,
                        },
                      ]}
                    >
                      <View style={styles.catalogSvcTop}>
                        <TouchableOpacity
                          style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
                          onPress={() => handleToggleCatalogItem(svc.id)}
                          activeOpacity={0.75}
                        >
                          <MaterialCommunityIcons
                            name={svc.selected ? 'checkbox-marked' : 'checkbox-blank-outline'}
                            size={22}
                            color={svc.selected ? LOGO_BLUE : theme.colors.placeholder}
                            style={{ marginRight: 8 }}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.catalogSvcName, { color: theme.colors.text }]}>{svc.name}</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                              <View style={[styles.catBadgePill, { backgroundColor: theme.colors.primary + '15' }]}>
                                <Text style={[styles.catBadgeText, { color: theme.colors.primary }]}>{svc.category}</Text>
                              </View>
                              {ccOn && svc.selected && (
                                <View style={[styles.catBadgePill, { backgroundColor: '#10B98118' }]}>
                                  <Text style={[styles.catBadgeText, { color: '#059669' }]}>6 CC Rates</Text>
                                </View>
                              )}
                            </View>
                          </View>
                        </TouchableOpacity>
                      </View>

                      {svc.selected && (
                        <View style={[styles.catalogSvcBody, { borderTopColor: theme.colors.border }]}>
                          <View style={styles.inlineFormRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.miniFieldLabel, { color: theme.colors.placeholder }]}>
                                {ccOn ? 'Std 1.6L Rate (£)' : 'Flat Price (£)'}
                              </Text>
                              <TextInput
                                style={[styles.addonInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
                                keyboardType="decimal-pad"
                                value={svc.price}
                                onChangeText={(val) => handleUpdateCatalogField(svc.id, 'price', val)}
                                placeholder="45"
                                placeholderTextColor={theme.colors.placeholder}
                              />
                            </View>
                            <View style={{ width: 95 }}>
                              <Text style={[styles.miniFieldLabel, { color: theme.colors.placeholder }]}>Duration (min)</Text>
                              <TextInput
                                style={[styles.addonInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
                                keyboardType="number-pad"
                                value={svc.duration}
                                onChangeText={(val) => handleUpdateCatalogField(svc.id, 'duration', val)}
                                placeholder="45"
                                placeholderTextColor={theme.colors.placeholder}
                              />
                            </View>
                          </View>

                          {/* Per-Service CC Matrix Toggle */}
                          <View style={styles.ccToggleRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontSize: 11.5, fontFamily: fonts.bold, color: theme.colors.text }}>
                                Price by Engine CC (6 Brackets)
                              </Text>
                              <Text style={{ fontSize: 10, fontFamily: fonts.regular, color: theme.colors.placeholder }}>
                                Set different rates from 0-1200cc up to 3501cc+
                              </Text>
                            </View>
                            <Switch
                              value={ccOn}
                              onValueChange={(val) => handleToggleServiceCc(svc.id, val)}
                              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                              thumbColor="#FFFFFF"
                            />
                          </View>

                          {ccOn && (
                            <View style={{ marginTop: 8 }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                <TouchableOpacity
                                  onPress={() => setExpandedServiceIds((p) => ({ ...p, [svc.id]: !isExpanded }))}
                                  style={{ flexDirection: 'row', alignItems: 'center' }}
                                >
                                  <MaterialCommunityIcons
                                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                                    size={16}
                                    color={theme.colors.primary}
                                  />
                                  <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: theme.colors.primary, marginLeft: 3 }}>
                                    {isExpanded ? 'Hide CC Matrix' : 'Edit 6 CC Bracket Rates'}
                                  </Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => handleAutoScaleServiceCc(svc.id)}>
                                  <Text style={{ fontSize: 10.5, fontFamily: fonts.bold, color: '#059669' }}>
                                    ⚡ Auto-scale from £{svc.price || '45'}
                                  </Text>
                                </TouchableOpacity>
                              </View>

                              {isExpanded && (
                                <View style={styles.ccMatrixGrid}>
                                  {CC_BRACKET_META.map((b) => (
                                    <View key={b.key} style={[styles.ccGridCell, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}>
                                      <Text style={[styles.ccGridLabel, { color: theme.colors.placeholder }]} numberOfLines={1}>
                                        {b.label}
                                      </Text>
                                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                                        <Text style={{ fontSize: 11.5, fontFamily: fonts.bold, color: theme.colors.primary, marginRight: 2 }}>£</Text>
                                        <TextInput
                                          style={[styles.ccGridInput, { color: theme.colors.text }]}
                                          keyboardType="decimal-pad"
                                          value={String(svc.ccPricing?.[b.key] ?? '')}
                                          onChangeText={(val) => handleUpdateServiceCcPrice(svc.id, b.key, val)}
                                          placeholder="0"
                                          placeholderTextColor={theme.colors.placeholder}
                                        />
                                      </View>
                                    </View>
                                  ))}
                                </View>
                              )}
                            </View>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {!isStaffReadOnly && (
              <TouchableOpacity
                onPress={handleOpenAddCustomService}
                activeOpacity={0.8}
                style={{
                  marginTop: 14,
                  padding: 12,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: LOGO_BLUE,
                  backgroundColor: isDarkMode ? '#1677FF14' : '#EFF6FF',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={{ fontSize: 12.5, fontFamily: fonts.bold, color: LOGO_BLUE }}>
                    Don't see your service above?
                  </Text>
                  <Text style={{ fontSize: 11, fontFamily: fonts.regular, color: theme.colors.placeholder, marginTop: 2 }}>
                    Add your own custom service & rates and send to Super Admin for approval.
                  </Text>
                </View>
                <View style={[styles.addAddonBtn, { backgroundColor: LOGO_BLUE }]}>
                  <MaterialCommunityIcons name="plus" size={15} color="#FFFFFF" style={{ marginRight: 3 }} />
                  <Text style={styles.addAddonBtnText}>Add Custom</Text>
                </View>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 1C: GARAGE CUSTOM SERVICES (SUPER ADMIN APPROVAL + CC)
          ══════════════════════════════════════════════════════════════════ */}
      {activeSection === 'custom' && (
        <View style={styles.sectionWrap}>
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.addonsHeaderRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>Custom Services (Super Admin Approval)</Text>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder }]}>
                  Add your own workshop services with flat or 6-tier CC rates and send to Super Admin for approval. Approved services appear live to customers.
                </Text>
              </View>
              {!isStaffReadOnly && (
                <TouchableOpacity
                  style={[styles.addAddonBtn, { backgroundColor: LOGO_BLUE }]}
                  onPress={() => {
                    if (showCustomForm) {
                      resetCustomForm();
                      setShowCustomForm(false);
                    } else {
                      resetCustomForm();
                      setShowCustomForm(true);
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name={showCustomForm ? 'close' : 'plus'} size={15} color="#FFFFFF" style={{ marginRight: 3 }} />
                  <Text style={styles.addAddonBtnText}>{showCustomForm ? 'Cancel' : 'Add Custom'}</Text>
                </TouchableOpacity>
              )}
            </View>

            {showCustomForm && !isStaffReadOnly && (
              <View style={[styles.inlineAddonForm, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9', borderColor: theme.colors.border }]}>
                <Text style={[styles.formSubHeader, { color: theme.colors.text }]}>
                  {editingCustomService
                    ? `Edit "${editingCustomService.name}"`
                    : 'Add Custom Service & Send for Super Admin Approval'}
                </Text>
                <TextInput
                  style={[styles.addonInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
                  placeholder="Service Name (e.g. Hybrid Battery Conditioning)"
                  placeholderTextColor={theme.colors.placeholder}
                  value={customName}
                  onChangeText={setCustomName}
                />

                <Text style={[styles.miniFieldLabel, { color: theme.colors.placeholder, marginTop: 8 }]}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
                  {customCategoryOptions.map((catOpt) => {
                    const isSel = customCategory === catOpt;
                    return (
                      <TouchableOpacity
                        key={catOpt}
                        onPress={() => setCustomCategory(catOpt)}
                        style={[
                          styles.catFilterChip,
                          {
                            backgroundColor: isSel ? LOGO_BLUE : theme.colors.card,
                            borderColor: isSel ? LOGO_BLUE : theme.colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: isSel ? '#FFFFFF' : theme.colors.text }}>
                          {catOpt}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={styles.inlineFormRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.miniFieldLabel, { color: theme.colors.placeholder }]}>
                      {customCcEnabled ? 'Base 1.6L Price (£)' : 'Service Rate (£)'}
                    </Text>
                    <TextInput
                      style={[styles.addonInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
                      placeholder="95"
                      placeholderTextColor={theme.colors.placeholder}
                      keyboardType="decimal-pad"
                      value={customBasePrice}
                      onChangeText={(val) => {
                        setCustomBasePrice(val);
                        if (customCcEnabled && val) handleAutoScaleCustomForm(val);
                      }}
                    />
                  </View>
                  <View style={{ width: 95 }}>
                    <Text style={[styles.miniFieldLabel, { color: theme.colors.placeholder }]}>Duration (min)</Text>
                    <TextInput
                      style={[styles.addonInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
                      placeholder="60"
                      placeholderTextColor={theme.colors.placeholder}
                      keyboardType="number-pad"
                      value={customDuration}
                      onChangeText={setCustomDuration}
                    />
                  </View>
                </View>
                <TextInput
                  style={[styles.addonInput, { marginTop: 8, color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
                  placeholder="Short Description for Customers"
                  placeholderTextColor={theme.colors.placeholder}
                  value={customDesc}
                  onChangeText={setCustomDesc}
                />

                <View style={styles.ccToggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11.5, fontFamily: fonts.bold, color: theme.colors.text }}>
                      Set 6-Tier Engine CC Rates
                    </Text>
                    <Text style={{ fontSize: 10, fontFamily: fonts.regular, color: theme.colors.placeholder }}>
                      Price scales automatically across 0-1200cc to 3501cc+
                    </Text>
                  </View>
                  <Switch
                    value={customCcEnabled}
                    onValueChange={(val) => {
                      setCustomCcEnabled(val);
                      if (val) handleAutoScaleCustomForm();
                    }}
                    trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {customCcEnabled && (
                  <View style={{ marginTop: 8 }}>
                    <View style={styles.ccMatrixGrid}>
                      {CC_BRACKET_META.map((b) => (
                        <View key={b.key} style={[styles.ccGridCell, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}>
                          <Text style={[styles.ccGridLabel, { color: theme.colors.placeholder }]} numberOfLines={1}>
                            {b.label}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                            <Text style={{ fontSize: 11.5, fontFamily: fonts.bold, color: theme.colors.primary, marginRight: 2 }}>£</Text>
                            <TextInput
                              style={[styles.ccGridInput, { color: theme.colors.text }]}
                              keyboardType="decimal-pad"
                              value={customCcValues[b.key] || ''}
                              onChangeText={(val) => setCustomCcValues((prev) => ({ ...prev, [b.key]: val.replace(/[^0-9.]/g, '') }))}
                              placeholder="0"
                              placeholderTextColor={theme.colors.placeholder}
                            />
                          </View>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <TouchableOpacity
                  style={[styles.submitAddonBtn, { backgroundColor: LOGO_BLUE, marginTop: 10 }]}
                  onPress={handleSubmitCustomServiceForApproval}
                  disabled={submittingCustom}
                  activeOpacity={0.8}
                >
                  {submittingCustom ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitAddonBtnText}>
                      {editingCustomService
                        ? (editingCustomService.status === 'Rejected'
                            ? 'Update & Resubmit for Approval'
                            : 'Save Custom Service Rates')
                        : 'Submit for Super Admin Approval'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {/* Existing Garage Custom Services List */}
            {garageCustomServices.length === 0 ? (
              <View style={{ paddingVertical: 18, alignItems: 'center' }}>
                <MaterialCommunityIcons name="star-outline" size={30} color={theme.colors.placeholder} />
                <Text style={{ marginTop: 6, fontSize: 12, color: theme.colors.placeholder, fontFamily: fonts.medium, textAlign: 'center' }}>
                  No custom services added yet. Tap "Add Custom" above to create your own service, set its rates, and submit for Super Admin approval.
                </Text>
              </View>
            ) : (
              <View style={styles.addonItemsList}>
                {garageCustomServices.map((svc: any, idx: number) => {
                  const sId = svc._id || svc.id || `custom_${idx}`;
                  const statusStr = svc.status || 'Pending';
                  const badgeBg = statusStr === 'Approved' ? '#ECFDF5' : statusStr === 'Rejected' ? '#FEF2F2' : '#FFFBEB';
                  const badgeColor = statusStr === 'Approved' ? '#059669' : statusStr === 'Rejected' ? '#DC2626' : '#D97706';
                  const catDisplay = svc.category && svc.category !== 'Others' ? svc.category : 'Custom';
                  const ccPrices = svc.ccPricing?.enabled
                    ? CC_BRACKET_META.map((b) => Number(svc.ccPricing[b.key])).filter((v) => !isNaN(v) && v > 0)
                    : [];
                  const priceLabel = ccPrices.length > 0
                    ? `£${Math.min(...ccPrices)}–£${Math.max(...ccPrices)} (CC)`
                    : `£${Number(svc.price || 0).toFixed(2)}`;

                  return (
                    <View
                      key={sId}
                      style={[
                        styles.addonItemCard,
                        { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border },
                      ]}
                    >
                      <View style={styles.addonItemMain}>
                        <View style={styles.addonItemTitleRow}>
                          <Text style={[styles.addonItemName, { color: theme.colors.text }]} numberOfLines={1}>
                            {svc.name}
                          </Text>
                          <Text style={[styles.addonItemPriceTag, { color: theme.colors.primary }]}>
                            {priceLabel}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                          <View style={[styles.catBadgePill, { backgroundColor: badgeBg }]}>
                            <Text style={[styles.catBadgeText, { color: badgeColor }]}>
                              {statusStr === 'Approved' ? `Approved & Live` : statusStr === 'Rejected' ? 'Rejected' : 'Pending Super Admin'}
                            </Text>
                          </View>
                          <View style={[styles.catBadgePill, { backgroundColor: theme.colors.primary + '15' }]}>
                            <Text style={[styles.catBadgeText, { color: theme.colors.primary }]}>{catDisplay}</Text>
                          </View>
                          <Text style={{ fontSize: 10, color: theme.colors.placeholder }}>{svc.duration || 60} mins</Text>
                        </View>
                        {svc.description && svc.description.trim() ? (
                          <Text style={{ fontSize: 11, color: theme.colors.placeholder, marginTop: 4, fontFamily: fonts.regular }} numberOfLines={2}>
                            {svc.description.trim()}
                          </Text>
                        ) : null}
                        {svc.ccPricing?.enabled ? (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                            {CC_BRACKET_META.map((band) => {
                              const rawVal = svc.ccPricing?.[band.key];
                              const pVal = rawVal !== undefined && rawVal !== null ? Number(rawVal) : Number(svc.price || 0);
                              return (
                                <View
                                  key={band.key}
                                  style={{
                                    paddingHorizontal: 6,
                                    paddingVertical: 3,
                                    borderRadius: 5,
                                    borderWidth: 1,
                                    borderColor: theme.colors.border,
                                    backgroundColor: theme.colors.card,
                                  }}
                                >
                                  <Text style={{ fontSize: 9.5, fontFamily: fonts.semiBold, color: theme.colors.text }}>
                                    {band.label}: <Text style={{ color: theme.colors.primary, fontFamily: fonts.bold }}>£{pVal.toFixed(0)}</Text>
                                  </Text>
                                </View>
                              );
                            })}
                          </View>
                        ) : null}
                        {svc.status === 'Rejected' && svc.rejectionReason ? (
                          <Text style={{ fontSize: 10.5, color: '#DC2626', marginTop: 4, fontFamily: fonts.medium }}>
                            Reason: {svc.rejectionReason}
                          </Text>
                        ) : null}
                      </View>

                      {!isStaffReadOnly && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <TouchableOpacity
                            onPress={() => handleStartEditCustomService(svc)}
                            style={styles.deleteAddonBtn}
                            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                          >
                            <MaterialCommunityIcons name="pencil-outline" size={18} color={LOGO_BLUE} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleDeleteGarageCustomService(svc)}
                            disabled={deletingCustomId === sId}
                            style={styles.deleteAddonBtn}
                            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                          >
                            {deletingCustomId === sId ? (
                              <ActivityIndicator size="small" color="#EF4444" />
                            ) : (
                              <MaterialCommunityIcons name="delete-outline" size={18} color="#EF4444" />
                            )}
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 4: LABOUR RATES
          ══════════════════════════════════════════════════════════════════ */}
      {activeSection === 'labour_addons' && (
        <View style={styles.sectionWrap}>
          {/* Workshop Labour Rates Card */}
          <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeaderBox}>
              <View style={[styles.sectionIconWrap, { backgroundColor: theme.colors.primary + '18' }]}>
                <MaterialCommunityIcons name="clock-outline" size={22} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.cardHeaderTitle, { color: theme.colors.text }]}>Workshop Labour Rates</Text>
                <Text style={[styles.cardHeaderSub, { color: theme.colors.placeholder }]}>
                  Used for dynamic quote & repair calculations across your bookings.
                </Text>
              </View>
            </View>

            {/* Mechanical Labour Row */}
            <View style={[styles.labourRowCard, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text style={[styles.labourFieldTitle, { color: theme.colors.text }]}>Mechanical Labour</Text>
                <Text style={[styles.labourFieldSub, { color: theme.colors.placeholder }]}>
                  Standard petrol & diesel repairs
                </Text>
              </View>
              <View style={[styles.priceInputWrap, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                <TextInput
                  style={[styles.priceInput, { color: theme.colors.text }]}
                  keyboardType="decimal-pad"
                  value={String(labourRates.mechanical || 60)}
                  onChangeText={(val) => handleLabourChange('mechanical', val)}
                  placeholder="60.00"
                  placeholderTextColor={theme.colors.placeholder}
                  selectTextOnFocus
                />
                <Text style={[styles.unitText, { color: theme.colors.placeholder }]}>/hr</Text>
              </View>
            </View>

            {/* EV Labour Row */}
            <View style={[styles.labourRowCard, { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border }]}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text style={[styles.labourFieldTitle, { color: theme.colors.text }]}>Electric Vehicle (EV) Labour</Text>
                <Text style={[styles.labourFieldSub, { color: theme.colors.placeholder }]}>
                  High-voltage certified EV technician rate
                </Text>
              </View>
              <View style={[styles.priceInputWrap, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                <Text style={[styles.currencySymbol, { color: theme.colors.primary }]}>£</Text>
                <TextInput
                  style={[styles.priceInput, { color: theme.colors.text }]}
                  keyboardType="decimal-pad"
                  value={String(labourRates.ev || 75)}
                  onChangeText={(val) => handleLabourChange('ev', val)}
                  placeholder="75.00"
                  placeholderTextColor={theme.colors.placeholder}
                  selectTextOnFocus
                />
                <Text style={[styles.unitText, { color: theme.colors.placeholder }]}>/hr</Text>
              </View>
            </View>
          </View>

          {customProducts.length > 0 && (
            <View style={[styles.contentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
              <Text style={[styles.cardHeaderTitle, { color: theme.colors.text, marginBottom: 6 }]}>Legacy Workshop Add-ons</Text>
              <View style={styles.addonItemsList}>
                {customProducts.map((prod: any, idx: number) => {
                  const isEnabled = prod.enabled !== false;
                  return (
                    <View
                      key={prod.name || idx}
                      style={[
                        styles.addonItemCard,
                        { backgroundColor: isDarkMode ? '#1E293B' : '#F8FAFC', borderColor: theme.colors.border, opacity: isEnabled ? 1 : 0.6 },
                      ]}
                    >
                      <View style={styles.addonItemMain}>
                        <View style={styles.addonItemTitleRow}>
                          <Text style={[styles.addonItemName, { color: theme.colors.text }]} numberOfLines={1}>
                            {prod.name}
                          </Text>
                          <Text style={[styles.addonItemPriceTag, { color: theme.colors.primary }]}>
                            £{Number(prod.price || 0).toFixed(2)}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.addonItemActions}>
                        <Switch
                          value={isEnabled}
                          onValueChange={(val) => handleToggleCustomProduct(idx, val)}
                          trackColor={{ false: '#CBD5E1', true: '#10B981' }}
                          thumbColor="#FFFFFF"
                        />
                        <TouchableOpacity onPress={() => handleDeleteCustomProduct(idx)} style={styles.deleteAddonBtn}>
                          <MaterialCommunityIcons name="delete-outline" size={18} color="#EF4444" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      )}

      {/* Optional Standalone Save Button */}
      {showSaveButton && onSave && (
        <TouchableOpacity
          style={[styles.saveBtn, { backgroundColor: LOGO_BLUE }]}
          onPress={() => {
            // 1. MOT Validation
            const motStandalone = Number(pricing.mot?.class4Standalone ?? (pricing.mot as any)?.standalonePrice ?? 54.85);
            if (isNaN(motStandalone) || motStandalone <= 0) {
              Alert.alert('Validation Error', 'Please enter a valid price for Class 4 MOT.');
              return;
            }
            if (motStandalone > 54.85) {
              Alert.alert('DVSA Statutory Limit', `Class 4 MOT price (£${motStandalone.toFixed(2)}) exceeds the official UK DVSA maximum statutory fee of £54.85.`);
              return;
            }

            // 2. Servicing Tiers Validation
            if (pricing.servicingTiers) {
              for (const [bracket, tier] of Object.entries(pricing.servicingTiers)) {
                if (!tier) continue;
                if (Number(tier.interim) <= 0 || Number(tier.full) <= 0 || Number(tier.major) <= 0) {
                  Alert.alert('Validation Error', `Please enter valid prices for all services in bracket ${bracket}.`);
                  return;
                }
                if (Number(tier.full) < Number(tier.interim)) {
                  Alert.alert('Validation Error', `In ${bracket}, Full Service price (£${tier.full}) cannot be lower than Interim Service price (£${tier.interim}).`);
                  return;
                }
                if (Number(tier.major) < Number(tier.full)) {
                  Alert.alert('Validation Error', `In ${bracket}, Major Service price (£${tier.major}) cannot be lower than Full Service price (£${tier.full}).`);
                  return;
                }
              }
            }

            // 3. Custom Products Validation
            if (Array.isArray(pricing.customProducts)) {
              for (const cp of pricing.customProducts) {
                if (!cp.name || !cp.name.trim()) {
                  Alert.alert('Validation Error', 'All workshop add-on products must have a name.');
                  return;
                }
                if (isNaN(Number(cp.price)) || Number(cp.price) < 0) {
                  Alert.alert('Validation Error', `Please enter a valid price for "${cp.name}".`);
                  return;
                }
              }
            }

            onSave();
          }}
          disabled={isSaving}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="content-save-check" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.saveBtnText}>
            {isSaving ? 'Saving Rates...' : (!hasSavedServices ? 'Add & Save Rates' : 'Save Pricing Rates')}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  // Top Preset Banner
  presetBanner: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  presetBannerContent: {
    width: '100%',
  },
  presetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  presetIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  presetBannerTitle: {
    fontSize: 13.5,
    fontFamily: fonts.bold,
  },
  presetBannerSub: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginTop: 2,
    lineHeight: 15,
  },
  applyDefaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  applyDefaultBtnText: {
    fontSize: 12,
    fontFamily: fonts.semiBold,
  },

  // Horizontal Scroll Subtabs
  subTabsContainer: {
    marginBottom: 14,
  },
  subTabsContent: {
    gap: 8,
    paddingVertical: 2,
  },
  subTabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  subTabText: {
    fontSize: 12,
    fontFamily: fonts.bold,
  },

  // Sections
  sectionWrap: {
    marginBottom: 10,
  },

  // Quick Rate Tools Bar
  quickToolsWrapper: {
    marginBottom: 14,
  },
  quickToolsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  quickAdjustLabel: {
    fontSize: 11.5,
    fontFamily: fonts.semiBold,
  },
  quickAdjustScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  quickAdjustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  quickAdjustText: {
    fontSize: 11,
    fontFamily: fonts.semiBold,
  },

  // CC Bracket Selector
  bracketSectionHeader: {
    marginBottom: 8,
  },
  sectionHeading: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
  },
  sectionSubHeading: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginTop: 2,
  },
  bracketPillsContainer: {
    gap: 8,
    paddingBottom: 12,
  },
  bracketPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    minWidth: 115,
  },
  bracketPillSelected: {
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  bracketPillTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bracketPillLabel: {
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  bracketPillSub: {
    fontSize: 10,
    fontFamily: fonts.regular,
    marginTop: 2,
  },

  // Active Bracket Details Card
  bracketDetailsCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  bracketHeaderRow: {
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#00000010',
  },
  bracketBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  bracketCcBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 8,
  },
  bracketCcBadgeText: {
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  bracketCarType: {
    fontSize: 13,
    fontFamily: fonts.bold,
    flex: 1,
  },
  bracketExamplesText: {
    fontSize: 11,
    fontFamily: fonts.regular,
  },

  // 4 Service Rates List
  serviceRatesList: {
    gap: 10,
  },
  serviceItemCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  serviceItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  serviceTitleCol: {
    flex: 1,
    marginRight: 10,
  },
  serviceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  serviceIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  serviceName: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  popularBadge: {
    backgroundColor: '#10B9811F',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 6,
  },
  popularBadgeText: {
    color: '#10B981',
    fontSize: 8.5,
    fontFamily: fonts.bold,
  },
  serviceIntervalText: {
    fontSize: 11,
    fontFamily: fonts.regular,
    lineHeight: 14,
  },

  // Clean Price Input Wrap (Guaranteed fit & no clipping)
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    height: 38,
    width: 100,
  },
  currencySymbol: {
    fontSize: 13,
    fontFamily: fonts.bold,
    marginRight: 4,
  },
  priceInput: {
    fontSize: 13,
    fontFamily: fonts.bold,
    flex: 1,
    padding: 0,
    height: '100%',
  },

  // 6-Bracket Matrix Card
  matrixCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  matrixCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  matrixCardTitle: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
  },
  matrixCardSub: {
    fontSize: 10.5,
    fontFamily: fonts.regular,
    marginTop: 2,
  },
  matrixTableInner: {
    minWidth: 440,
  },
  matrixHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  matrixHeadCol: {
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  colBracket: {
    width: 130,
    paddingRight: 6,
  },
  colPrice: {
    width: 76,
    textAlign: 'center',
  },
  matrixDataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 6,
    marginVertical: 1,
  },
  matrixCellBracket: {
    fontSize: 11.5,
    fontFamily: fonts.bold,
  },
  matrixCellSub: {
    fontSize: 9.5,
    fontFamily: fonts.regular,
    marginTop: 1,
  },
  matrixCellPrice: {
    fontSize: 11.5,
    fontFamily: fonts.semiBold,
  },

  // Generic Content Card
  contentCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  cardHeaderBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeaderTitle: {
    fontSize: 13.5,
    fontFamily: fonts.bold,
  },
  cardHeaderSub: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginTop: 2,
    lineHeight: 15,
  },

  // MOT Section Styles
  motItemBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 8,
  },
  motItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  motItemTitle: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
  },
  savingPillRow: {
    flexDirection: 'row',
    marginTop: 3,
    marginBottom: 2,
  },
  savingTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  savingTagText: {
    fontSize: 10,
    fontFamily: fonts.bold,
  },
  motItemDesc: {
    fontSize: 10.5,
    fontFamily: fonts.regular,
    marginTop: 3,
    lineHeight: 14,
  },

  // Delivery Section Styles
  freeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  freeBadgeText: {
    fontSize: 10.5,
    fontFamily: fonts.bold,
  },
  deliveryConfigFields: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 10,
  },
  deliveryFieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deliveryFieldLabel: {
    fontSize: 12,
    fontFamily: fonts.medium,
  },
  smallInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    height: 34,
    width: 80,
  },
  smallInput: {
    fontSize: 12,
    fontFamily: fonts.bold,
    padding: 0,
    flex: 1,
    height: '100%',
  },
  unitText: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginLeft: 3,
  },

  // Labour Section Styles
  labourRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  labourFieldTitle: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
  },
  labourFieldSub: {
    fontSize: 10.5,
    fontFamily: fonts.regular,
    marginTop: 2,
  },

  // Custom Addons Section Styles
  addonsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  addAddonBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
  },
  addAddonBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontFamily: fonts.bold,
  },
  inlineAddonForm: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
  },
  formSubHeader: {
    fontSize: 12,
    fontFamily: fonts.bold,
    marginBottom: 6,
  },
  addonInput: {
    height: 36,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: 12,
    fontFamily: fonts.regular,
  },
  inlineFormRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  addonInputWrap: {},
  submitAddonBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 6,
    marginTop: 8,
  },
  submitAddonBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  addonItemsList: {
    gap: 8,
  },
  addonItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  addonItemMain: {
    flex: 1,
    marginRight: 8,
  },
  addonItemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  addonItemName: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
    flex: 1,
  },
  addonItemPriceTag: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
    marginLeft: 6,
  },
  addonItemDesc: {
    fontSize: 10.5,
    fontFamily: fonts.regular,
    lineHeight: 14,
  },
  addonItemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  deleteAddonBtn: {
    padding: 4,
  },

  // Save Button
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 8,
    marginBottom: 20,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: fonts.bold,
  },
  catalogSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
    marginBottom: 10,
  },
  catalogSearchInput: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: fonts.regular,
    padding: 0,
  },
  catFilterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  catalogSvcCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  catalogSvcTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  catalogSvcName: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  catBadgePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  catBadgeText: {
    fontSize: 9.5,
    fontFamily: fonts.bold,
  },
  catalogSvcBody: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  miniFieldLabel: {
    fontSize: 10,
    fontFamily: fonts.semiBold,
    marginBottom: 3,
  },
  ccToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  ccMatrixGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  ccGridCell: {
    width: '48.5%',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  ccGridLabel: {
    fontSize: 9.5,
    fontFamily: fonts.semiBold,
  },
  ccGridInput: {
    flex: 1,
    fontSize: 12,
    fontFamily: fonts.bold,
    padding: 0,
    height: 22,
  },
  comingSoonWrapper: {
    position: 'relative',
    minHeight: 280,
    borderRadius: 14,
    overflow: 'hidden',
  },
  comingSoonOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    borderRadius: 14,
  },
  comingSoonCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
  },
  comingSoonIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  comingSoonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1677FF15',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 8,
  },
  comingSoonPillText: {
    color: '#1677FF',
    fontSize: 10.5,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
  },
  comingSoonTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
    textAlign: 'center',
    marginBottom: 5,
  },
  comingSoonSubtitle: {
    fontSize: 12.5,
    fontFamily: fonts.regular,
    textAlign: 'center',
    lineHeight: 18,
  },
  liveCcGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  liveCcChip: {
    minWidth: '30%',
    flexGrow: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
});

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../context/ThemeContext';
import { useAppValues, GaragePricing, DEFAULT_UK_BENCHMARK_PRICING } from '../context/DataContext';
import { fonts } from '../theme/theme';
import HeaderMenuButton from '../components/HeaderMenuButton';
import TieredPricingConfigurator, {
  CatalogServiceSelection,
  buildCatalogSelections,
} from '../components/TieredPricingConfigurator';

export default function AdminServicesScreen({ navigation }: any) {
  const { theme, isDarkMode } = useAppTheme();
  const {
    user,
    garages,
    currentGarage,
    fetchCurrentGarage,
    fetchGaragePricing,
    updateGaragePricing,
    fetchServiceCatalog,
    selectCatalogServices,
  } = useAppValues();

  const isGarageAdmin =
    user?.role === 'garage_admin' || user?.role === 'admin' || user?.role === 'super_admin';
  const isStaff = user?.role === 'staff';

  // Selected Garage resolution
  const myGarageId = user?.garageId || currentGarage?._id || currentGarage?.id || (garages.length > 0 ? garages[0]._id || garages[0].id : '');
  const [selectedGarageId] = useState<string>(myGarageId || '');

  const [pricing, setPricing] = useState<GaragePricing>(DEFAULT_UK_BENCHMARK_PRICING);
  const [catalogGroups, setCatalogGroups] = useState<any[]>([]);
  const [catalogSelections, setCatalogSelections] = useState<CatalogServiceSelection[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);

  const isFetchingRef = useRef(false);
  const hasLoadedOnceRef = useRef(false);

  const activeGarageObj =
    (currentGarage && String(currentGarage._id || currentGarage.id) === String(selectedGarageId || myGarageId)
      ? currentGarage
      : garages.find((g: any) => String(g._id || g.id) === String(selectedGarageId || myGarageId))) || currentGarage;

  const fallbackGarageId = garages[0]?._id || garages[0]?.id || '';
  const targetGarageId = selectedGarageId || user?.garageId || currentGarage?._id || currentGarage?.id || fallbackGarageId;

  const loadPricing = useCallback(async (targetId?: string, isManualRefresh = false) => {
    const targetGId = targetId || targetGarageId;
    if (!targetGId) {
      setLoading(false);
      return;
    }

    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    try {
      if (!hasLoadedOnceRef.current && !isManualRefresh) {
        setLoading(true);
      }
      const [p, groups, freshGarage] = await Promise.all([
        fetchGaragePricing(targetGId).catch(() => null),
        fetchServiceCatalog().catch(() => []),
        fetchCurrentGarage().catch(() => null),
      ]);
      if (p && (p.servicingTiers || p.servicing)) {
        setPricing(p);
      }
      const resolvedGroups = Array.isArray(groups) ? groups : [];
      setCatalogGroups(resolvedGroups);
      const garageSvcs = freshGarage?.services || [];
      setCatalogSelections(
        buildCatalogSelections(
          resolvedGroups,
          garageSvcs,
          Boolean(freshGarage?.servicesConfigured ?? (garageSvcs.length > 0))
        )
      );
      hasLoadedOnceRef.current = true;
    } catch (err: any) {
      console.warn('Could not fetch garage pricing:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
      isFetchingRef.current = false;
    }
  }, [targetGarageId, fetchGaragePricing, fetchServiceCatalog, fetchCurrentGarage]);

  useEffect(() => {
    loadPricing();
  }, [loadPricing]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadPricing(targetGarageId, true);
  }, [loadPricing, targetGarageId]);

  const handleSavePricing = async () => {
    if (!isGarageAdmin) {
      Alert.alert('Permission Denied', 'Only the Garage Owner / Admin can update pricing rates.');
      return;
    }
    const targetGId = targetGarageId;
    if (!targetGId) {
      Alert.alert('Error', 'No garage identified.');
      return;
    }
    setSavingPricing(true);
    try {
      const selectedPayload = catalogSelections
        .filter((s) => s.selected)
        .map((s) => {
          const parsedPrice = parseFloat(s.price);
          const parsedDur = parseInt(s.duration, 10);
          return {
            serviceId: s.serviceId,
            name: s.name,
            category: s.category,
            price: !isNaN(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 45,
            duration: !isNaN(parsedDur) && parsedDur > 0 ? parsedDur : 45,
            description: s.description,
            isActive: true,
            ccPricing: s.ccPricing,
          };
        });

      const catalogRes = await selectCatalogServices(targetGId, selectedPayload);
      const pricingRes = await updateGaragePricing(targetGId, pricing);

      if (pricingRes?.pricing && (pricingRes.pricing.servicingTiers || pricingRes.pricing.servicing)) {
        setPricing(pricingRes.pricing);
      }
      const latestServices = Array.isArray(pricingRes?.services)
        ? pricingRes.services
        : (Array.isArray(catalogRes?.services) ? catalogRes.services : null);
      if (latestServices && catalogGroups.length > 0) {
        setCatalogSelections(buildCatalogSelections(catalogGroups, latestServices, true));
      }
      fetchCurrentGarage().catch(() => null);

      Alert.alert(
        'Pricing & Services Saved! 🏷️',
        'Updated 6-tier CC matrix, Super Admin catalog selections (with CC pricing), MOT pricing, and delivery options.'
      );
    } catch (e: any) {
      Alert.alert('Save Error', e.message || 'Failed to save pricing rates.');
    } finally {
      setSavingPricing(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <View style={{ flex: 1 }}>
        {/* Top Navbar */}
        <View style={[styles.navbar, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
          <View style={styles.navLeft}>
            <HeaderMenuButton style={{ marginRight: 8 }} />
            {navigation.canGoBack && navigation.canGoBack() ? (
              <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} activeOpacity={0.7}>
                <MaterialCommunityIcons name="arrow-left" size={22} color={theme.colors.text} />
              </TouchableOpacity>
            ) : null}

            <View style={styles.navTitleGroup}>
              <Text style={[styles.navTitle, { color: theme.colors.text }]}>Servicing & Pricing</Text>
            </View>
          </View>

          {isStaff && (
            <View style={[styles.viewOnlyBadge, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
              <Text style={[styles.viewOnlyText, { color: theme.colors.placeholder }]}>View-Only</Text>
            </View>
          )}
        </View>

        {loading && !refreshing ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={[styles.loadingText, { color: theme.colors.placeholder }]}>
              Loading pricing configuration...
            </Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[theme.colors.primary]} />
            }
          >
            <TieredPricingConfigurator
              garageId={selectedGarageId || myGarageId}
              pricing={pricing}
              onChange={setPricing}
              catalogGroups={catalogGroups}
              catalogSelections={catalogSelections}
              onCatalogSelectionsChange={setCatalogSelections}
              garageServices={activeGarageObj?.services || []}
              onGarageServicesRefresh={() => fetchCurrentGarage()}
              isSaving={savingPricing}
              onSave={handleSavePricing}
              showSaveButton={isGarageAdmin}
            />
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  navbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  navLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backBtn: {
    padding: 4,
    marginRight: 6,
  },
  navTitleGroup: {
    flex: 1,
  },
  navTitle: {
    fontFamily: fonts.bold,
    fontSize: 16.5,
    letterSpacing: -0.3,
  },
  viewOnlyBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  viewOnlyText: {
    fontSize: 11,
    fontFamily: fonts.semiBold,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    fontFamily: fonts.regular,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 40,
  },
});

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Text,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  LayoutAnimation,
  Platform,
  UIManager,
  Linking,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme/theme';
import { useAppValues, BASE_URL } from '../context/DataContext';
import { usePaginatedList } from '../hooks/usePaginatedList';
import LoadMoreFooter from '../components/LoadMoreFooter';
import { SafeAreaView } from 'react-native-safe-area-context';
import { validateMotExpiryDate } from '../utils/validationUtils';
import { formatShortDate, formatShortDayMonth, formatAuditDateTime } from '../utils/dateUtils';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function CustomerDetailScreen({ route, navigation }: any) {
  const { theme } = useAppTheme();
  const { user, customers, vehicles, alerts, rescheduleBooking, refreshData, token, authFetch } = useAppValues();

  const customerId = route.params?.customerId || route.params?.customer?.id || route.params?.customer?._id;
  const passedCustomer = route.params?.customer || null;

  const [activeTab, setActiveTab] = useState<'vehicles' | 'bookings' | 'history'>('vehicles');
  const [refreshing, setRefreshing] = useState(false);
  const [fetchedCustomer, setFetchedCustomer] = useState<any>(null);
  const [loadingCustomer, setLoadingCustomer] = useState(false);

  const localCustomer = customers.find((c) => 
    String(c.id).toLowerCase() === String(customerId || '').toLowerCase() ||
    String(c._id || '').toLowerCase() === String(customerId || '').toLowerCase()
  );

  const customer = passedCustomer || localCustomer || fetchedCustomer;

  const customerVehicles = vehicles.filter((v) => 
    v.customerId && String(v.customerId).toLowerCase() === String(customerId || '').toLowerCase()
  );
  const customerBookings = alerts.filter((a) => 
    a.type === 'BOOKED' && a.customerId && String(a.customerId).toLowerCase() === String(customerId || '').toLowerCase()
  );

  const auditMatchTerms = useMemo(() => {
    if (!customer) return '';
    const terms: string[] = [];
    const fullName = `${customer.firstName || ''} ${customer.lastName || ''}`.trim();
    if (fullName.length >= 2) terms.push(fullName);
    if (customer.email && String(customer.email).trim().length >= 2) terms.push(String(customer.email).trim());
    customerVehicles.forEach((v) => {
      if (v.registrationNumber && String(v.registrationNumber).trim().length >= 2) {
        terms.push(String(v.registrationNumber).trim());
      }
    });
    return Array.from(new Set(terms)).join(',');
  }, [customer, customerVehicles]);

  const auditsPagination = usePaginatedList<any>({
    endpoint: '/audit',
    authFetch,
    dataKey: 'audits',
    limit: 20,
    params: {
      terms: auditMatchTerms || undefined,
    },
    enabled: activeTab === 'history' && Boolean(auditMatchTerms) && user?.role !== 'staff' && user?.role !== 'customer',
  });
  const customerAudits = auditsPagination.items;

  useEffect(() => {
    let isMounted = true;
    if (!passedCustomer && !localCustomer && customerId) {
      setLoadingCustomer(true);
      authFetch(`${BASE_URL}/customers/${customerId}`, {
        headers: {}
      })
        .then(res => res.json())
        .then(data => {
          if (isMounted && data && !data.error) {
            setFetchedCustomer(data);
          }
        })
        .catch(err => console.error('Error fetching customer details in Admin:', err))
        .finally(() => {
          if (isMounted) setLoadingCustomer(false);
        });
    }
    return () => { isMounted = false; };
  }, [customerId, passedCustomer, localCustomer, token]);

  if (loadingCustomer && !customer) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={{ marginTop: 10, color: theme.colors.text }}>Loading customer details...</Text>
      </SafeAreaView>
    );
  }

  if (!customer) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: theme.colors.text }}>Customer not found.</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 12 }}>
          <Text style={{ color: theme.colors.primary, fontFamily: fonts.bold }}>Go Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const getBookingSlot = (makeModel: string) => {
    const parts = makeModel.split(' - Slot: ');
    return parts.length > 1 ? parts[1] : 'Morning';
  };

  const getBookingVehicle = (makeModel: string) => {
    return makeModel.split(' - Slot: ')[0];
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refreshData(),
        activeTab === 'history' && auditMatchTerms && user?.role !== 'staff' && user?.role !== 'customer'
          ? auditsPagination.refresh()
          : Promise.resolve(),
      ]);
    } catch (error) {
      console.error(error);
    } finally {
      setRefreshing(false);
    }
  };



  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Navigation Header */}
      <View style={[styles.navbar, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={[styles.navTitle, { color: theme.colors.text }]} numberOfLines={1}>
          Customer Full Profile
        </Text>
      </View>

      {/* Profile Header Block */}
      <View style={[styles.profileBlock, { backgroundColor: theme.colors.card, borderBottomColor: theme.colors.border, paddingBottom: 16 }]}>
        <View style={styles.profileMetaRow}>
          <View style={[styles.avatar, { backgroundColor: theme.colors.secondary }]}>
            <Text style={styles.avatarText}>
              {(customer.firstName?.[0] || customer.name?.[0] || 'C').toUpperCase()}
              {(customer.lastName?.[0] || '').toUpperCase()}
            </Text>
          </View>
          <View style={styles.profileMetaInfo}>
            <Text style={[styles.profileName, { color: theme.colors.text }]}>
              {customer.firstName || customer.name ? `${customer.firstName || ''} ${customer.lastName || ''}`.trim() : 'Customer'}
            </Text>
            <View style={styles.contactCol}>
              <TouchableOpacity
                onPress={() => customer.email && Linking.openURL(`mailto:${customer.email}`)}
                style={styles.contactItem}
                disabled={!customer.email}
              >
                <MaterialCommunityIcons name="email" size={13} color={theme.colors.secondary} />
                <Text style={[styles.contactText, { color: customer.email ? theme.colors.secondary : theme.colors.placeholder }]}>
                  {customer.email || 'No email provided'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => (customer.mobile || customer.phone) && Linking.openURL(`tel:${customer.mobile || customer.phone}`)}
                style={styles.contactItem}
                disabled={!customer.mobile && !customer.phone}
              >
                <MaterialCommunityIcons name="phone" size={13} color={theme.colors.secondary} />
                <Text style={[styles.contactText, { color: (customer.mobile || customer.phone) ? theme.colors.secondary : theme.colors.placeholder }]}>
                  {customer.mobile || customer.phone || 'No phone provided'}
                </Text>
              </TouchableOpacity>
              <View style={styles.contactItem}>
                <MaterialCommunityIcons name="calendar-account" size={13} color={theme.colors.placeholder} />
                <Text style={[styles.contactText, { color: theme.colors.placeholder }]}>
                  Since: {formatShortDate(customer.createdDate)}
                </Text>
              </View>
              {customer.address && (
                <View style={styles.contactItem}>
                  <MaterialCommunityIcons name="map-marker" size={13} color={theme.colors.placeholder} />
                  <Text style={[styles.contactText, { color: theme.colors.placeholder }]} numberOfLines={1}>{customer.address}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>

      {/* Tabs Row */}
      <View style={[styles.tabsRow, { backgroundColor: theme.colors.card, borderBottomColor: theme.colors.border }]}>
        {(['vehicles', 'bookings', 'history'] as const).map((tab) => {
          const isActive = activeTab === tab;
          let label = 'Vehicles';
          let icon = 'car-multiple';
          if (tab === 'bookings') {
            label = "Booked MOT's";
            icon = 'calendar-clock';
          } else if (tab === 'history') {
            label = 'History Log';
            icon = 'history';
          }

          return (
            <TouchableOpacity
              key={tab}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setActiveTab(tab);
              }}
              style={[
                styles.tabItem,
                isActive && { borderBottomColor: theme.colors.secondary, borderBottomWidth: 3 },
              ]}
            >
              <MaterialCommunityIcons
                name={icon}
                size={16}
                color={isActive ? theme.colors.secondary : theme.colors.placeholder}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color: isActive ? theme.colors.secondary : theme.colors.placeholder },
                ]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Tab Contents */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        onScroll={activeTab === 'history' ? auditsPagination.handleScrollNearEnd : undefined}
        scrollEventThrottle={300}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[theme.colors.secondary]} />
        }
      >
        {activeTab === 'vehicles' && (
          <View>
            <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Registered Vehicles ({customerVehicles.length})</Text>
            {customerVehicles.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="car-off" size={48} color={theme.colors.placeholder} />
                <Text style={[styles.emptyText, { color: theme.colors.placeholder }]}>No vehicles registered.</Text>
              </View>
            ) : (
              customerVehicles.map((v) => {
                const isActive = v.status === 'Active';
                const isPending = v.status === 'Pending';
                const isRejected = v.status === 'Rejected';

                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const vBooking = alerts.find(a => 
                  a.type === 'BOOKED' && 
                  a.registrationNumber?.toUpperCase() === v.registrationNumber?.toUpperCase() && 
                  (a.status === 'Approved' || a.status === 'Pending') &&
                  (!a.date || new Date(a.date) >= today)
                );
                const isBooked = Boolean(vBooking);

                let statusColor = theme.colors.placeholder;
                let statusBg = theme.colors.border + '30';
                if (isActive) {
                  statusColor = theme.colors.success;
                  statusBg = theme.colors.success + '15';
                } else if (isPending) {
                  statusColor = theme.colors.warning;
                  statusBg = theme.colors.warning + '15';
                } else if (isRejected) {
                  statusColor = theme.colors.error;
                  statusBg = theme.colors.error + '15';
                }

                return (
                  <View
                    key={v.id || v.registrationNumber}
                    style={[styles.card, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.plate}>
                        <Text style={styles.plateText}>{v.registrationNumber}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {isBooked && vBooking ? (
                          <View style={[styles.statusBadge, { backgroundColor: '#F59E0B18', borderColor: '#F59E0B60', borderWidth: 1, flexDirection: 'row', alignItems: 'center' }]}>
                            <MaterialCommunityIcons name="calendar-clock" size={11} color="#D97706" style={{ marginRight: 3 }} />
                            <Text style={[styles.statusText, { color: '#D97706', fontFamily: fonts.bold }]}>
                              Already Booked • {formatShortDayMonth(vBooking.date)}
                            </Text>
                          </View>
                        ) : (
                          <View style={[styles.statusBadge, { backgroundColor: '#10B98118', borderColor: '#10B98160', borderWidth: 1, flexDirection: 'row', alignItems: 'center' }]}>
                            <MaterialCommunityIcons name="check-circle-outline" size={11} color="#10B981" style={{ marginRight: 3 }} />
                            <Text style={[styles.statusText, { color: '#10B981', fontFamily: fonts.bold }]}>Active • Available</Text>
                          </View>
                        )}
                      </View>
                    </View>

                    <View style={styles.cardBody}>
                      <Text style={[styles.makeModelText, { color: theme.colors.text }]}>
                        {v.year} • {v.make} {v.model}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.colors.placeholder, marginTop: 4 }}>
                        MOT Expiry: {formatShortDate(v.motExpiryDate)}
                      </Text>
                      {v.lastServiceDate && (
                        <Text style={{ fontSize: 12, color: theme.colors.placeholder, marginTop: 2 }}>
                          Last Serviced: {formatShortDate(v.lastServiceDate)}
                        </Text>
                      )}
                      
                      {isRejected && v.rejectionReason && (
                        <View style={[styles.rejectionReasonBox, { backgroundColor: theme.colors.error + '10', borderColor: theme.colors.error }]}>
                          <Text style={{ fontSize: 11, color: theme.colors.error, fontFamily: fonts.bold }}>Rejection Reason:</Text>
                          <Text style={{ fontSize: 12, color: theme.colors.text, marginTop: 2 }}>{v.rejectionReason}</Text>
                        </View>
                      )}

                      {/* Action Button: Book Service or Manage Booking */}
                      <TouchableOpacity
                        onPress={() => {
                          if (isBooked && vBooking) {
                            Alert.alert(
                              'Vehicle Already Booked',
                              `${v.registrationNumber} already has an active booking for ${formatShortDayMonth(vBooking.date)}${vBooking.slotTime ? ` at ${vBooking.slotTime}` : ''}.\n\nWould you like to manage or reschedule this appointment?`,
                              [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Manage / Reschedule',
                                  onPress: () => {
                                    navigation.navigate('AdminBookMot', {
                                      customer,
                                      vehicle: v,
                                      allVehicles: customerVehicles,
                                      booking: vBooking,
                                    });
                                  }
                                }
                              ]
                            );
                            return;
                          }

                          navigation.navigate('AdminBookMot', {
                            customer,
                            vehicle: v,
                            allVehicles: customerVehicles,
                          });
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginTop: 12,
                          paddingVertical: 9,
                          borderRadius: 8,
                          borderWidth: 1,
                          backgroundColor: isBooked ? '#F59E0B12' : theme.colors.primary + '12',
                          borderColor: isBooked ? '#F59E0B' : theme.colors.primary,
                        }}
                      >
                        <MaterialCommunityIcons
                          name={isBooked ? "calendar-clock" : "calendar-plus"}
                          size={15}
                          color={isBooked ? "#D97706" : theme.colors.primary}
                          style={{ marginRight: 6 }}
                        />
                        <Text style={{
                          fontFamily: fonts.bold,
                          fontSize: 12,
                          color: isBooked ? "#D97706" : theme.colors.primary,
                        }}>
                          {isBooked ? 'Manage / Reschedule Booking' : 'Book Service for this Vehicle'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {activeTab === 'bookings' && (
          <View>
            <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>MOT Booking List ({customerBookings.length})</Text>
            {customerBookings.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="calendar-blank" size={48} color={theme.colors.placeholder} />
                <Text style={[styles.emptyText, { color: theme.colors.placeholder }]}>No bookings found.</Text>
              </View>
            ) : (
              customerBookings.map((b) => {
                const isPending = b.status === 'Pending';
                const isApproved = b.status === 'Approved';
                const isRejected = b.status === 'Rejected';
                const isCompleted = b.status === 'Completed';
                const isCancelled = b.status === 'Cancelled';

                let statusText = 'Acknowledged';
                let statusColor = theme.colors.placeholder;
                let statusBg = theme.colors.border + '30';

                if (isCompleted) {
                  statusText = 'Completed';
                  statusColor = '#10B981';
                  statusBg = '#10B98115';
                } else if (isPending) {
                  statusText = 'Pending';
                  statusColor = theme.colors.warning;
                  statusBg = theme.colors.warning + '15';
                } else if (isApproved) {
                  statusText = 'Confirmed';
                  statusColor = theme.colors.secondary;
                  statusBg = theme.colors.secondary + '15';
                } else if (isRejected) {
                  statusText = 'Rejected';
                  statusColor = theme.colors.error;
                  statusBg = theme.colors.error + '15';
                } else if (isCancelled) {
                  statusText = 'Cancelled';
                  statusColor = '#DC2626';
                  statusBg = '#DC262615';
                }

                return (
                  <View
                    key={b.id}
                    style={[styles.card, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.smallPlate}>
                        <Text style={styles.smallPlateText}>{b.registrationNumber}</Text>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: statusBg, borderColor: statusColor + '40' }]}>
                        <Text style={[styles.statusText, { color: statusColor }]}>{statusText}</Text>
                      </View>
                    </View>

                    <View style={styles.cardBody}>
                      <Text style={[styles.bookingVehicleTitle, { color: theme.colors.text }]}>
                        {getBookingVehicle(b.makeModel)}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                        <MaterialCommunityIcons name="calendar-clock" size={14} color={theme.colors.placeholder} style={{ marginRight: 4 }} />
                        <Text style={{ fontSize: 13, color: theme.colors.text }}>
                          {formatShortDate(b.date)} • Slot: {getBookingSlot(b.makeModel)}
                        </Text>
                      </View>

                      {isRejected && b.rejectionReason && (
                        <View style={[styles.rejectionReasonBox, { backgroundColor: theme.colors.error + '10', borderColor: theme.colors.error }]}>
                          <Text style={{ fontSize: 11, color: theme.colors.error, fontFamily: fonts.bold }}>Rejection Reason:</Text>
                          <Text style={{ fontSize: 12, color: theme.colors.text, marginTop: 2 }}>{b.rejectionReason}</Text>
                        </View>
                      )}

                      {isCancelled && (
                        <View style={[styles.rejectionReasonBox, { backgroundColor: '#DC262610', borderColor: '#DC262630' }]}>
                          <Text style={{ fontSize: 11, color: '#DC2626', fontFamily: fonts.bold }}>Cancelled by {b.cancelledBy || 'Customer'}:</Text>
                          <Text style={{ fontSize: 12, color: theme.colors.text, marginTop: 2 }}>{b.cancellationReason || 'Slot has been released.'}</Text>
                        </View>
                      )}

                      {b.rescheduled && (
                        <View style={[styles.rescheduledBadge, { backgroundColor: theme.colors.primary + '15', borderColor: theme.colors.primary + '40' }]}>
                          <MaterialCommunityIcons name="clock-alert-outline" size={12} color={theme.colors.primary} style={{ marginRight: 4 }} />
                          <Text style={{ fontSize: 10, fontFamily: fonts.bold, color: theme.colors.primary }}>Rescheduled</Text>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {activeTab === 'history' && (
          <View>
            <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
              Activity Logs ({auditsPagination.totalCount || customerAudits.length})
            </Text>
            {auditsPagination.loading && customerAudits.length === 0 ? (
              <View style={styles.emptyState}>
                <ActivityIndicator size="large" color={theme.colors.secondary} />
                <Text style={[styles.emptyText, { color: theme.colors.placeholder, marginTop: 10 }]}>Loading activity logs...</Text>
              </View>
            ) : customerAudits.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="clipboard-text-off-outline" size={48} color={theme.colors.placeholder} />
                <Text style={[styles.emptyText, { color: theme.colors.placeholder }]}>No activity logged.</Text>
              </View>
            ) : (
              <>
                {customerAudits.map((a) => (
                  <View
                    key={a.id}
                    style={[styles.auditCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
                  >
                    <View style={styles.auditHeader}>
                      <Text style={[styles.auditActivity, { color: theme.colors.text }]}>{a.activity}</Text>
                      <Text style={{ fontSize: 10, color: theme.colors.placeholder }}>
                        {formatAuditDateTime(a.date)}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12, color: theme.colors.placeholder, marginTop: 4 }}>
                      {a.details}
                    </Text>
                  </View>
                ))}
                <LoadMoreFooter
                  itemCount={customerAudits.length}
                  totalCount={auditsPagination.totalCount}
                  hasMore={auditsPagination.hasMore}
                  loadingMore={auditsPagination.loadingMore}
                  onLoadMore={auditsPagination.loadMore}
                  label="Load More Logs"
                />
              </>
            )}
          </View>
        )}
      </ScrollView>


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
    height: 56,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  backBtn: {
    padding: 4,
    marginRight: 12,
  },
  navTitle: {
    fontSize: 18,
    fontFamily: fonts.bold,
    flex: 1,
  },
  profileBlock: {
    padding: 16,
    borderBottomWidth: 1,
  },
  profileMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
    elevation: 2,
  },
  avatarText: {
    fontSize: 22,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  profileMetaInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 18,
    fontFamily: fonts.bold,
    marginBottom: 4,
  },
  contactCol: {
    gap: 3,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  contactText: {
    fontSize: 12.5,
    fontFamily: fonts.regular,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 0.5,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  tabsRow: {
    flexDirection: 'row',
    height: 44,
    borderBottomWidth: 1,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  tabLabel: {
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  scrollContent: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: fonts.bold,
    marginBottom: 12,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyText: {
    fontSize: 13.5,
    fontFamily: fonts.regular,
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  plate: {
    backgroundColor: '#FFD300',
    borderWidth: 1,
    borderColor: '#000',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  plateText: {
    color: '#000',
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.5,
  },
  smallPlate: {
    backgroundColor: '#FFD300',
    borderWidth: 0.7,
    borderColor: '#000',
    borderRadius: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  smallPlateText: {
    color: '#000',
    fontFamily: fonts.bold,
    fontSize: 9.5,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 0.5,
  },
  statusText: {
    fontSize: 9.5,
    fontFamily: fonts.bold,
  },
  cardBody: {
    gap: 2,
  },
  makeModelText: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  rejectionReasonBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: 6,
    borderWidth: 0.5,
  },
  bookingVehicleTitle: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  rescheduleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 32,
    borderWidth: 1,
    borderRadius: 6,
    marginTop: 12,
  },
  auditCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  auditHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  auditActivity: {
    fontSize: 13.5,
    fontFamily: fonts.bold,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 340,
    borderWidth: 1,
    borderRadius: 14,
    padding: 20,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
  },
  modalTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 12,
    fontFamily: fonts.regular,
    lineHeight: 16,
    marginBottom: 14,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    fontFamily: fonts.regular,
    height: 40,
    marginBottom: 14,
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  slotOptionBtn: {
    width: '47%',
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    minWidth: 80,
    alignItems: 'center',
  },
  modalCancelBtn: {
    borderWidth: 1,
  },
  modalConfirmBtn: {
    elevation: 1,
  },
  modalBtnText: {
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  rescheduledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 0.5,
    marginTop: 10,
  },
});

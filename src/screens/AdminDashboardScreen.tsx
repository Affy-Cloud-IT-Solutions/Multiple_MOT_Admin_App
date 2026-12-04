import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, Text, TouchableOpacity, Alert, Dimensions, ActivityIndicator } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppTheme } from '../context/ThemeContext';
import { useAppValues } from '../context/DataContext';
import { fonts } from '../theme/theme';
import { formatBookingDate } from '../utils/dateUtils';
import HeaderMenuButton from '../components/HeaderMenuButton';

const { width } = Dimensions.get('window');



export default function AdminDashboardScreen({ navigation }: any) {
  const { theme } = useAppTheme();
  const {
    user,
    currentGarage,
    customers,
    vehicles,
    alerts,
    audits,
    refreshData,
    isProfileMandatory: contextIsProfileMandatory,
    inventoryStats,
    inventoryItems,
    fetchInventoryStats,
  } = useAppValues();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [checklistCollapsed, setChecklistCollapsed] = useState(false);
  const [checklistHidden, setChecklistHidden] = useState(false);
  const [isProfileCompletedForever, setIsProfileCompletedForever] = useState(false);

  const [localSetup, setLocalSetup] = useState<{ location: boolean; services: boolean; docs: boolean }>({
    location: false,
    services: false,
    docs: false,
  });

  React.useEffect(() => {
    const loadSetup = async () => {
      const gid = currentGarage?.id || currentGarage?._id;
      if (!gid) return;
      try {
        const [loc, srv, doc] = await Promise.all([
          AsyncStorage.getItem(`garage_loc_${gid}`),
          AsyncStorage.getItem(`garage_srv_${gid}`),
          AsyncStorage.getItem(`garage_doc_${gid}`),
        ]);
        setLocalSetup({
          location: loc === 'true',
          services: srv === 'true',
          docs: doc === 'true',
        });
      } catch (e) {}
    };
    loadSetup();
  }, [currentGarage]);

  // Dynamic Onboarding Checklist:
  // After initial registration, ONLY "Initial registration details" is done.
  // Location, Services, and Docs are only completed once explicitly set by the garage owner.
  const hasRegistered = true;
  // Prefer the backend's completion result - it is what decides whether customers can see this garage
  const serverSteps = currentGarage?.profileCompletion?.steps;
  const hasLocation = serverSteps ? Boolean(serverSteps.location) : Boolean(currentGarage?.locationConfigured || localSetup.location);
  const hasServices = serverSteps ? Boolean(serverSteps.services) : Boolean(currentGarage?.servicesConfigured || localSetup.services);
  const uploadedDocs = (currentGarage?.verificationDocuments || []).filter((d: any) => d && (d.fileUrl || d.name));
  const hasValidDocs = uploadedDocs.length > 0 && !uploadedDocs.some((d: any) => d.status === 'Rejected');
  const hasDocs = serverSteps ? Boolean(serverSteps.documents && hasValidDocs) : hasValidDocs;
  const isHiddenFromCustomers = currentGarage?.isVisibleToCustomers === false;
  const isProfileMandatory = typeof contextIsProfileMandatory === 'boolean'
    ? contextIsProfileMandatory
    : Boolean((currentGarage as any)?.requireFullProfileForVisibility);

  const checklistTasks = [
    {
      id: 'reg',
      title: 'Initial registration details',
      icon: 'car',
      completed: hasRegistered,
      onPress: undefined
    },
    {
      id: 'location',
      title: 'Location of your garage',
      icon: 'map-marker-outline',
      completed: hasLocation,
      onPress: () => navigation.navigate('GarageSetup', { initialTab: 'location' })
    },
    {
      id: 'services',
      title: 'Your services & pricing rates',
      icon: 'tag-outline',
      completed: hasServices,
      onPress: () => navigation.navigate('GarageSetup', { initialTab: 'services' })
    },
    {
      id: 'docs',
      title: 'Upload MOT & DVLA documents',
      icon: 'shield-check-outline',
      completed: hasDocs,
      onPress: () => navigation.navigate('GarageSetup', { initialTab: 'documents' })
    },
  ];

  // Super Admin rejection feedback: either the whole application (redo every step and resubmit)
  // or individual documents (only those need a new copy)
  const isGarageUser = user?.role === 'garage_admin' || user?.role === 'staff';
  const isGarageAdmin = user?.role === 'garage_admin';
  const isStaff = user?.role === 'staff';
  const isApplicationRejected = currentGarage?.status === 'Rejected';
  const rejectedDocs = (currentGarage?.verificationDocuments || []).filter(d => d.status === 'Rejected');
  const redoSteps = currentGarage?.redoSteps || [];
  const redoTasks = [
    {
      id: 'location',
      title: 'Location of your garage',
      icon: 'map-marker-outline',
      done: hasLocation && !redoSteps.includes('location'),
      pendingLabel: 'Redo',
    },
    {
      id: 'services',
      title: 'Services & pricing rates',
      icon: 'tag-outline',
      done: hasServices && !redoSteps.includes('services'),
      pendingLabel: 'Redo',
    },
    {
      id: 'documents',
      title: 'MOT & DVLA documents',
      icon: 'shield-check-outline',
      done: hasDocs && rejectedDocs.length === 0,
      pendingLabel: rejectedDocs.length > 0 ? `${rejectedDocs.length} to re-upload` : 'Upload',
    },
  ];
  const nextRedoTask = redoTasks.find(t => !t.done);
  const openSetupTab = (tab: string) => navigation.navigate('GarageSetup', { initialTab: tab });

  const completedCount = checklistTasks.filter(t => t.completed).length;
  const computedPercent = Math.round((completedCount / checklistTasks.length) * 100);
  const progressPercent = typeof currentGarage?.profileCompletion?.percent === 'number'
    ? (completedCount === checklistTasks.length ? 100 : Math.min(currentGarage.profileCompletion.percent, 100))
    : computedPercent;
  const pendingTasks = checklistTasks.filter(t => !t.completed);
  const completedTasks = checklistTasks.filter(t => t.completed);

  // Profile is complete ONLY when progressPercent is strictly 100% and all checklist tasks are done
  // Will NEVER hide when profile is 75%, 50%, or 25% completed!
  const isProfileComplete = progressPercent >= 100 && checklistTasks.every(t => t.completed);

  React.useEffect(() => {
    const gid = currentGarage?.id || currentGarage?._id;
    if (!gid) return;
    if (isProfileComplete) {
      AsyncStorage.setItem(`garage_profile_completed_100_${gid}`, 'true').catch(() => {});
    } else {
      // If profile is not 100% complete, ensure any old cached "completed" flag is purged!
      AsyncStorage.removeItem(`garage_profile_completed_100_${gid}`).catch(() => {});
      setIsProfileCompletedForever(false);
    }
  }, [isProfileComplete, currentGarage]);

  const shouldShowProfileCompletion = !isProfileComplete;

  React.useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      refreshData();
      fetchInventoryStats?.();
    });
    return unsubscribe;
  }, [navigation, refreshData, fetchInventoryStats]);

  const activeVehicles = vehicles.filter((v) => v.status === 'Active');
  const totalCustomersCount = customers.length;
  const activeVehiclesCount = activeVehicles.length;
  const bookedMots = alerts.filter(a => a.type === 'BOOKED');
  // Only show customer-facing alerts to garage admin; ignore internal garage registration approval alerts
  const pendingAlerts = alerts.filter(a => a.status === 'Pending' && a.type !== 'GARAGE_REGISTRATION');

  const stockValueNum = React.useMemo(() => {
    if (inventoryStats && typeof inventoryStats.stockValue === 'number') {
      return inventoryStats.stockValue;
    }
    return (inventoryItems || []).reduce((sum, item) => {
      const qty = Number(item.quantity) || 0;
      const price = Number(item.sellingPrice) || 0;
      return sum + (qty * price);
    }, 0);
  }, [inventoryStats, inventoryItems]);

  const stockValueFormatted = React.useMemo(() => {
    return stockValueNum.toLocaleString('en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }, [stockValueNum]);

  // StatCard component
  const StatCard = ({ icon, value, label, color, subtitle, onPress }: any) => (
    <TouchableOpacity 
      disabled={!onPress}
      onPress={onPress}
      activeOpacity={0.7}
      style={[
        styles.statCard, 
        { 
          backgroundColor: theme.colors.card, 
          borderColor: color,
          borderWidth: 0.5,
        }
      ]}
    >
      <View style={[styles.iconWrapper, { backgroundColor: color + '12' }]}>
        <MaterialCommunityIcons name={icon} size={18} color={color} />
      </View>
      <View style={styles.statContent}>
        <Text style={[styles.statValue, { color: theme.colors.text }]}>{value}</Text>
        <Text style={[styles.statLabel, { color: theme.colors.placeholder }]}>{label}</Text>
        {subtitle && (
          <Text style={[styles.statSubtitle, { color: color }]}>{subtitle}</Text>
        )}
      </View>
      {onPress && (
        <MaterialCommunityIcons name="chevron-right" size={16} color={theme.colors.placeholder} />
      )}
    </TouchableOpacity>
  );

  return (
    <ScrollView 
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.contentContainer}
    >
      {/* Header */}
      <View style={styles.header}>
        <HeaderMenuButton style={{ marginRight: 10 }} />
        <View style={{ flex: 1, marginRight: 12 }}>
          <Text style={[styles.title, { color: theme.colors.text }]} numberOfLines={1}>
            {currentGarage?.name || 'Dashboard'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
            <MaterialCommunityIcons
              name="account-tie-outline"
              size={14}
              color={theme.colors.placeholder}
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.subtitle, { color: theme.colors.placeholder, marginTop: 0 }]} numberOfLines={1}>
              {user?.name ? (isStaff ? `Technician: ${user.name}` : `Owner: ${user.name}`) : 'Garage Overview & Operations'}
            </Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          {/* Bell Notification Icon with Pending Alerts Badge */}
          <TouchableOpacity 
            style={[styles.headerIconButton, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
            onPress={() => navigation.navigate('AdminAlerts')}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="bell-outline" size={20} color={theme.colors.text} />
            {pendingAlerts.length > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {pendingAlerts.length}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Refresh Button */}
          <TouchableOpacity 
            style={[styles.headerIconButton, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
            disabled={isRefreshing}
            onPress={async () => {
              setIsRefreshing(true);
              try {
                await refreshData();
                Alert.alert('Refreshed', 'Database reloaded successfully!');
              } catch (error) {
                console.error('Refresh error:', error);
              } finally {
                setIsRefreshing(false);
              }
            }}
          >
            {isRefreshing ? (
              <ActivityIndicator size="small" color={theme.colors.secondary} />
            ) : (
              <MaterialCommunityIcons name="refresh" size={20} color={theme.colors.secondary} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Whole application rejected: redo every setup step, then resubmit (Garage Admin only) */}
      {isGarageAdmin && isApplicationRejected && (
        <View style={[styles.rejectCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.error + '60' }]}>
          <View style={styles.rejectHeader}>
            <View style={[styles.rejectIconBox, { backgroundColor: theme.colors.error + '18' }]}>
              <MaterialCommunityIcons name="alert-octagon-outline" size={22} color={theme.colors.error} />
            </View>
            <View style={styles.rejectHeaderText}>
              <Text style={[styles.rejectTitle, { color: theme.colors.text }]}>Application Rejected</Text>
              <Text style={[styles.rejectSubtitle, { color: theme.colors.placeholder }]}>
                Your garage is not live. Go through the setup again and resubmit it for approval.
              </Text>
            </View>
            <View style={[styles.rejectPill, { backgroundColor: theme.colors.error + '18' }]}>
              <Text style={[styles.rejectPillText, { color: theme.colors.error }]}>NOT LIVE</Text>
            </View>
          </View>

          <View style={[styles.rejectReasonBox, { backgroundColor: theme.colors.error + '0D', borderLeftColor: theme.colors.error }]}>
            <Text style={[styles.rejectReasonLabel, { color: theme.colors.error }]}>Reason from the review team</Text>
            <Text style={[styles.rejectReasonText, { color: theme.colors.text }]}>
              {currentGarage?.rejectionReason || 'Your application did not meet the verification requirements.'}
            </Text>
          </View>

          <Text style={[styles.rejectSectionLabel, { color: theme.colors.placeholder }]}>WHAT TO DO NEXT</Text>
          {redoTasks.map((task, index) => (
            <TouchableOpacity
              key={task.id}
              style={[styles.rejectStepRow, { borderBottomColor: theme.colors.border + '60' }]}
              onPress={() => openSetupTab(task.id)}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.rejectStepNumber,
                  { backgroundColor: task.done ? theme.colors.success + '18' : theme.colors.background, borderColor: task.done ? theme.colors.success : theme.colors.border }
                ]}
              >
                {task.done ? (
                  <MaterialCommunityIcons name="check" size={13} color={theme.colors.success} />
                ) : (
                  <Text style={[styles.rejectStepNumberText, { color: theme.colors.placeholder }]}>{index + 1}</Text>
                )}
              </View>
              <MaterialCommunityIcons name={task.icon} size={17} color={task.done ? theme.colors.success : theme.colors.text} />
              <Text style={[styles.rejectStepTitle, { color: theme.colors.text }]}>{task.title}</Text>
              <Text style={[styles.rejectStepStatus, { color: task.done ? theme.colors.success : theme.colors.error }]}>
                {task.done ? 'Done' : task.pendingLabel}
              </Text>
              <MaterialCommunityIcons name="chevron-right" size={16} color={theme.colors.placeholder} />
            </TouchableOpacity>
          ))}
          <View style={styles.rejectStepRowLast}>
            <View style={[styles.rejectStepNumber, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
              <Text style={[styles.rejectStepNumberText, { color: theme.colors.placeholder }]}>4</Text>
            </View>
            <MaterialCommunityIcons name="send-check-outline" size={17} color={theme.colors.text} />
            <Text style={[styles.rejectStepTitle, { color: theme.colors.text }]}>Resubmit for approval</Text>
            <Text style={[styles.rejectStepStatus, { color: theme.colors.placeholder }]}>
              {nextRedoTask ? 'After steps 1-3' : 'Ready'}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.rejectButton, { backgroundColor: theme.colors.error }]}
            onPress={() => openSetupTab(nextRedoTask ? nextRedoTask.id : 'documents')}
            activeOpacity={0.85}
          >
            <MaterialCommunityIcons name={nextRedoTask ? 'restart' : 'send-check'} size={18} color="#FFFFFF" />
            <Text style={styles.rejectButtonText}>
              {nextRedoTask
                ? (redoTasks.every(t => !t.done) ? 'Start Again' : 'Continue Setup')
                : 'Resubmit for Approval'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Only some documents rejected: just those need a new copy (Garage Admin only) */}
      {isGarageAdmin && !isApplicationRejected && rejectedDocs.length > 0 && (
        <View style={[styles.rejectCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.error + '60' }]}>
          <View style={styles.rejectHeader}>
            <View style={[styles.rejectIconBox, { backgroundColor: theme.colors.error + '18' }]}>
              <MaterialCommunityIcons name="file-alert-outline" size={22} color={theme.colors.error} />
            </View>
            <View style={styles.rejectHeaderText}>
              <Text style={[styles.rejectTitle, { color: theme.colors.text }]}>
                {rejectedDocs.length === 1 ? '1 document was rejected' : `${rejectedDocs.length} documents were rejected`}
              </Text>
              <Text style={[styles.rejectSubtitle, { color: theme.colors.placeholder }]}>
                Upload a new copy of {rejectedDocs.length === 1 ? 'it' : 'these'} only. Everything else stays as it is.
              </Text>
            </View>
          </View>

          {rejectedDocs.map((doc, index) => (
            <TouchableOpacity
              key={doc._id || doc.id || index}
              style={[styles.rejectDocRow, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}
              onPress={() => openSetupTab('documents')}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="file-document-remove-outline" size={20} color={theme.colors.error} />
              <View style={styles.rejectHeaderText}>
                <Text style={[styles.rejectDocName, { color: theme.colors.text }]}>{doc.name}</Text>
                <Text style={[styles.rejectDocReason, { color: theme.colors.placeholder }]}>
                  {doc.rejectionReason || 'Please upload a clear, valid copy.'}
                </Text>
              </View>
              <View style={[styles.rejectDocAction, { backgroundColor: theme.colors.error + '18' }]}>
                <MaterialCommunityIcons name="upload" size={13} color={theme.colors.error} />
                <Text style={[styles.rejectDocActionText, { color: theme.colors.error }]}>Re-upload</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Dynamic Getting Started Onboarding Card (Compact UI - Garage Admin only) */}
      {user && isGarageAdmin && shouldShowProfileCompletion && !isApplicationRejected && (
        <View style={[styles.gettingStartedCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
          {/* Header Row: Tag + Percent Badge */}
          <View style={styles.gettingStartedHeader}>
            <View style={styles.gettingStartedTagBox}>
              <MaterialCommunityIcons 
                name={
                  isProfileMandatory 
                    ? "shield-lock-outline" 
                    : (currentGarage?.status === 'Pending' ? "clock-outline" : "rocket-launch-outline")
                } 
                size={13} 
                color={
                  isProfileMandatory 
                    ? "#EA580C" 
                    : (currentGarage?.status === 'Pending' ? "#F59E0B" : "#10B981")
                } 
              />
              <Text style={[
                styles.gettingStartedTag, 
                { color: isProfileMandatory ? "#EA580C" : (currentGarage?.status === 'Pending' ? "#F59E0B" : "#10B981") }
              ]}>
                {isProfileMandatory 
                  ? "MANDATORY PROFILE SETUP" 
                  : (currentGarage?.status === 'Pending' ? "Application under review" : "Complete your profile to get verified")}
              </Text>
            </View>
            <View style={styles.headerRightActions}>
              <View style={[styles.percentBadge, { backgroundColor: progressPercent === 100 ? '#10B98115' : '#EA580C15' }]}>
                <Text style={[styles.percentBadgeText, { color: progressPercent === 100 ? '#10B981' : '#EA580C' }]}>
                  {progressPercent}% Complete
                </Text>
              </View>
            </View>
          </View>

          {/* Subtitle / Description */}
          {isProfileMandatory ? (
            <Text style={[styles.gettingStartedSubtitle, { color: '#EA580C', fontFamily: fonts.semiBold }]}>
              {currentGarage?.status === 'Approved'
                ? 'Mandatory Setup Active: Your garage is approved, but hidden from customers until every step below is complete.'
                : 'Mandatory Setup Active: Your application is under review. Your garage is hidden from customers until approved and 100% complete.'}
            </Text>
          ) : currentGarage?.status === 'Pending' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, marginBottom: 2 }}>
              <MaterialCommunityIcons name="clock-outline" size={14} color="#F59E0B" style={{ marginRight: 4 }} />
              <Text style={[styles.gettingStartedSubtitle, { color: '#D97706', fontFamily: fonts.semiBold, marginTop: 0 }]}>
                Under review by Super Admin. Once approved, your garage goes live immediately to customers!
              </Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, marginBottom: 2 }}>
              <MaterialCommunityIcons name="check-circle-outline" size={14} color="#10B981" style={{ marginRight: 4 }} />
              <Text style={[styles.gettingStartedSubtitle, { color: '#10B981', fontFamily: fonts.semiBold, marginTop: 0 }]}>
                Your garage is live to customers! Complete all steps below to earn the Verified badge.
              </Text>
            </View>
          )}

          {/* Progress Bar */}
          <View style={[styles.progressBarTrack, { backgroundColor: theme.colors.border + '50' }]}>
            <View
              style={[
                styles.progressBarFill,
                {
                  width: `${progressPercent}%`,
                  backgroundColor: progressPercent === 100 ? '#10B981' : '#EA580C',
                }
              ]}
            />
          </View>

          {/* Checklist content (collapsible) */}
          {!checklistCollapsed && (
            <View style={styles.checklistContent}>
              {/* Uncompleted Items */}
              {pendingTasks.map((task) => (
                <TouchableOpacity
                  key={task.id}
                  style={[styles.taskRow, { borderBottomColor: theme.colors.border + '40' }]}
                  onPress={task.onPress}
                  activeOpacity={0.7}
                  disabled={!task.onPress}
                >
                  <View style={styles.taskLeft}>
                    <MaterialCommunityIcons name={task.icon as any} size={17} color={theme.colors.secondary} />
                    <Text style={[styles.taskTitle, { color: theme.colors.text }]}>{task.title}</Text>
                  </View>
                  <View style={[styles.emptyCheckbox, { borderColor: theme.colors.border }]} />
                </TouchableOpacity>
              ))}

              {/* Completed Items Section */}
              {completedTasks.length > 0 && (
                <View style={styles.completedSection}>
                  <Text style={[styles.completedHeader, { color: theme.colors.placeholder }]}>COMPLETED ({completedTasks.length})</Text>
                  {completedTasks.map((task) => (
                    <View key={task.id} style={[styles.taskRow, { borderBottomColor: theme.colors.border + '30' }]}>
                      <View style={styles.taskLeft}>
                        <MaterialCommunityIcons name={task.icon as any} size={17} color="#9CA3AF" />
                        <Text style={styles.completedTaskTitle}>{task.title}</Text>
                      </View>
                      <View style={styles.checkedBox}>
                        <MaterialCommunityIcons name="check" size={12} color="#FFFFFF" />
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* Collapse / Expand Toggle */}
          <TouchableOpacity
            style={styles.collapseToggle}
            onPress={() => setChecklistCollapsed(!checklistCollapsed)}
            activeOpacity={0.7}
          >
            <Text style={[styles.collapseToggleText, { color: theme.colors.secondary }]}>
              {checklistCollapsed ? `Expand checklist (${pendingTasks.length} remaining)` : 'Collapse checklist'}
            </Text>
            <MaterialCommunityIcons
              name={checklistCollapsed ? 'chevron-down' : 'chevron-up'}
              size={16}
              color={theme.colors.secondary}
            />
          </TouchableOpacity>
        </View>
      )}

      {/* Stats Grid */}
      <View style={styles.statsGrid}>
        <View style={styles.statsRow}>
          <StatCard 
            icon="account-group-outline" 
            value={totalCustomersCount} 
            label="Total Customers" 
            color="#6366F1"
            onPress={() => navigation.navigate('Customers')}
          />
          <StatCard 
            icon="car-multiple" 
            value={activeVehiclesCount} 
            label="Active Vehicles" 
            color="#8B5CF6"
            onPress={() => navigation.navigate('Customers')}
          />
        </View>

        <View style={styles.statsRow}>
          <StatCard 
            icon="calendar-check-outline" 
            value={bookedMots.length} 
            label="Bookings" 
            color="#3B82F6"
            subtitle={bookedMots.length > 0 ? "View Schedule" : "No Bookings"}
            onPress={() => navigation.navigate('BookedMots')}
          />
          <StatCard 
            icon="package-variant-closed" 
            value={`£${stockValueFormatted}`} 
            label="Stock Value" 
            color="#10B981"
            subtitle="View Inventory"
            onPress={() => navigation.navigate('Inventory')}
          />
        </View>
      </View>

      {/* Quick Actions Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Quick Management</Text>
        
        <View style={styles.quickActionsGrid}>
          <TouchableOpacity
            style={[styles.quickActionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
            onPress={() => navigation.navigate('BookedMots')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#3B82F615' }]}>
              <MaterialCommunityIcons name="calendar-month-outline" size={22} color="#3B82F6" />
            </View>
            <Text style={[styles.quickActionTitle, { color: theme.colors.text }]}>Bookings</Text>
            <Text style={[styles.quickActionSubtitle, { color: theme.colors.placeholder }]}>Manage appointments</Text>
          </TouchableOpacity>

          {isGarageAdmin ? (
            <TouchableOpacity
              style={[styles.quickActionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
              onPress={() => navigation.navigate('AdminServices')}
              activeOpacity={0.7}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: '#8B5CF615' }]}>
                <MaterialCommunityIcons name="tag-multiple-outline" size={22} color="#8B5CF6" />
              </View>
              <Text style={[styles.quickActionTitle, { color: theme.colors.text }]}>Services & Pricing</Text>
              <Text
                style={[
                  styles.quickActionSubtitle,
                  { color: !hasServices ? '#D97706' : theme.colors.placeholder },
                ]}
              >
                {!hasServices ? 'Not added yet • Add & save rates' : 'Configure garage rates'}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.quickActionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
              onPress={() => navigation.navigate('AdminBookMot')}
              activeOpacity={0.7}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: '#8B5CF615' }]}>
                <MaterialCommunityIcons name="clipboard-plus-outline" size={22} color="#8B5CF6" />
              </View>
              <Text style={[styles.quickActionTitle, { color: theme.colors.text }]}>Walk-in Booking</Text>
              <Text style={[styles.quickActionSubtitle, { color: theme.colors.placeholder }]}>Book customer on spot</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.quickActionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
            onPress={() => navigation.navigate('AdminAlerts')}
            activeOpacity={0.7}
          >
            <View style={styles.quickActionHeaderRow}>
              <View style={[styles.quickActionIcon, { backgroundColor: '#F59E0B15' }]}>
                <MaterialCommunityIcons name="bell-outline" size={22} color="#F59E0B" />
                {pendingAlerts.length > 0 && (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>
                      {pendingAlerts.length}
                    </Text>
                  </View>
                )}
              </View>
              {pendingAlerts.length > 0 && (
                <View style={[styles.reminderPillBadge, { backgroundColor: '#EF444415' }]}>
                  <Text style={[styles.reminderPillText, { color: '#EF4444' }]}>
                    {pendingAlerts.length} new
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.quickActionTitle, { color: theme.colors.text }]}>Reminder</Text>
            <Text style={[styles.quickActionSubtitle, { color: theme.colors.placeholder }]}>
              {pendingAlerts.length > 0
                ? `${pendingAlerts.length} pending alert${pendingAlerts.length > 1 ? 's' : ''}`
                : 'Action alerts & requests'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickActionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
            onPress={() => navigation.navigate('Customers')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#10B98115' }]}>
              <MaterialCommunityIcons name="account-group" size={22} color="#10B981" />
            </View>
            <Text style={[styles.quickActionTitle, { color: theme.colors.text }]}>Customers Directory</Text>
            <Text style={[styles.quickActionSubtitle, { color: theme.colors.placeholder }]}>View client records</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Recent Bookings Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Recent Bookings</Text>
          {bookedMots.length > 0 && (
            <TouchableOpacity onPress={() => navigation.navigate('BookedMots')}>
              <Text style={[styles.viewAllText, { color: theme.colors.secondary }]}>View All ({bookedMots.length})</Text>
            </TouchableOpacity>
          )}
        </View>

        {bookedMots.length === 0 ? (
          <View style={[styles.emptyState, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <MaterialCommunityIcons name="calendar-blank-outline" size={36} color={theme.colors.placeholder} />
            <Text style={[styles.emptyText, { color: theme.colors.placeholder }]}>No Recent Bookings</Text>
            <Text style={[styles.emptySubtext, { color: theme.colors.placeholder }]}>
              When customers book appointments, they will appear here.
            </Text>
          </View>
        ) : (
          bookedMots.slice(0, 5).map((booking) => {
            const rawMakeClean = (booking.makeModel || '')
              .replace(/\[.*?\]/g, '')
              .split(' | Mobility:')[0]
              .split(' (Slot:')[0]
              .split(' at ')[0]
              .split(' - Slot:')[0]
              .split(' - MOT Slot:')[0]
              .split(' - Workshop Drop-off')[0]
              .trim();
            const cleanMake = rawMakeClean || booking.serviceName || 'Customer Vehicle';
            const vrnDisplay = (booking.registrationNumber || (booking as any).vrn || '').trim().toUpperCase();

            const isMot = booking.hasMot !== false && (
              booking.hasMot === true ||
              (booking.serviceName || '').toUpperCase().includes('MOT') ||
              (booking.slotTime && booking.slotTime !== 'Full Day Drop-off') ||
              /Slot:\s*\d{1,2}:\d{2}/i.test(booking.makeModel || '')
            );

            let slotInfo = booking.slotTime || (booking.makeModel?.match(/(?:MOT\s+)?Slot:\s*([^\n\r&]+)/i)?.[1]) || '';
            if (slotInfo && slotInfo.includes(' & Service:')) {
              slotInfo = slotInfo.split(' & Service:')[0].trim();
            }
            if (isMot && slotInfo && slotInfo !== 'Full Day Drop-off' && !slotInfo.toLowerCase().startsWith('slot') && !slotInfo.toLowerCase().startsWith('mot slot')) {
              slotInfo = `MOT Slot: ${slotInfo}`;
            } else if (!isMot && (!slotInfo || slotInfo === 'Full Day Drop-off')) {
              slotInfo = 'Workshop Drop-off';
            }

            const rawStatus = (booking.status || 'Booked').toLowerCase();
            const formattedDate = booking.date ? formatBookingDate(booking.date) : '';

            // Correct status colors: Completed (Green), Approved (Sky Blue / Teal), Cancelled/Rejected (Red), Pending (Amber)
            let statusColor = '#3B82F6';
            let statusBg = '#3B82F618';
            if (rawStatus === 'completed') {
              statusColor = '#10B981'; // Green
              statusBg = '#10B98118';
            } else if (rawStatus === 'in progress' || rawStatus === 'inprogress') {
              statusColor = '#8B5CF6'; // Purple
              statusBg = '#8B5CF618';
            } else if (rawStatus === 'approved') {
              statusColor = '#0284C7'; // Blue/Cyan
              statusBg = '#0284C718';
            } else if (rawStatus === 'cancelled' || rawStatus === 'canceled') {
              statusColor = '#EF4444'; // Red
              statusBg = '#EF444418';
            } else if (rawStatus === 'rejected') {
              statusColor = '#DC2626'; // Dark Red
              statusBg = '#DC262618';
            } else if (rawStatus === 'pending') {
              statusColor = '#F59E0B'; // Amber
              statusBg = '#F59E0B18';
            }

            return (
              <TouchableOpacity
                key={booking.id}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('BookedMots')}
                style={[
                  styles.bookingCard,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <View style={styles.bookingCardHeader}>
                  <View style={styles.vehicleInfo}>
                    {vrnDisplay ? (
                      <View style={styles.plate}>
                        <Text style={styles.plateText}>{vrnDisplay}</Text>
                      </View>
                    ) : (
                      <View style={[styles.plate, { backgroundColor: theme.colors.border, borderColor: theme.colors.placeholder }]}>
                        <Text style={[styles.plateText, { color: theme.colors.placeholder }]}>NO VRN</Text>
                      </View>
                    )}
                    <Text style={[styles.vehicleName, { color: theme.colors.text }]} numberOfLines={1}>
                      {cleanMake}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
                    <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                      {booking.status || 'Booked'}
                    </Text>
                  </View>
                </View>

                <View style={styles.bookingDetails}>
                  <View style={styles.detailItem}>
                    <MaterialCommunityIcons name="account-outline" size={14} color={theme.colors.placeholder} />
                    <Text style={[styles.detailText, { color: theme.colors.placeholder }]} numberOfLines={1}>
                      {booking.customerName}
                    </Text>
                  </View>
                  {booking.serviceName && (
                    <View style={styles.detailItem}>
                      <MaterialCommunityIcons name="wrench-outline" size={14} color={theme.colors.placeholder} />
                      <Text style={[styles.detailText, { color: theme.colors.placeholder }]} numberOfLines={1}>
                        {booking.serviceName} {booking.price ? `(£${booking.price})` : ''}
                      </Text>
                    </View>
                  )}
                  {(slotInfo || formattedDate) && (
                    <View style={styles.detailItem}>
                      <MaterialCommunityIcons name="calendar-clock" size={14} color={theme.colors.placeholder} />
                      <Text style={[styles.detailText, { color: theme.colors.placeholder }]} numberOfLines={1}>
                        {formattedDate}{slotInfo ? `${formattedDate ? ' • ' : ''}${slotInfo}` : ''}
                      </Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 24,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    marginTop: 2,
    letterSpacing: -0.2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconButton: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#EF4444',
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  bellBadgeText: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    fontSize: 9.5,
  },
  statsGrid: {
    paddingHorizontal: 16,
    gap: 10,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 0,
  },
  statCard: {
    flex: 1,
    borderRadius: 10,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    gap: 8,
  },
  iconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statContent: {
    flex: 1,
  },
  statValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    letterSpacing: -0.3,
    marginBottom: 1,
  },
  statLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 9.5,
    letterSpacing: 0.1,
    textTransform: 'uppercase',
  },
  statSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 8,
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    marginTop: 1,
  },
  section: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    letterSpacing: -0.2,
    marginBottom: 12,
  },
  viewAllText: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickActionCard: {
    width: (width - 42) / 2,
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    alignItems: 'flex-start',
  },
  quickActionIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    position: 'relative',
  },
  quickActionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  reminderPillBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    marginBottom: 8,
  },
  reminderPillText: {
    fontFamily: fonts.bold,
    fontSize: 10,
  },
  quickActionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    marginBottom: 2,
  },
  quickActionSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
  },
  emptyState: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 6,
  },
  emptyText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  emptySubtext: {
    fontFamily: fonts.regular,
    fontSize: 12,
    textAlign: 'center',
  },
  bookingCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  bookingCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  vehicleInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginRight: 8,
  },
  plate: {
    backgroundColor: '#FFD300',
    borderWidth: 1,
    borderColor: '#000',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  plateText: {
    fontFamily: fonts.bold,
    color: '#000',
    fontSize: 11,
    letterSpacing: 0.5,
  },
  vehicleName: {
    fontFamily: fonts.semiBold,
    flex: 1,
    fontSize: 13,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
  },
  bookingDetails: {
    gap: 4,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  detailText: {
    fontFamily: fonts.regular,
    flex: 1,
    fontSize: 12,
  },
  rejectCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginHorizontal: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  rejectHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  rejectIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectHeaderText: {
    flex: 1,
  },
  rejectTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
  },
  rejectSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  rejectPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  rejectPillText: {
    fontFamily: fonts.extraBold,
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  rejectReasonBox: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  rejectReasonLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    marginBottom: 3,
  },
  rejectReasonText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  rejectSectionLabel: {
    fontFamily: fonts.extraBold,
    fontSize: 10.5,
    letterSpacing: 0.8,
    marginTop: 14,
    marginBottom: 2,
  },
  rejectStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 0.5,
  },
  rejectStepRowLast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  rejectStepNumber: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectStepNumberText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  rejectStepTitle: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 13,
  },
  rejectStepStatus: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
  },
  rejectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    paddingVertical: 12,
    marginTop: 12,
  },
  rejectButtonText: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  rejectDocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  rejectDocName: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  rejectDocReason: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  rejectDocAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  rejectDocActionText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
  },
  gettingStartedCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginHorizontal: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 2,
  },
  gettingStartedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  gettingStartedTagBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  gettingStartedTag: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    letterSpacing: 0.6,
    color: '#EA580C',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  percentBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  percentBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
  },
  hideIconBtn: {
    padding: 2,
  },
  gettingStartedSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    marginBottom: 8,
    lineHeight: 15,
  },
  progressBarTrack: {
    height: 5,
    borderRadius: 3,
    width: '100%',
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  checklistContent: {
    paddingTop: 2,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 0.5,
  },
  taskLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 8,
  },
  taskTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
  },
  emptyCheckbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  completedSection: {
    marginTop: 6,
  },
  completedHeader: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  completedTaskTitle: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: '#9CA3AF',
    textDecorationLine: 'line-through',
  },
  checkedBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapseToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    gap: 4,
  },
  collapseToggleText: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
  },
  unhidePill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 2,
  },
  unhideIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unhideTextBox: {
    flex: 1,
  },
  unhideTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  unhideTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  unhidePercentBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  unhidePercentText: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
  },
  unhideMiniProgressTrack: {
    height: 4,
    borderRadius: 2,
    width: '100%',
    overflow: 'hidden',
  },
  unhideMiniProgressFill: {
    height: '100%',
    borderRadius: 2,
  },
  unhideArrowBtn: {
    paddingLeft: 2,
  },
});
import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  Alert,
  TouchableOpacity,
  Text,
  Switch,
  ActivityIndicator,
  TextInput,
  ScrollView,
  Dimensions,
  Image,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../context/ThemeContext';
import { useAppValues, isPlatformAdminRole } from '../context/DataContext';
import { fonts } from '../theme/theme';
import HeaderMenuButton from '../components/HeaderMenuButton';
import { resolveImageUrl } from '../utils/imageUtils';
import {
  validateFirstName,
  validateLastName,
  validateEmail,
  validatePassword,
} from '../utils/validationUtils';

const { width } = Dimensions.get('window');

export default function ProfileScreen({ navigation }: any) {
  const { isDarkMode, theme, toggleTheme } = useAppTheme();
  const {
    user,
    currentGarage,
    createStaffAccount,
    setToken,
    setUser,
    logout,
    isLoggingOut,
    customers = [],
    vehicles = [],
    alerts = [],
    getPlatformSettings,
    updatePlatformSettings,
    isConciergeMode,
    bookingMode,
    conciergePhoneNumber,
  } = useAppValues();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  // Super Admin Platform Settings
  const [requireFullProfile, setRequireFullProfile] = useState(false);
  const [loadingPlatformSettings, setLoadingPlatformSettings] = useState(false);
  const [savingPlatformSetting, setSavingPlatformSetting] = useState(false);

  React.useEffect(() => {
    if (isPlatformAdminRole(user?.role) && typeof getPlatformSettings === 'function') {
      let isMounted = true;
      setLoadingPlatformSettings(true);
      getPlatformSettings()
        .then((res) => {
          if (isMounted && res) {
            setRequireFullProfile(Boolean(res.requireFullProfileForVisibility));
          }
        })
        .catch((err) => {
          console.error('[ProfileScreen] Failed to load platform settings:', err);
        })
        .finally(() => {
          if (isMounted) setLoadingPlatformSettings(false);
        });
      return () => { isMounted = false; };
    }
  }, [user?.role, getPlatformSettings]);

  const handleToggleRequireProfile = async (newValue: boolean) => {
    if (!updatePlatformSettings) return;
    setSavingPlatformSetting(true);
    try {
      await updatePlatformSettings(newValue);
      setRequireFullProfile(newValue);
      Alert.alert(
        'Platform Setting Updated',
        newValue
          ? 'Setup Profile is now Mandatory: Garages must have 100% completed profile & documents before they appear to customers.'
          : 'Setup Profile is now Optional: Approved garages are visible to customers immediately with a 7-day grace period to submit documents.'
      );
    } catch (err: any) {
      Alert.alert('Update Failed', err.message || 'Could not update platform setting.');
    } finally {
      setSavingPlatformSetting(false);
    }
  };

  const handleToggleConciergeMode = async (newValue: boolean) => {
    if (!updatePlatformSettings) return;
    setSavingPlatformSetting(true);
    try {
      await updatePlatformSettings({
        isConciergeMode: newValue,
        bookingMode: newValue ? 'CONCIERGE_CALL' : 'DIRECT_ONLINE',
        hideDirectGaragePhone: newValue,
      });
      Alert.alert(
        'Platform Mode Updated',
        newValue
          ? `Call to Book Mode is now ON:\n\n• Bulk upload & call leads board are now active in the Garages tab.\n• All customer apps will show "Call to Book" (${conciergePhoneNumber || '9999999999'}) instead of slots.`
          : 'Call to Book Mode is now OFF:\n\n• Normal full booking process restored.\n• Live slot calendar, date/time picker, and instant online booking are active for all garages.'
      );
    } catch (err: any) {
      Alert.alert('Update Failed', err.message || 'Could not update concierge mode.');
    } finally {
      setSavingPlatformSetting(false);
    }
  };

  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);

  const getInitials = (name: string) => {
    if (!name) return 'GU';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handleLogout = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            setLoggingOut(true);
            try {
              // Revokes the refresh token on the server, clears the stored session and returns to Login
              await logout();
            } finally {
              setLoggingOut(false);
            }
          },
        },
      ]
    );
  };

  const handleCreateStaff = async () => {
    const nameParts = staffName.trim().split(/\s+/);
    const firstName = nameParts[0] || '';
    const lastName = nameParts.slice(1).join(' ') || '';

    const firstVal = validateFirstName(firstName);
    if (firstVal.error) {
      Alert.alert('Validation Error', `First Name: ${firstVal.error}`);
      return;
    }

    if (!lastName) {
      Alert.alert(
        'Validation Error',
        'Last name is required. Please enter a full name.'
      );
      return;
    }
    const lastVal = validateLastName(lastName);
    if (lastVal.error) {
      Alert.alert('Validation Error', `Last Name: ${lastVal.error}`);
      return;
    }

    const emailVal = validateEmail(staffEmail);
    if (emailVal.error) {
      Alert.alert('Validation Error', emailVal.error);
      return;
    }

    const passwordVal = validatePassword(staffPassword);
    if (passwordVal.error) {
      Alert.alert('Validation Error', passwordVal.error);
      return;
    }

    setCreatingStaff(true);
    try {
      await createStaffAccount(
        staffName.trim(),
        staffEmail.trim().toLowerCase(),
        staffPassword.trim()
      );
      Alert.alert(
        'Success',
        `Staff account for ${staffName} has been created successfully.`
      );
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to create staff account');
    } finally {
      setCreatingStaff(false);
    }
  };

  const customerId = user?.customerId;
  const customer = customers.find(
    (c) =>
      String(c.id).toLowerCase() === String(customerId || '').toLowerCase() ||
      String(c._id).toLowerCase() === String(customerId || '').toLowerCase()
  );

  const customerVehicles = vehicles.filter(
    (v) =>
      v.customerId &&
      (String(v.customerId).toLowerCase() ===
        String(customerId || '').toLowerCase() ||
        String(v.customerId).toLowerCase() ===
          String(customer?.id || '').toLowerCase() ||
        String(v.customerId).toLowerCase() ===
          String(customer?._id || '').toLowerCase()) &&
      v.status !== 'Sold' &&
      v.status !== 'Scrapped'
  );

  const totalVehicles = customerVehicles.length;
  const pendingVehicles = customerVehicles.filter(
    (v) => v.status === 'Pending'
  ).length;

  // Get role color
  const getRoleColor = (role: string) => {
    if (isPlatformAdminRole(role)) return '#7C3AED';
    switch (role) {
      case 'garage_admin':
        return '#D97706';
      case 'staff':
        return '#059669';
      default:
        return '#3B82F6';
    }
  };

  const getRoleIcon = (role: string) => {
    if (isPlatformAdminRole(role)) return 'shield-account';
    switch (role) {
      case 'garage_admin':
        return 'garage';
      case 'staff':
        return 'account-tie';
      default:
        return 'account';
    }
  };

  const isGarageStaffOrAdmin = user?.role === 'garage_admin' || user?.role === 'staff';
  const garageDocs = (currentGarage as any)?.verificationDocuments || [];
  const verifiedCount = garageDocs.filter((d: any) => d && d.status === 'Verified').length;
  const isFullyVerified = (currentGarage as any)?.verificationStatus === 'Verified' || (garageDocs.length >= 3 && verifiedCount === garageDocs.length);
  const hasUploadedDocs = garageDocs.length > 0;

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Header bar with drawer menu for garage admin and staff */}
      {!isPlatformAdminRole(user?.role) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 6 }}>
          <HeaderMenuButton style={{ marginRight: 10 }} />
          <Text style={{ fontSize: 20, fontFamily: fonts.bold, color: theme.colors.text }}>Settings & Profile</Text>
        </View>
      )}

      {/* Profile Header */}
      <View
        style={[
          styles.headerCard,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.avatarCircle,
            {
              backgroundColor: isDarkMode
                ? theme.colors.secondary + '30'
                : theme.colors.secondary + '15',
              overflow: 'hidden',
            },
          ]}
        >
          {((user?.role === 'garage_admin' || user?.role === 'staff') && currentGarage?.logoUrl) ? (
            <Image
              source={{ uri: resolveImageUrl(currentGarage.logoUrl) }}
              style={styles.avatarImg}
              resizeMode="cover"
            />
          ) : (
            <Text
              style={[styles.avatarText, { color: theme.colors.secondary }]}
            >
              {getInitials(user?.name || '')}
            </Text>
          )}
        </View>
        <View style={styles.headerMeta}>
          <Text style={[styles.userName, { color: theme.colors.text }]} numberOfLines={1}>
            {isGarageStaffOrAdmin ? (currentGarage?.name || user?.name || 'Garage Portal') : (user?.name || 'Guest User')}
          </Text>
          {isGarageStaffOrAdmin && currentGarage?.name && user?.name ? (
            <View style={styles.ownerRow}>
              <MaterialCommunityIcons
                name="account-tie-outline"
                size={14}
                color={theme.colors.placeholder}
                style={{ marginRight: 4 }}
              />
              <Text
                style={[styles.ownerNameText, { color: theme.colors.placeholder }]}
                numberOfLines={1}
              >
                Owner: {user.name}
              </Text>
            </View>
          ) : null}
          <View style={styles.userEmailRow}>
            <MaterialCommunityIcons
              name="email-outline"
              size={14}
              color={theme.colors.placeholder}
            />
            <Text
              style={[styles.userEmail, { color: theme.colors.placeholder }]}
            >
              {user?.email || 'guest@example.com'}
            </Text>
          </View>
          {user?.role && (
            <View
              style={[
                styles.roleBadge,
                {
                  backgroundColor:
                    getRoleColor(user.role) + '15',
                },
              ]}
            >
              <MaterialCommunityIcons
                name={getRoleIcon(user.role)}
                size={12}
                color={getRoleColor(user.role)}
              />
              <Text
                style={[
                  styles.roleBadgeText,
                  { color: getRoleColor(user.role) },
                ]}
              >
                {isPlatformAdminRole(user.role)
                  ? 'Super Admin'
                  : user.role === 'garage_admin'
                  ? 'Garage Admin'
                  : user.role === 'staff'
                  ? 'Staff'
                  : 'Customer'}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Stats Grid */}
      {user && (
        <View style={styles.statsGrid}>
          {user.role === 'customer' ? (
            <>
              <StatCard
                icon="car"
                value={totalVehicles}
                label="Vehicles"
                color={theme.colors.secondary}
                theme={theme}
              />
              <StatCard
                icon="clock-outline"
                value={pendingVehicles}
                label="Pending"
                color={theme.colors.warning}
                theme={theme}
              />
              <StatCard
                icon="message-text-outline"
                value={customer?.preferredContact || 'SMS'}
                label="Alert Channel"
                color={theme.colors.success}
                theme={theme}
                isText
              />
            </>
          ) : (
            <>
              <StatCard
                icon="account-group"
                value={customers.length}
                label="Customers"
                color={theme.colors.secondary}
                theme={theme}
              />
              <StatCard
                icon="car-multiple"
                value={vehicles.filter((v) => v.status === 'Active').length}
                label="Active Cars"
                color={theme.colors.warning}
                theme={theme}
              />
              <StatCard
                icon="bell-alert"
                value={alerts.filter((a) => a.status === 'Pending').length}
                label="Open Alerts"
                color={theme.colors.success}
                theme={theme}
              />
            </>
          )}
        </View>
      )}

      {/* Customer Info */}
      {user?.role === 'customer' && customer && (
        <Section title="Personal Details" theme={theme}>
          <InfoRow
            icon="phone"
            label="Mobile Number"
            value={customer.mobile || 'Not provided'}
            iconColor={theme.colors.secondary}
            theme={theme}
          />
          <InfoRow
            icon="message-alert"
            label="Preferred Contact"
            value={customer.preferredContact || 'SMS'}
            iconColor={theme.colors.success}
            theme={theme}
          />
          {customer.address && (
            <InfoRow
              icon="map-marker"
              label="Address"
              value={customer.address}
              iconColor={theme.colors.warning}
              theme={theme}
            />
          )}
        </Section>
      )}

      {/* Garage Legal Verification Card (Garage Admin only - hidden for Staff) */}
      {user?.role === 'garage_admin' && currentGarage && (
        <View
          style={[
            styles.verificationCard,
            {
              backgroundColor: theme.colors.card,
              borderColor: isFullyVerified ? '#10B98140' : '#0284C740',
            },
          ]}
        >
          <View style={styles.verificationCardHeader}>
            <View
              style={[
                styles.verificationCardIconWrap,
                { backgroundColor: isFullyVerified ? '#10B98115' : '#0284C715' },
              ]}
            >
              <MaterialCommunityIcons
                name={isFullyVerified ? 'shield-check' : 'shield-alert-outline'}
                size={22}
                color={isFullyVerified ? '#10B981' : '#0284C7'}
              />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[styles.verificationCardTitle, { color: theme.colors.text }]}>
                  MOT & Legal Verification
                </Text>
                <View
                  style={[
                    styles.verificationStatusPill,
                    {
                      backgroundColor: isFullyVerified
                        ? '#10B98120'
                        : hasUploadedDocs
                        ? '#F59E0B20'
                        : '#0284C720',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.verificationStatusText,
                      {
                        color: isFullyVerified
                          ? '#10B981'
                          : hasUploadedDocs
                          ? '#F59E0B'
                          : '#0284C7',
                      },
                    ]}
                  >
                    {isFullyVerified
                      ? 'Verified ✓'
                      : hasUploadedDocs
                      ? 'In Review'
                      : '7-Day Grace'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.verificationCardDesc, { color: theme.colors.placeholder }]}>
                {isFullyVerified
                  ? 'Your DVLA VTS certification and insurance are approved and verified.'
                  : hasUploadedDocs
                  ? `${verifiedCount} document(s) verified. Review in progress with Super Admin.`
                  : 'Document upload is optional for go-live. You have 7 days to upload your DVLA VTS certificate & insurance.'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.verificationActionBtn,
              { backgroundColor: theme.colors.primary },
            ]}
            onPress={() => navigation.navigate('GarageSetup', { initialTab: 'documents' })}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name={hasUploadedDocs ? 'file-eye-outline' : 'file-upload-outline'}
              size={16}
              color="#FFFFFF"
              style={{ marginRight: 6 }}
            />
            <Text style={styles.verificationActionBtnText}>
              {isFullyVerified
                ? 'View Verified Documents'
                : hasUploadedDocs
                ? 'Manage Documents'
                : 'Upload Documents to Get Verified ➔'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Garage Operations & Tools Hub (For Garage Admin only; staff cannot alter documents, pricing, audits or staff) */}
      {user && user.role === 'garage_admin' && (
        <Section title="Garage Operations & Tools" theme={theme}>
          <MenuRow
            icon="file-certificate-outline"
            iconColor="#10B981"
            title="Verification Documents"
            subtitle={
              isFullyVerified
                ? 'MOT certificates & liability insurance verified'
                : hasUploadedDocs
                ? 'Manage uploaded legal certificates & review status'
                : 'Upload DVLA VTS certificate & insurance (7-day grace)'
            }
            onPress={() => navigation.navigate('GarageSetup', { initialTab: 'documents' })}
            theme={theme}
          />
          <MenuRow
            icon="car-wrench"
            iconColor="#0284C7"
            title="Services & Pricing"
            subtitle="Manage MOT, Servicing, Brakes, Tyres & custom rates"
            onPress={() => navigation.navigate('AdminServices')}
            theme={theme}
          />
          <MenuRow
            icon="clipboard-text-clock"
            iconColor="#7C3AED"
            title="System Audit Logs"
            subtitle="Review platform activity, logs & security events"
            onPress={() => navigation.navigate('SuperAdminAudits')}
            theme={theme}
          />
          <MenuRow
            icon="account-group"
            iconColor="#059669"
            title="Staff Directory"
            subtitle="View all authorized garage technicians"
            onPress={() => navigation.navigate('StaffList')}
            theme={theme}
            isLast
          />
        </Section>
      )}

      {/* Staff Technician Operations Hub (Daily workshop execution only) */}
      {user?.role === 'staff' && (
        <Section title="Technician Workspace" theme={theme}>
          <MenuRow
            icon="calendar-clock"
            iconColor="#0284C7"
            title="Daily MOT & Service Schedule"
            subtitle="View booked calendar, drop-offs & update job status"
            onPress={() => navigation.navigate('BookedMots')}
            theme={theme}
          />
          <MenuRow
            icon="account-group-outline"
            iconColor="#8B5CF6"
            title="Customers & Vehicles Directory"
            subtitle="Look up customer vehicle details for current jobs"
            onPress={() => navigation.navigate('Customers')}
            theme={theme}
            isLast
          />
        </Section>
      )}

      {/* Super Admin Platform Governance & Visibility */}
      {isPlatformAdminRole(user?.role) && (
        <Section title="Platform Governance & Visibility" theme={theme}>
          <SettingRow
            icon="shield-account"
            title="Setup Profile Mandatory"
            subtitle={
              requireFullProfile
                ? 'Mandatory: Approved garages must have 100% completed profile & documents to be visible to customers.'
                : 'Optional: Approved garages are visible to customers immediately (7-day grace period for documents).'
            }
            control={
              loadingPlatformSettings || savingPlatformSetting ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <Switch
                  value={requireFullProfile}
                  onValueChange={handleToggleRequireProfile}
                  trackColor={{ false: '#E0E0E0', true: theme.colors.primary }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor="#E0E0E0"
                />
              )
            }
            theme={theme}
          />
          <SettingRow
            icon="phone-in-talk"
            title="Call to Book Mode"
            subtitle={
              isConciergeMode
                ? `Helpline Active: Garages show 'Call to Book' (${conciergePhoneNumber || '9999999999'}). Bulk upload & call leads active.`
                : 'Direct Online Booking Active: Normal whole booking process (slots, dates, times) enabled for all garages.'
            }
            control={
              savingPlatformSetting ? (
                <ActivityIndicator size="small" color="#10B981" />
              ) : (
                <Switch
                  value={isConciergeMode}
                  onValueChange={handleToggleConciergeMode}
                  trackColor={{ false: '#E0E0E0', true: '#10B981' }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor="#E0E0E0"
                />
              )
            }
            theme={theme}
            isLast={!isConciergeMode}
          />
          {isConciergeMode && (
            <MenuRow
              icon="file-excel-outline"
              iconColor="#0284C7"
              title="Bulk Upload Garages & Leads Board"
              subtitle={`Helpline: ${conciergePhoneNumber || '9999999999'} • Tap to manage in Garages`}
              onPress={() => navigation.navigate('Garages')}
              theme={theme}
              isLast
            />
          )}
        </Section>
      )}

      {/* App Settings */}
      <Section title="App Settings" theme={theme}>
        <SettingRow
          icon="theme-light-dark"
          title="Dark Mode"
          subtitle="Toggle light/dark appearance"
          control={
            <Switch
              value={isDarkMode}
              onValueChange={toggleTheme}
              trackColor={{ false: '#E0E0E0', true: theme.colors.secondary }}
              thumbColor="#FFFFFF"
              ios_backgroundColor="#E0E0E0"
            />
          }
          theme={theme}
        />
        <SettingRow
          icon="bell-ring-outline"
          title="MOT Expiry Alerts"
          subtitle="Receive automatic push notifications"
          control={
            <Switch
              value={notificationsEnabled}
              onValueChange={() => setNotificationsEnabled(!notificationsEnabled)}
              trackColor={{ false: '#E0E0E0', true: theme.colors.secondary }}
              thumbColor="#FFFFFF"
              ios_backgroundColor="#E0E0E0"
            />
          }
          theme={theme}
          isLast
        />
      </Section>

      {/* Garage Admin Section (Staff Creation is strictly for Garage Admin) */}
      {user?.role === 'garage_admin' && (
        <Section title="Staff Management" theme={theme}>
          <View style={styles.adminHeader}>
            <MaterialCommunityIcons
              name="account-plus"
              size={20}
              color={theme.colors.primary}
            />
            <Text style={[styles.adminTitle, { color: theme.colors.text }]}>
              Add New Staff
            </Text>
          </View>
          <Text
            style={[styles.adminSubtitle, { color: theme.colors.placeholder }]}
          >
            Create accounts for staff to manage vehicles and bookings
          </Text>

          <InputField
            icon="account"
            placeholder="Full Name"
            value={staffName}
            onChangeText={setStaffName}
            theme={theme}
          />
          <InputField
            icon="email"
            placeholder="Email Address"
            value={staffEmail}
            onChangeText={setStaffEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            theme={theme}
          />
          <InputField
            icon="lock"
            placeholder="Password"
            value={staffPassword}
            onChangeText={setStaffPassword}
            secureTextEntry
            autoCapitalize="none"
            theme={theme}
          />

          <TouchableOpacity
            onPress={handleCreateStaff}
            disabled={creatingStaff}
            style={[
              styles.createStaffButton,
              {
                backgroundColor: theme.colors.primary,
                opacity: creatingStaff ? 0.7 : 1,
              },
            ]}
          >
            {creatingStaff ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <MaterialCommunityIcons
                  name="account-plus"
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.createStaffText}>Create Account</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate('StaffList')}
            style={[
              styles.viewStaffButton,
              { borderColor: theme.colors.primary },
            ]}
          >
            <MaterialCommunityIcons
              name="account-multiple"
              size={18}
              color={theme.colors.primary}
            />
            <Text
              style={[styles.viewStaffText, { color: theme.colors.primary }]}
            >
              View Staff List
            </Text>
          </TouchableOpacity>
        </Section>
      )}

      {/* Logout Button */}
      <TouchableOpacity
        onPress={user ? handleLogout : () => navigation.navigate('Login')}
        disabled={loggingOut || isLoggingOut}
        style={[
          styles.actionButtonContainer,
          {
            borderColor: user ? theme.colors.error : theme.colors.primary,
            backgroundColor: user
              ? theme.colors.error + '0A'
              : theme.colors.primary + '0A',
            opacity: (loggingOut || isLoggingOut) ? 0.7 : 1,
          },
        ]}
      >
        {(loggingOut || isLoggingOut) ? (
          <ActivityIndicator
            color={user ? theme.colors.error : theme.colors.primary}
            size="small"
          />
        ) : (
          <>
            <MaterialCommunityIcons
              name={user ? 'logout' : 'login'}
              size={20}
              color={user ? theme.colors.error : theme.colors.primary}
            />
            <Text
              style={[
                styles.actionButtonText,
                { color: user ? theme.colors.error : theme.colors.primary },
              ]}
            >
              {user ? 'Sign Out' : 'Sign In / Register'}
            </Text>
          </>
        )}
      </TouchableOpacity>

      <Text style={[styles.versionText, { color: theme.colors.placeholder }]}>
        MOT Reminder System • Version 1.0.0
      </Text>
    </ScrollView>
  );
}

// ===== Helper Components =====

interface StatCardProps {
  icon: string;
  value: string | number;
  label: string;
  color: string;
  theme: any;
  isText?: boolean;
}

const StatCard = ({ icon, value, label, color, theme, isText }: StatCardProps) => (
  <View
    style={[
      styles.statCard,
      {
        backgroundColor: theme.colors.card,
        borderColor: theme.colors.border,
      },
    ]}
  >
    <View
      style={[
        styles.statIconWrapper,
        { backgroundColor: color + '15' },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={20} color={color} />
    </View>
    <Text
      style={[
        isText ? styles.statNumberText : styles.statNumber,
        { color: theme.colors.text },
      ]}
      numberOfLines={1}
    >
      {value}
    </Text>
    <Text style={[styles.statLabel, { color: theme.colors.placeholder }]}>
      {label}
    </Text>
  </View>
);

interface SectionProps {
  title: string;
  theme: any;
  children: React.ReactNode;
}

const Section = ({ title, theme, children }: SectionProps) => (
  <View style={styles.sectionWrapper}>
    <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
      {title}
    </Text>
    <View
      style={[
        styles.sectionCard,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
        },
      ]}
    >
      {children}
    </View>
  </View>
);

interface InfoRowProps {
  icon: string;
  label: string;
  value: string;
  iconColor: string;
  theme: any;
}

const InfoRow = ({ icon, label, value, iconColor, theme }: InfoRowProps) => (
  <View style={styles.infoRow}>
    <View
      style={[
        styles.infoIconWrapper,
        { backgroundColor: iconColor + '15' },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={18} color={iconColor} />
    </View>
    <View style={styles.infoTextWrapper}>
      <Text style={[styles.infoLabel, { color: theme.colors.placeholder }]}>
        {label}
      </Text>
      <Text style={[styles.infoValue, { color: theme.colors.text }]}>
        {value}
      </Text>
    </View>
  </View>
);

interface MenuRowProps {
  icon: string;
  iconColor: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  theme: any;
  isLast?: boolean;
}

const MenuRow = ({
  icon,
  iconColor,
  title,
  subtitle,
  onPress,
  theme,
  isLast,
}: MenuRowProps) => (
  <>
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={styles.settingRow}
    >
      <View style={styles.settingLeft}>
        <View
          style={[
            styles.settingIconWrapper,
            { backgroundColor: iconColor + '18' },
          ]}
        >
          <MaterialCommunityIcons
            name={icon}
            size={20}
            color={iconColor}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.settingTitle, { color: theme.colors.text }]}>
            {title}
          </Text>
          <Text
            style={[styles.settingSubtitle, { color: theme.colors.placeholder }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        </View>
      </View>
      <MaterialCommunityIcons
        name="chevron-right"
        size={20}
        color={theme.colors.placeholder}
      />
    </TouchableOpacity>
    {!isLast && (
      <View
        style={[styles.settingDivider, { backgroundColor: theme.colors.border }]}
      />
    )}
  </>
);

interface SettingRowProps {
  icon: string;
  title: string;
  subtitle: string;
  control: React.ReactNode;
  theme: any;
  isLast?: boolean;
}

const SettingRow = ({
  icon,
  title,
  subtitle,
  control,
  theme,
  isLast,
}: SettingRowProps) => (
  <>
    <View style={styles.settingRow}>
      <View style={styles.settingLeft}>
        <View
          style={[
            styles.settingIconWrapper,
            { backgroundColor: theme.colors.secondary + '15' },
          ]}
        >
          <MaterialCommunityIcons
            name={icon}
            size={18}
            color={theme.colors.secondary}
          />
        </View>
        <View>
          <Text style={[styles.settingTitle, { color: theme.colors.text }]}>
            {title}
          </Text>
          <Text
            style={[styles.settingSubtitle, { color: theme.colors.placeholder }]}
          >
            {subtitle}
          </Text>
        </View>
      </View>
      {control}
    </View>
    {!isLast && (
      <View
        style={[styles.settingDivider, { backgroundColor: theme.colors.border }]}
      />
    )}
  </>
);

interface InputFieldProps {
  icon: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  theme: any;
  secureTextEntry?: boolean;
  keyboardType?: string;
  autoCapitalize?: string;
}

const InputField = ({
  icon,
  placeholder,
  value,
  onChangeText,
  theme,
  secureTextEntry,
  keyboardType,
  autoCapitalize,
}: InputFieldProps) => (
  <View
    style={[
      styles.inputContainer,
      {
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.background,
      },
    ]}
  >
    <MaterialCommunityIcons
      name={icon}
      size={18}
      color={theme.colors.placeholder}
      style={styles.inputIcon}
    />
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={theme.colors.placeholder}
      style={[styles.adminInput, { color: theme.colors.text }]}
      secureTextEntry={secureTextEntry}
      keyboardType={keyboardType as any}
      autoCapitalize={autoCapitalize as any}
    />
  </View>
);

// ===== Styles =====

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingTop: 12,
    flexGrow: 1,
  },
  headerCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  avatarCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 22,
    fontFamily: fonts.bold,
  },
  headerMeta: {
    flex: 1,
    marginLeft: 16,
  },
  userName: {
    fontSize: 18,
    fontFamily: fonts.bold,
    marginBottom: 2,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  ownerNameText: {
    fontSize: 13,
    fontFamily: fonts.medium,
  },
  userEmailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  userEmail: {
    fontSize: 12,
    fontFamily: fonts.regular,
    marginLeft: 6,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
    alignSelf: 'flex-start',
  },
  roleBadgeText: {
    fontSize: 10,
    fontFamily: fonts.semiBold,
  },
  statsGrid: {
    flexDirection: 'row',
    marginBottom: 20,
    marginHorizontal: -4,
  },
  statCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  statIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  statNumber: {
    fontSize: 18,
    fontFamily: fonts.bold,
    marginBottom: 2,
  },
  statNumberText: {
    fontSize: 13,
    fontFamily: fonts.semiBold,
    marginBottom: 2,
    textAlign: 'center',
  },
  statLabel: {
    fontSize: 9,
    fontFamily: fonts.semiBold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionWrapper: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
    marginBottom: 12,
    letterSpacing: 0.3,
  },
  sectionCard: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 4,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  infoIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  infoTextWrapper: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 10,
    fontFamily: fonts.semiBold,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 1,
  },
  infoValue: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  settingTitle: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
  },
  settingSubtitle: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginTop: 1,
  },
  settingDivider: {
    height: 1,
    marginHorizontal: 14,
  },
  adminHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingTop: 4,
    gap: 8,
  },
  adminTitle: {
    fontSize: 15,
    fontFamily: fonts.semiBold,
  },
  adminSubtitle: {
    fontSize: 12,
    fontFamily: fonts.regular,
    marginBottom: 14,
    paddingHorizontal: 14,
    lineHeight: 16,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 10,
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 12,
    height: 46,
  },
  inputIcon: {
    marginRight: 10,
  },
  adminInput: {
    flex: 1,
    height: '100%',
    fontSize: 14,
    fontFamily: fonts.regular,
    paddingVertical: 0,
  },
  createStaffButton: {
    flexDirection: 'row',
    height: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
    marginHorizontal: 14,
    gap: 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  createStaffText: {
    color: '#FFFFFF',
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  viewStaffButton: {
    flexDirection: 'row',
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    marginHorizontal: 14,
    marginBottom: 4,
    gap: 8,
  },
  viewStaffText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  actionButtonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    marginTop: 8,
    marginBottom: 16,
    gap: 8,
  },
  actionButtonText: {
    fontSize: 15,
    fontFamily: fonts.semiBold,
  },
  versionText: {
    textAlign: 'center',
    fontSize: 11,
    fontFamily: fonts.regular,
    marginBottom: 20,
    letterSpacing: 0.3,
  },
  verificationCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  verificationCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  verificationCardIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  verificationCardTitle: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  verificationStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  verificationStatusText: {
    fontSize: 10.5,
    fontFamily: fonts.bold,
  },
  verificationCardDesc: {
    fontSize: 12,
    fontFamily: fonts.regular,
    marginTop: 4,
    lineHeight: 16,
  },
  verificationActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    borderRadius: 8,
    marginTop: 12,
  },
  verificationActionBtnText: {
    fontSize: 12.5,
    fontFamily: fonts.semiBold,
    color: '#FFFFFF',
  },
});
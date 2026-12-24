import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme/theme';
import { installNetworkMonitor } from '../utils/networkStatus';

interface OfflineBannerProps {
  healthCheckUrl: string;
}

/**
 * Global floating Offline Tag & "Turn your net on" popup shown across every screen
 * whenever network / mobile data / Wi-Fi is unavailable.
 */
export default function OfflineBanner({ healthCheckUrl }: OfflineBannerProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [isOffline, setIsOffline] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [showBackOnline, setShowBackOnline] = useState(false);

  const monitorRef = useRef<{ triggerCheck: () => Promise<boolean>; cleanup: () => void } | null>(null);
  const wasOfflineRef = useRef(false);
  const backOnlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const translateY = useRef(new Animated.Value(-140)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const monitor = installNetworkMonitor({
      healthCheckUrl,
      onStatusChange: (offline) => {
        if (backOnlineTimerRef.current) {
          clearTimeout(backOnlineTimerRef.current);
          backOnlineTimerRef.current = null;
        }

        if (offline) {
          wasOfflineRef.current = true;
          setShowBackOnline(false);
          setIsMinimized(false);
          setIsOffline(true);
        } else {
          setIsOffline(false);
          if (wasOfflineRef.current) {
            wasOfflineRef.current = false;
            setShowBackOnline(true);
            backOnlineTimerRef.current = setTimeout(() => {
              setShowBackOnline(false);
            }, 2400);
          }
        }
      },
    });

    monitorRef.current = monitor;
    return () => {
      if (backOnlineTimerRef.current) {
        clearTimeout(backOnlineTimerRef.current);
      }
      monitor.cleanup();
      monitorRef.current = null;
    };
  }, [healthCheckUrl]);

  const isVisible = isOffline || showBackOnline;

  useEffect(() => {
    if (isVisible) {
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 55,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      translateY.setValue(-140);
      opacity.setValue(0);
    }
  }, [isVisible, opacity, translateY]);

  if (!isVisible) return null;

  const topOffset = Math.max(insets.top, 8) + 6;

  const handleOpenNetworkSettings = async () => {
    if (Platform.OS === 'android' && typeof (Linking as any).sendIntent === 'function') {
      try {
        await (Linking as any).sendIntent('android.settings.WIRELESS_SETTINGS');
        return;
      } catch {
        try {
          await (Linking as any).sendIntent('android.settings.WIFI_SETTINGS');
          return;
        } catch {}
      }
    }
    Linking.openSettings().catch(() => {});
  };

  const handleRetry = async () => {
    if (!monitorRef.current || isRetrying) return;
    setIsRetrying(true);
    try {
      await monitorRef.current.triggerCheck();
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlayWrapper, { top: topOffset }]}
    >
      <Animated.View
        pointerEvents="box-none"
        style={{ transform: [{ translateY }], opacity, alignItems: 'center', width: '100%' }}
      >
        {showBackOnline && !isOffline ? (
          <View style={[styles.onlinePill, { backgroundColor: '#10B981' }]}>
            <MaterialCommunityIcons name="wifi-check" size={16} color="#FFFFFF" />
            <Text style={styles.onlinePillText}>Back Online</Text>
          </View>
        ) : isMinimized ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setIsMinimized(false)}
            style={styles.minimizedTag}
          >
            <View style={styles.minimizedDot} />
            <MaterialCommunityIcons name="wifi-off" size={14} color="#FFFFFF" />
            <Text style={styles.minimizedTagText}>OFFLINE • Turn your net on</Text>
            <MaterialCommunityIcons name="chevron-down" size={15} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <View
            style={[
              styles.popupCard,
              {
                backgroundColor: theme.dark ? '#1E293B' : '#FFFFFF',
                borderColor: '#EF4444',
              },
            ]}
          >
            <View style={styles.headerRow}>
              <View style={styles.tagPill}>
                <MaterialCommunityIcons name="wifi-off" size={13} color="#FFFFFF" />
                <Text style={styles.tagPillText}>OFFLINE</Text>
              </View>

              <Text style={[styles.titleText, { color: theme.colors.text }]} numberOfLines={1}>
                Turn Your Net On
              </Text>

              <TouchableOpacity
                onPress={() => setIsMinimized(true)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={[styles.collapseBtn, { backgroundColor: theme.dark ? '#334155' : '#F1F5F9' }]}
              >
                <MaterialCommunityIcons name="chevron-up" size={16} color={theme.colors.placeholder} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.subtitleText, { color: theme.colors.placeholder }]}>
              Network is unavailable or mobile data is off. Connect to Wi-Fi or data to load live updates.
            </Text>

            <View style={styles.actionsRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleOpenNetworkSettings}
                style={styles.settingsBtn}
              >
                <MaterialCommunityIcons name="wifi-cog" size={15} color="#FFFFFF" />
                <Text style={styles.settingsBtnText}>Turn Net On</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleRetry}
                disabled={isRetrying}
                style={[
                  styles.retryBtn,
                  {
                    backgroundColor: theme.dark ? '#334155' : '#F8FAFC',
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                {isRetrying ? (
                  <ActivityIndicator size="small" color={theme.colors.secondary} />
                ) : (
                  <MaterialCommunityIcons name="refresh" size={15} color={theme.colors.text} />
                )}
                <Text style={[styles.retryBtnText, { color: theme.colors.text }]}>
                  {isRetrying ? 'Checking...' : 'Retry'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayWrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9999,
    elevation: 24,
    alignItems: 'center',
  },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 8,
  },
  onlinePillText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  minimizedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 10,
  },
  minimizedDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FEE2E2',
  },
  minimizedTagText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  popupCard: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tagPillText: {
    fontFamily: fonts.extraBold,
    fontSize: 10.5,
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  titleText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 14.5,
  },
  collapseBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitleText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  settingsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EF4444',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 9,
  },
  settingsBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9,
  },
  retryBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
  },
});

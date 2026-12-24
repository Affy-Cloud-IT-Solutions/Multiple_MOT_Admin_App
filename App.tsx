import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { ThemeProvider, useAppTheme } from './src/context/ThemeContext';
import { DataProvider, BASE_URL } from './src/context/DataContext';
import { DrawerProvider } from './src/context/DrawerContext';
import RootNavigator from './src/navigation/RootNavigator';
import './src/utils/AlertManager'; // Register global Alert override
import CustomAlertModal from './src/components/CustomAlertModal';
import GarageSidebarDrawer from './src/components/GarageSidebarDrawer';
import SignOutLoadingModal from './src/components/SignOutLoadingModal';
import OfflineBanner from './src/components/OfflineBanner';
import Toast from 'react-native-toast-message';
import { navigationRef } from './src/navigation/NavigationService';

function AppContent() {
  const { theme, isDarkMode } = useAppTheme();

  return (
    <NavigationContainer ref={navigationRef} theme={theme as any}>
      <StatusBar
        barStyle={isDarkMode ? 'light-content' : 'dark-content'}
        backgroundColor={theme.colors.card}
      />
      <DrawerProvider>
        <RootNavigator />
        <GarageSidebarDrawer />
      </DrawerProvider>
      <OfflineBanner healthCheckUrl={`${BASE_URL}/health`} />
      <CustomAlertModal />
      <SignOutLoadingModal />
      <Toast />
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <DataProvider>
        <ThemeProvider>
          <AppContent />
        </ThemeProvider>
      </DataProvider>
    </SafeAreaProvider>
  );
}

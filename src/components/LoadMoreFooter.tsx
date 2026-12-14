import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme/theme';

interface LoadMoreFooterProps {
  itemCount: number;
  totalCount: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  label?: string;
}

export default function LoadMoreFooter({
  itemCount,
  totalCount,
  hasMore,
  loadingMore,
  onLoadMore,
  label = 'Load More',
}: LoadMoreFooterProps) {
  const { theme } = useAppTheme();

  if (itemCount === 0 && !hasMore) return null;

  return (
    <View style={styles.container}>
      {totalCount > 0 && (
        <Text style={[styles.countText, { color: theme.colors.placeholder }]}>
          Showing {itemCount} of {totalCount}
        </Text>
      )}
      {hasMore && (
        <TouchableOpacity
          onPress={onLoadMore}
          disabled={loadingMore}
          activeOpacity={0.8}
          style={[
            styles.button,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          {loadingMore ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <>
              <MaterialCommunityIcons name="chevron-down-circle-outline" size={18} color={theme.colors.primary} />
              <Text style={[styles.buttonText, { color: theme.colors.primary }]}>{label}</Text>
            </>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  countText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    minWidth: 150,
  },
  buttonText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
});

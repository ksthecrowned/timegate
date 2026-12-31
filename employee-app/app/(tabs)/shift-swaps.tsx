import { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Text } from '@/components/ui/Text';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'react-native';
import { Brand, Colors, MinTouchTarget, Spacing } from '@/constants/theme';
import { STRINGS } from '@/constants/strings';
import { ScreenLayout } from '@/components/ScreenLayout';
import { FilterChips } from '@/components/ui/FilterChips';
import { StatusBadge, statusToneFromLeave } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { employeeApi } from '@/lib/api';
import { getMeCached } from '@/lib/meCache';
import type { ShiftSwapRequest, ShiftSwapStatus } from '@/lib/types';

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

const filters: StatusFilter[] = ['all', 'pending', 'approved', 'rejected'];

const filterLabel = (f: StatusFilter) => {
  switch (f) {
    case 'all':
      return STRINGS.swaps.all;
    case 'pending':
      return STRINGS.swaps.pending;
    case 'approved':
      return STRINGS.swaps.approved;
    case 'rejected':
      return STRINGS.swaps.rejected;
  }
};

const statusLabel = (s: ShiftSwapStatus) => {
  switch (s) {
    case 'APPROVED':
      return STRINGS.swaps.approved;
    case 'REJECTED':
      return STRINGS.swaps.rejected;
    case 'CANCELLED':
      return STRINGS.swaps.cancelled;
    default:
      return STRINGS.swaps.pending;
  }
};

export default function ShiftSwapsScreen() {
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme === 'dark' ? 'dark' : 'light'];

  const [swaps, setSwaps] = useState<ShiftSwapRequest[]>([]);
  const [myId, setMyId] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState<number>(1);
  const [limit] = useState<number>(10);
  const [total, setTotal] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSwaps = async (newPage: number, isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else if (newPage === 1) setLoading(true);
      else setLoadingMore(true);

      const query: Record<string, any> = { page: newPage, limit };
      if (filter !== 'all') query.status = filter.toUpperCase();

      const [res, me] = await Promise.all([employeeApi.getShiftSwaps(query), getMeCached()]);
      setMyId(me.id);
      const newData = res.data || [];
      setSwaps((prev) => (newPage === 1 ? newData : [...prev, ...newData]));
      setTotal(res.meta?.total || 0);
      setHasMore(newData.length === limit);
      setPage(newPage);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  };

  const onRefresh = useCallback(() => {
    loadSwaps(1, true);
  }, [filter]);

  const action = (label: string, primary: boolean, send: () => Promise<unknown>) => (
    <Pressable
      disabled={busy}
      accessibilityRole="button"
      onPress={async () => {
        setBusy(true);
        try {
          await send();
        } catch (err: any) {
          Alert.alert(STRINGS.swaps.title, err?.message ?? STRINGS.errors.networkError);
        } finally {
          setBusy(false);
          loadSwaps(1);
        }
      }}
      style={{
        minHeight: MinTouchTarget,
        paddingHorizontal: Spacing[4],
        borderRadius: 10,
        borderWidth: 1,
        borderColor: primary ? Brand.primary : colors.border,
        backgroundColor: primary ? Brand.primary : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Text style={{ fontWeight: '600', color: primary ? '#ffffff' : colors.text }}>{label}</Text>
    </Pressable>
  );

  const loadMore = () => {
    if (!loadingMore && hasMore && !loading) {
      loadSwaps(page + 1);
    }
  };

  const changeFilter = (newFilter: StatusFilter) => {
    setFilter(newFilter);
    setPage(1);
    setSwaps([]);
  };

  useEffect(() => {
    loadSwaps(1);
  }, [filter]);

  const isScrollCloseToEnd = ({ layoutMeasurement, contentOffset, contentSize }: any) => {
    return layoutMeasurement.height + contentOffset.y >= contentSize.height - 100;
  };

  return (
    <ScreenLayout
      title={STRINGS.swaps.title}
      showScroll={false}
      refreshing={refreshing}
      onRefresh={onRefresh}
      rightAction={
        <Pressable
          onPress={() => router.push('/shift-swap-request')}
          accessibilityRole="button"
          accessibilityLabel={STRINGS.swaps.newRequest}
          hitSlop={8}
          style={{
            minWidth: MinTouchTarget,
            minHeight: MinTouchTarget,
            borderRadius: MinTouchTarget / 2,
            backgroundColor: Brand.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="add" size={22} color="#ffffff" />
        </Pressable>
      }
    >
      <FilterChips
        options={filters.map((f) => ({ value: f, label: filterLabel(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <ScrollView
        onScroll={({ nativeEvent }) => {
          if (isScrollCloseToEnd(nativeEvent)) loadMore();
        }}
        scrollEventThrottle={400}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Spacing[4] }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            accessibilityLabel="Actualiser"
          />
        }
      >
        {loading && swaps.length === 0 ? (
          <View style={{ padding: Spacing[8], alignItems: 'center' }}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadSwaps(1)} />
        ) : swaps.length === 0 ? (
          <EmptyState
            icon="swap-horizontal-outline"
            title={STRINGS.swaps.noRequests}
            hint={
              filter !== 'all'
                ? STRINGS.swaps.differentFilter
                : STRINGS.swaps.noRequestsHint
            }
            actionLabel={STRINGS.swaps.newRequest}
            onAction={() => router.push('/shift-swap-request')}
          />
        ) : (
          <View style={{ padding: Spacing[4] }}>
            {total > 0 && (
              <Text
                style={{
                  fontSize: 12,
                  color: colors.textSecondary,
                  marginBottom: 8,
                  fontWeight: '500',
                }}
              >
                {swaps.length} sur {total} demandes
              </Text>
            )}
            {swaps.map((swap) => {
              const mine = swap.requester?.id === myId;
              const other = mine ? swap.target : swap.requester;
              const otherName = other ? `${other.firstName} ${other.lastName}`.trim() : STRINGS.swaps.colleague;
              const pending = swap.status === 'PENDING';
              const toAnswer = pending && !mine && !swap.targetAcceptedAt;
              const label = !pending
                ? statusLabel(swap.status)
                : swap.targetAcceptedAt
                  ? STRINGS.swaps.waitingManager
                  : mine
                    ? STRINGS.swaps.waitingColleague
                    : STRINGS.swaps.waitingYou;
              const date = new Date(`${swap.swapDate}T00:00:00`).toLocaleDateString('fr-FR', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              });
              const sentence = mine
                ? `${STRINGS.swaps.askedByYou} ${otherName}`
                : `${otherName} ${STRINGS.swaps.askedByOther}`;
              return (
                <View
                  key={swap.id}
                  style={{
                    padding: Spacing[4],
                    backgroundColor: colors.surfaceCard,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: colors.border,
                    marginBottom: Spacing[3],
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: colors.text }}>{date}</Text>
                    <StatusBadge label={label} tone={statusToneFromLeave(swap.status.toLowerCase())} />
                  </View>
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>{sentence}</Text>
                  {swap.reason ? (
                    <Text style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 18 }} numberOfLines={3}>
                      {swap.reason}
                    </Text>
                  ) : null}
                  {swap.reviewNote ? (
                    <Text style={{ fontSize: 13, color: colors.textSecondary }}>{swap.reviewNote}</Text>
                  ) : null}
                  {toAnswer ? (
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {action(STRINGS.swaps.accept, true, () => employeeApi.respondToShiftSwap(swap.id, true))}
                      {action(STRINGS.swaps.decline, false, () => employeeApi.respondToShiftSwap(swap.id, false))}
                    </View>
                  ) : pending && mine ? (
                    action(STRINGS.swaps.cancel, false, () => employeeApi.cancelShiftSwap(swap.id))
                  ) : null}
                </View>
              );
            })}
            {loadingMore && (
              <View style={{ padding: Spacing[4], alignItems: 'center' }}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            )}
            {!hasMore && swaps.length > 0 && (
              <Text
                style={{
                  fontSize: 12,
                  color: colors.textMuted,
                  textAlign: 'center',
                  paddingVertical: Spacing[4],
                }}
              >
                {STRINGS.app.endOfList}
              </Text>
            )}
          </View>
        )}
      </ScrollView>
    </ScreenLayout>
  );
}
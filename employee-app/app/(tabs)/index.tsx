import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
  View,
  StyleSheet,
  Alert,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';

import { Brand, Spacing, Radius, MinTouchTarget } from '@/constants/theme';
import { STRINGS } from '@/constants/strings';
import { ScreenLayout } from '@/components/ScreenLayout';
import { TrustedDeviceBanner } from '@/components/TrustedDeviceBanner';
import { useDeviceTrustPending } from '@/components/PendingDeviceBlock';
import { PrimaryCtaButton } from '@/components/ui/PrimaryCtaButton';
import { useTheme } from '@/hooks/use-theme';
import { employeeApi } from '@/lib/api';
import { deriveDayStatus, heroSummary, scheduleSummary } from '@/lib/home-summary';
import { getDeviceTrust } from '@/lib/deviceInstallId';
import { getMeCached } from '@/lib/meCache';
import { isModuleEnabled } from '@/lib/modules';
import {
  getQrOfflineQueueCount,
  syncQrOfflineQueue,
} from '@/lib/qr-offline-queue';
import { formatMoney } from '@/lib/money';
import type { AttendanceEventRow, HomeInsights, Profile } from '@/lib/types';

type TodaySchedule = Awaited<ReturnType<typeof employeeApi.getTodaySchedule>>;

function isoDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h <= 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m.toString().padStart(2, '0')}`;
}

function formatDays(days: number): string {
  return `${days.toLocaleString('fr-FR')} ${days < 2 ? 'jour' : 'jours'}`;
}

export default function HomeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const devicePending = useDeviceTrustPending();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [pendingLeaves, setPendingLeaves] = useState(0);
  const [insights, setInsights] = useState<HomeInsights | null>(null);
  const [todaySchedule, setTodaySchedule] = useState<TodaySchedule | null>(
    null,
  );
  const [dayEvents, setDayEvents] = useState<AttendanceEventRow[]>([]);
  const [breakEligible, setBreakEligible] = useState(false);
  const [offlinePending, setOfflinePending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      const today = isoDay();
      // Téléphone en attente d'accord : on relit la réponse au lieu du profil gardé en mémoire.
      const refreshMe = isRefresh || (await getDeviceTrust()) === 'PENDING';
      const [me, leaves, schedule, events, breakStatus, offlineCount, home, notifications] =
        await Promise.all([
          getMeCached({ force: refreshMe }).catch(() => null),
          employeeApi
            .getLeaves({ status: 'pending', limit: 100 })
            .catch(() => null),
          employeeApi.getTodaySchedule().catch(() => null),
          employeeApi
            .getAttendanceEvents({
              page: 1,
              limit: 50,
              from: `${today}T00:00:00.000Z`,
              to: `${today}T23:59:59.999Z`,
            })
            .catch(() => null),
          employeeApi.getBreakResumeStatus().catch(() => null),
          getQrOfflineQueueCount().catch(() => 0),
          employeeApi.getHomeInsights().catch(() => null),
          employeeApi.getUnreadNotificationCount().catch(() => null),
        ]);

      // Sans réseau, on garde ce qui est affiché : « pas encore pointé » serait faux.
      if (me) setProfile(me);
      if (leaves) setPendingLeaves(leaves.meta?.total ?? leaves.data?.length ?? 0);
      if (schedule) setTodaySchedule(schedule);
      if (events) setDayEvents(events.data ?? []);
      if (breakStatus) setBreakEligible(Boolean(breakStatus.eligible));
      setOfflinePending(offlineCount);
      if (home) setInsights(home);
      if (notifications) setUnread(notifications.count);
    } catch {
      // Soft-fail home metrics
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // À chaque retour sur l'accueil : le pointage qu'on vient de faire doit s'y voir.
  useFocusEffect(
    useCallback(() => {
      void loadData();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void loadData();
      });
      return () => sub.remove();
    }, [loadData]),
  );

  const dayStatus = useMemo(
    () => (breakEligible ? 'on_break' : deriveDayStatus(dayEvents, todaySchedule)),
    [breakEligible, dayEvents, todaySchedule],
  );
  const hero = useMemo(
    () => heroSummary(dayStatus, dayEvents, todaySchedule),
    [dayStatus, dayEvents, todaySchedule],
  );
  const canPunch = dayStatus !== 'off' && dayStatus !== 'leave' && dayStatus !== 'holiday';

  const handleNavigate = (href: string, sensitive?: boolean) => {
    if (devicePending && sensitive) {
      Alert.alert(
        STRINGS.auth.devicePendingTitle,
        STRINGS.auth.devicePendingBody,
      );
      return;
    }
    router.push(href as never);
  };

  const handleSyncOffline = async () => {
    if (devicePending) {
      Alert.alert(
        STRINGS.auth.devicePendingTitle,
        STRINGS.auth.devicePendingBody,
      );
      return;
    }
    setSyncing(true);
    try {
      const summary = await syncQrOfflineQueue();
      setOfflinePending(summary.pending);
      if (summary.synced > 0) {
        Alert.alert(
          STRINGS.app.name,
          STRINGS.qrPunch.syncSuccess(summary.synced),
        );
        void loadData(true);
      } else if (summary.failed > 0) {
        Alert.alert(
          STRINGS.app.name,
          summary.lastMessage ?? STRINGS.qrPunch.syncFailed,
        );
      }
    } finally {
      setSyncing(false);
    }
  };

  const greeting =
    new Date().getHours() < 18 ? STRINGS.home.greetingMorning : STRINGS.home.greetingEvening;
  const title = profile?.firstName ? `${greeting} ${profile.firstName}` : greeting;
  const heroValue = loading ? '…' : hero.value;

  const tomorrow = scheduleSummary(insights?.tomorrow);
  const rows = insights
    ? [
        {
          label: STRINGS.home.rowWeek,
          value: formatHours(insights.week.workedMinutes),
          href: '/timesheets',
          alert: insights.week.reviewCount > 0 ? STRINGS.home.reviewAlert : null,
        },
        insights.leaveRemaining != null && {
          label: STRINGS.home.rowLeave,
          value: formatDays(insights.leaveRemaining),
          href: '/leave-balances',
        },
        tomorrow && { label: STRINGS.home.rowTomorrow, value: tomorrow, href: '/planning' },
        isModuleEnabled('payroll') && {
          label: STRINGS.home.actionPayroll,
          value: insights.latestPayroll
            ? formatMoney(
                insights.latestPayroll.net,
                insights.currencyCode ?? profile?.currencyCode ?? 'XAF',
              )
            : STRINGS.home.payrollPreparing,
          href: '/payroll',
        },
      ].filter((row) => !!row)
    : [];

  return (
    <ScreenLayout
      showAppBar={false}
      refreshing={refreshing}
      onRefresh={() => void loadData(true)}
    >
      <View testID="home_screen" accessibilityLabel={STRINGS.a11y.home}>
        <View style={styles.header}>
          <Image
            source={require('@/assets/images/logo-g.png')}
            style={styles.logo}
            contentFit="contain"
          />
          <Text
            style={[styles.greeting, { color: theme.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityRole="header"
          >
            {title}
          </Text>
          <Pressable
            onPress={() => router.push('/notifications')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={STRINGS.a11y.notificationsWithCount(unread)}
            style={({ pressed }) => [styles.bell, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="notifications-outline" size={24} color={theme.text} />
            {unread > 0 ? (
              <View style={[styles.bellDot, { borderColor: theme.background }]} />
            ) : null}
          </Pressable>
        </View>

        <TrustedDeviceBanner />

        <Pressable
          onPress={() => router.push('/attendance')}
          accessibilityRole="button"
          accessibilityLabel={`${hero.label} ${heroValue}`}
          accessibilityHint={STRINGS.home.primaryAttendance}
          style={({ pressed }) => [styles.hero, { opacity: pressed ? 0.9 : 1 }]}
        >
          <View style={styles.heroText}>
            <Text style={styles.heroLabel}>{hero.label}</Text>
            <Text
              style={[
                styles.heroValue,
                // Une plage horaire ou une phrase est plus longue qu'une heure seule.
                heroValue.length > 8 && styles.heroValueLong,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {heroValue}
            </Text>
          </View>
          {hero.icon === 'checkmark' ? (
            <Svg width={46} height={36} viewBox="0 0 46 36">
              <Path
                d="M5 19l11 11L41 6"
                fill="none"
                stroke="#fff"
                strokeWidth={8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          ) : (
            <Ionicons name={hero.icon} size={40} color="#fff" />
          )}
        </Pressable>

        {breakEligible ? (
          <PrimaryCtaButton
            testID="home_break_resume_cta"
            label={STRINGS.home.primaryBreak}
            onPress={() => handleNavigate('/break-resume', true)}
            disabled={Boolean(devicePending)}
            accessibilityHint={devicePending ? STRINGS.a11y.actionBlocked : undefined}
            style={styles.block}
          />
        ) : null}

        {offlinePending > 0 ? (
          <Pressable
            onPress={() => void handleSyncOffline()}
            accessibilityRole="button"
            accessibilityLabel={STRINGS.home.offlinePending(offlinePending)}
            style={({ pressed }) => [
              styles.offlineBanner,
              {
                backgroundColor: theme.warningSoft,
                borderColor: theme.warning,
                opacity: pressed || syncing ? 0.85 : 1,
              },
            ]}
          >
            {syncing ? (
              <ActivityIndicator color={theme.warning} />
            ) : (
              <Ionicons
                name="cloud-upload-outline"
                size={20}
                color={theme.warning}
              />
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.offlineTitle, { color: theme.warning }]}>
                {STRINGS.home.offlinePending(offlinePending)}
              </Text>
              <Text style={[styles.offlineHint, { color: theme.textSecondary }]}>
                {STRINGS.home.offlineSyncNow}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.warning} />
          </Pressable>
        ) : null}

        <View style={styles.rows}>
          {rows.map((row, index) => (
            <Pressable
              key={row.href}
              onPress={() => router.push(row.href as never)}
              accessibilityRole="button"
              accessibilityLabel={`${row.label} : ${row.value}`}
              style={({ pressed }) => [
                styles.row,
                {
                  borderTopColor: theme.border,
                  borderTopWidth: index === 0 ? 0 : 1,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <View style={styles.rowLabelWrap}>
                <Text style={[styles.rowLabel, { color: theme.textSecondary }]}>{row.label}</Text>
                {'alert' in row && row.alert ? (
                  <Text style={[styles.rowAlert, { color: theme.warning }]}>{row.alert}</Text>
                ) : null}
              </View>
              <Text style={[styles.rowValue, { color: theme.text }]}>{row.value}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          testID="home_leave_cta"
          onPress={() => router.push('/leave-request')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.pill,
            { backgroundColor: Brand.ciel, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={[styles.pillText, { color: Brand.nuit }]}>
            {STRINGS.home.actionRequestLeave}
          </Text>
        </Pressable>

        {canPunch && !breakEligible ? (
          <Pressable
            testID="home_qr_punch_cta"
            onPress={() => handleNavigate('/qr-punch', true)}
            accessibilityRole="button"
            accessibilityHint={devicePending ? STRINGS.a11y.actionBlocked : undefined}
            style={({ pressed }) => [
              styles.pill,
              styles.pillOutline,
              { borderColor: theme.border, opacity: pressed || devicePending ? 0.6 : 1 },
            ]}
          >
            <Ionicons name="qr-code-outline" size={18} color={theme.primary} />
            <Text style={[styles.pillText, { color: theme.primary }]}>
              {STRINGS.home.primaryPunch}
            </Text>
          </Pressable>
        ) : null}

        {insights && insights.pendingHrCount > 0 ? (
          <Pressable
            onPress={() => router.push('/pending-hr' as never)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.noticeRow,
              {
                borderBottomColor: theme.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={18} color={theme.warning} />
            <Text style={[styles.noticeText, { color: theme.text }]}>
              {STRINGS.home.pendingHr(insights.pendingHrCount)}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          </Pressable>
        ) : null}

        {pendingLeaves > 0 ? (
          <Pressable
            onPress={() => router.push('/leave' as never)}
            accessibilityRole="button"
            accessibilityLabel={`${pendingLeaves} ${STRINGS.home.pending}`}
            style={({ pressed }) => [
              styles.noticeRow,
              {
                borderBottomColor: theme.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons
              name="hourglass-outline"
              size={18}
              color={theme.secondary}
            />
            <Text style={[styles.noticeText, { color: theme.text }]}>
              {pendingLeaves === 1
                ? STRINGS.home.pendingLeaveOne
                : STRINGS.home.pendingLeaveMany(pendingLeaves)}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={theme.textMuted}
            />
          </Pressable>
        ) : null}
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[3],
    paddingHorizontal: Spacing[5],
    paddingTop: Spacing[4],
    paddingBottom: Spacing[5],
  },
  logo: { width: 34, height: 34 },
  greeting: { flex: 1, fontSize: 26, fontWeight: '800', letterSpacing: -0.8 },
  bell: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -Spacing[2],
  },
  bellDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    backgroundColor: Brand.corail,
  },
  hero: {
    marginHorizontal: Spacing[4],
    marginBottom: Spacing[3],
    paddingVertical: Spacing[6],
    paddingHorizontal: Spacing[6],
    borderRadius: 24,
    backgroundColor: Brand.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[3],
  },
  heroText: { flex: 1 },
  heroLabel: { color: '#fff', fontSize: 17, fontWeight: '600' },
  heroValue: {
    color: '#fff',
    fontSize: 52,
    lineHeight: 62,
    fontWeight: '800',
    letterSpacing: -2,
  },
  heroValueLong: { fontSize: 29, letterSpacing: -0.9 },
  block: { marginHorizontal: Spacing[4], marginBottom: Spacing[3] },
  offlineBanner: {
    marginHorizontal: Spacing[4],
    marginBottom: Spacing[3],
    padding: Spacing[3],
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[3],
    minHeight: MinTouchTarget,
  },
  offlineTitle: { fontSize: 14, fontWeight: '700' },
  offlineHint: { fontSize: 12, marginTop: 2 },
  rows: { marginHorizontal: Spacing[6], marginBottom: Spacing[4] },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing[3],
    paddingVertical: Spacing[3],
  },
  rowLabelWrap: { flexShrink: 1 },
  rowLabel: { fontSize: 16, fontWeight: '500' },
  rowAlert: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  rowValue: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  pill: {
    marginHorizontal: Spacing[4],
    marginBottom: Spacing[3],
    minHeight: 56,
    borderRadius: Radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing[2],
  },
  pillOutline: { borderWidth: 1.5 },
  pillText: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  noticeRow: {
    marginHorizontal: Spacing[4],
    paddingVertical: Spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[3],
    minHeight: MinTouchTarget,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  noticeText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
});

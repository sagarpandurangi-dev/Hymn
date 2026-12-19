import { Stack, useNavigationContainerRef, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { useEffect } from "react";
import { LogBox, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { colors } from "@/src/lib/theme";
import { AuthProvider, useAuth } from "@/src/lib/AuthContext";
import { useNotificationTapNavigation } from "@/src/lib/push";
import ToastHost from "@/src/components/ToastHost";
import PremiumHost from "@/src/components/PremiumHost";
import AppBottomNavigation, {
  type MainTabName,
} from "@/src/components/AppBottomNavigation";

LogBox.ignoreAllLogs(true);
SplashScreen.preventAutoHideAsync();

function AuthGate() {
  const { user, loading, startupError } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading || startupError) return;
    const seg0 = segments[0] as string | undefined;
    const inAuthGroup = seg0 === "(auth)";
    // /portfolio/setup is allowed while portfolio setup is incomplete — we
    // must not redirect the user away from the very screen they need to use.
    // Expo Router currently types `segments` as a one-element tuple, so we
    // join the full path instead of reading a non-existent index.
    const onWelcome = seg0 === "welcome";

    if (!user && !inAuthGroup) {
      router.replace("/(auth)/sign-in");
      return;
    }
    if (user && inAuthGroup) {
      router.replace(user.portfolio_setup_completed_at ? "/(tabs)/today" : "/welcome");
      return;
    }
    // Deleting the account must stay possible before setup is finished.
    const onAccountDelete = segments.join("/") === "account/delete";
    if (user && !user.portfolio_setup_completed_at && !onWelcome && !onAccountDelete) {
      // The welcome wizard is the gate for anyone whose setup is incomplete.
      // Once completed_at is set (PUT /api/portfolio/setup-status) this stops.
      router.replace("/welcome");
    }
  }, [user, loading, startupError, segments, router]);

  return null;
}

/**
 * The authenticated app shell. It owns the root Stack (so route-file
 * registrations stay exactly where they were before this change) and
 * also renders the shared `AppBottomNavigation` beneath the Stack on
 * every non-tab, non-auth screen. The Tabs navigator renders its own
 * copy of the same shared component as a custom `tabBar`, so the user
 * always sees exactly one bar.
 */
function AuthenticatedAppShell() {
  const { user, loading } = useAuth();
  const segments = useSegments();
  const navigationRef = useNavigationContainerRef();

  const seg0 = segments[0] as string | undefined;

  // Expo Router currently types `segments` as a one-element tuple, so we
  // can't safely read `segments[1]`. Joining the full path keeps the check
  // type-safe while preserving the same exact match on `/portfolio/setup`.
  const onPortfolioSetup =
    segments.join("/") === "portfolio/setup";

  // Root-copy visibility:
  //   - Suppressed while auth is still loading or there is no user, so we
  //     never flash a navigation bar underneath the splash/auth screens.
  //   - Suppressed on `(auth)` routes and the mandatory `/portfolio/setup`
  //     flow because the user has not entered the authenticated app yet.
  //   - Suppressed on `(tabs)` routes because the Tabs navigator renders
  //     its own copy of the same bar, and we must never render two bars.
  //   - `Boolean(seg0)` guards against the initial empty-segments render
  //     where `seg0` is undefined.
  useNotificationTapNavigation(
    !loading && Boolean(user?.portfolio_setup_completed_at),
  );

  const showRootBottomNavigation =
    !loading &&
    Boolean(user) &&
    Boolean(seg0) &&
    seg0 !== "(auth)" &&
    seg0 !== "(tabs)" &&
    seg0 !== "welcome" &&
    !(seg0 === "account" && !user?.portfolio_setup_completed_at) &&
    !onPortfolioSetup;

  const selectRootTab = (name: MainTabName) => {
    const rootNavigation = navigationRef.current;
    if (!rootNavigation) return;

    rootNavigation.dispatch({
      type: "NAVIGATE",
      payload: {
        name: "(tabs)",
        params: {
          screen: name,
        },
        pop: true,
      },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Stack screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { backgroundColor: colors.surface } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="checkin/goal" options={SHEET} />
        <Stack.Screen name="checkin/project" options={SHEET} />
        <Stack.Screen name="checkin/life" options={SHEET} />
        <Stack.Screen name="checkin/[id]" />
        <Stack.Screen name="checkin/edit/[id]" />
        <Stack.Screen name="domains/index" />
        <Stack.Screen name="domains/add" options={SHEET} />
        <Stack.Screen name="domains/edit/[id]" options={SHEET} />
        <Stack.Screen name="goals/index" />
        <Stack.Screen name="goals/add" options={SHEET} />
        <Stack.Screen name="goals/[id]" />
        <Stack.Screen name="goals/edit/[id]" />
        <Stack.Screen name="projects/index" />
        <Stack.Screen name="projects/add" options={SHEET} />
        <Stack.Screen name="projects/[id]" />
        <Stack.Screen name="projects/edit/[id]" />
        <Stack.Screen name="tasks/index" />
        <Stack.Screen name="tasks/add" options={SHEET} />
        <Stack.Screen name="tasks/[id]" />
        <Stack.Screen name="tasks/edit/[id]" />
        <Stack.Screen name="expected-outcomes/add" options={SHEET} />
        <Stack.Screen name="expected-outcomes/edit/[id]" options={SHEET} />
        <Stack.Screen name="settings/overlay" />
        <Stack.Screen name="settings/decomposition" />
        <Stack.Screen name="me" />
        <Stack.Screen name="portfolio/setup" options={{ gestureEnabled: false }} />
        <Stack.Screen name="portfolio/index" />
        <Stack.Screen name="life/family/edit" options={SHEET} />
        <Stack.Screen name="life/family/moment" options={SHEET} />
        <Stack.Screen name="life/health/food/add" options={SHEET} />
        <Stack.Screen name="life/health/habits/new" options={SHEET} />
        <Stack.Screen name="finance/things/new" options={SHEET} />
        <Stack.Screen name="finance/family/add-item" options={SHEET} />
        <Stack.Screen name="goals/merge" options={{ presentation: "modal", gestureEnabled: false }} />
      </Stack>
      <ToastHost />
      <PremiumHost />

      {showRootBottomNavigation ? (
        <AppBottomNavigation
          activeRouteName={seg0 === "life" ? "life" : seg0 === "my-week" ? "week" : null}
          onSelectTab={selectRootTab}
        />
      ) : null}
    </View>
  );
}

const SHEET = { presentation: "formSheet" as const, sheetAllowedDetents: [0.92], sheetCornerRadius: 18, sheetGrabberVisible: true, contentStyle: { backgroundColor: colors.surface } };

export default function RootLayout() {
  const [iconsLoaded, iconsError] = useIconFonts();
  const [textLoaded, textError] = useFonts({
    Outfit_400Regular: require("../assets/fonts/Outfit_400Regular.ttf"),
    Outfit_500Medium: require("../assets/fonts/Outfit_500Medium.ttf"),
    Outfit_600SemiBold: require("../assets/fonts/Outfit_600SemiBold.ttf"),
    Figtree_400Regular: require("../assets/fonts/Figtree_400Regular.ttf"),
    Figtree_500Medium: require("../assets/fonts/Figtree_500Medium.ttf"),
    Figtree_600SemiBold: require("../assets/fonts/Figtree_600SemiBold.ttf"),
  });
  const ready = (iconsLoaded || iconsError) && (textLoaded || textError);

  // Keep the splash screen until the fonts are in.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AuthGate />
        <AuthenticatedAppShell />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

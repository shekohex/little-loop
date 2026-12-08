/**
 * The dashboard's frame: the plum navigation beside the page on a wide screen,
 * above it on a narrow one, and mirrored with the rest of the app in Arabic.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useMember } from "../../account/Guard.tsx";
import { art } from "../../media/artwork.ts";
import { Button } from "../Button.tsx";
import { Dialog } from "../Dialog.tsx";
import { Icon, type IconName } from "../Icon.tsx";
import { LanguageToggle } from "../LanguageToggle.tsx";
import { Txt } from "../Txt.tsx";

export type Section = "overview" | "users" | "libraries" | "imports" | "sprites" | "audit";

const wide = 900;

function Navigation({ current, row }: { current: Section; row: boolean }) {
  const router = useRouter();
  const { t } = useLingui();
  const items: ReadonlyArray<{
    section: Section;
    href:
      | "/admin"
      | "/admin/users"
      | "/admin/libraries"
      | "/admin/imports"
      | "/admin/sprites"
      | "/admin/audit";
    icon: IconName;
    label: string;
  }> = [
    { section: "overview", href: "/admin", icon: "house", label: t`Overview` },
    { section: "users", href: "/admin/users", icon: "users", label: t`Users` },
    { section: "libraries", href: "/admin/libraries", icon: "folders", label: t`Libraries` },
    { section: "imports", href: "/admin/imports", icon: "cloud", label: t`Imports & storage` },
    { section: "sprites", href: "/admin/sprites", icon: "sparkles", label: t`Sprite packs` },
    { section: "audit", href: "/admin/audit", icon: "history", label: t`Audit log` },
  ];
  return (
    <View role="navigation" style={row ? styles.navRow : styles.nav}>
      {items.map((item) => {
        const chosen = item.section === current;
        const color = chosen ? colors.onMintAndButter : colors.onPlum;
        return (
          <Pressable
            key={item.section}
            role="link"
            aria-current={chosen ? "page" : undefined}
            onPress={() => router.replace(item.href)}
            style={[styles.item, chosen && styles.chosen]}
          >
            <Icon name={item.icon} size={22} color={color} />
            <Txt weight="label" color={color}>
              {item.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function Brand({ compact }: { compact: boolean }) {
  return (
    <View style={[styles.brand, compact && styles.brandRow]}>
      <Image
        source={require("../../../assets/images/logo.png")}
        style={compact ? styles.logoSmall : styles.logo}
        alt=""
      />
      <Txt wordmark size="childLabel" color={colors.onPlum}>
        LittleLoop
      </Txt>
      <View style={styles.badge}>
        <Txt size="supporting" weight="label" color={colors.onPlum}>
          <Trans>Admin</Trans>
        </Txt>
      </View>
    </View>
  );
}

/** Who is signed in, and the way out. */
function Account() {
  const { member } = useMember();
  const { signOut } = useAccount();
  const router = useRouter();
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        role="button"
        aria-label={t`Account`}
        style={styles.account}
        onPress={() => setOpen(true)}
      >
        <Icon name="userRound" size={20} />
        <Txt weight="label">
          <Trans>Admin</Trans>
        </Txt>
        <Icon name="chevronDown" size={18} />
      </Pressable>
      {open && (
        <Dialog title={t`Account`} onDismiss={() => setOpen(false)}>
          <Txt>{`⁦${member.email}⁩`}</Txt>
          <Button
            label={<Trans>Back to the app</Trans>}
            onPress={() => {
              setOpen(false);
              router.replace("/");
            }}
          />
          <Button look="outline" label={<Trans>Sign out</Trans>} onPress={() => void signOut()} />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  );
}

export function AdminShell({
  section,
  title,
  subtitle,
  children,
}: {
  section: Section;
  title: ReactNode;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  const beside = useWindowDimensions().width >= wide;
  return (
    <SafeAreaView style={[styles.page, beside && styles.beside]}>
      {beside ? (
        <View style={styles.sidebar}>
          <Brand compact={false} />
          <Navigation current={section} row={false} />
          <Image
            source={art("mascot-elephant-happy")}
            style={styles.mascot}
            contentFit="contain"
            alt=""
          />
        </View>
      ) : (
        <View style={styles.topbar}>
          <Brand compact />
          <Navigation current={section} row />
        </View>
      )}
      <ScrollView style={styles.main} contentContainerStyle={styles.content}>
        <View style={styles.head}>
          <View style={styles.heading}>
            <Txt size="screenHeading" weight="heading" role="heading">
              {title}
            </Txt>
            <Txt>{subtitle}</Txt>
          </View>
          <View style={styles.tools}>
            <LanguageToggle />
            <Account />
          </View>
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceCream },
  beside: { flexDirection: "row" },
  sidebar: {
    width: 232,
    padding: spacing.m,
    gap: spacing.xl,
    backgroundColor: colors.brandPlum,
  },
  topbar: { padding: spacing.s, gap: spacing.s, backgroundColor: colors.brandPlum },
  brand: { alignItems: "center", gap: spacing.xs, paddingTop: spacing.s },
  brandRow: { flexDirection: "row", paddingTop: 0, gap: spacing.s },
  logo: { width: 96, height: 96, borderRadius: radii.card },
  logoSmall: { width: 40, height: 40, borderRadius: radii.control },
  badge: { paddingHorizontal: spacing.m, borderRadius: 999, backgroundColor: "#FFF9F033" },
  nav: { gap: spacing.xs },
  // Wraps, so the page being shown is never off the screen.
  navRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  item: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingHorizontal: spacing.m,
    borderRadius: radii.control,
  },
  chosen: { backgroundColor: colors.brandMint },
  mascot: { width: 140, height: 120, alignSelf: "center", marginTop: "auto" },
  main: { flex: 1 },
  content: {
    padding: spacing.xl,
    gap: spacing.l,
    width: "100%",
    maxWidth: 1100,
    alignSelf: "center",
  },
  head: { flexDirection: "row", flexWrap: "wrap", gap: spacing.m, alignItems: "flex-start" },
  heading: { flex: 1, minWidth: 220 },
  tools: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  account: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.l,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#22182733",
  },
});

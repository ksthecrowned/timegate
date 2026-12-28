import { Pressable, ScrollView, StyleSheet } from "react-native";
import { Text } from "@/components/ui/Text";

import { Brand, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { STRINGS } from "@/constants/strings";
import { useTheme } from "@/hooks/use-theme";

export type FilterChipOption<T extends string> = {
  value: T;
  label: string;
};

type Props<T extends string> = {
  options: FilterChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** When false, skip horizontal padding (parent already insets content). Default true. */
  padded?: boolean;
};

export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  padded = true,
}: Props<T>) {
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      style={styles.scroll}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[
        styles.row,
        !padded && styles.rowFlush,
      ]}
      accessibilityRole="tablist"
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={
              selected
                ? STRINGS.a11y.filterSelected(opt.label)
                : STRINGS.a11y.filter(opt.label)
            }
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? Brand.primary : theme.surfaceCard,
                borderColor: selected ? theme.primary : theme.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                { color: selected ? "#fff" : theme.text },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Sans cela, la liste occupe toute la hauteur libre de l'écran.
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: {
    flexDirection: "row",
    gap: Spacing[2],
    paddingHorizontal: Spacing[4],
    paddingVertical: Spacing[2],
  },
  rowFlush: {
    paddingHorizontal: 0,
  },
  chip: {
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing[4],
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: {
    fontSize: 14,
    fontWeight: "600",
  },
});

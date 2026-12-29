import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { colors, Radius, Spacing } from "../../theme/colors";

type OperatorLoginFieldsProps = {
  email: string;
  password: string;
  showPassword: boolean;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onTogglePassword: () => void;
};

export function OperatorLoginFields({
  email,
  password,
  showPassword,
  onEmailChange,
  onPasswordChange,
  onTogglePassword,
}: OperatorLoginFieldsProps) {
  return (
    <View style={styles.block}>
      <Text style={styles.label}>E-mail</Text>
      <TextInput
        style={styles.input}
        placeholder="admin@sotrafer.cg"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        value={email}
        onChangeText={onEmailChange}
      />

      <Text style={styles.label}>Mot de passe</Text>
      <View style={styles.passwordRow}>
        <TextInput
          style={[styles.input, styles.inputWithIcon]}
          placeholder="••••••••"
          placeholderTextColor={colors.textMuted}
          secureTextEntry={!showPassword}
          value={password}
          onChangeText={onPasswordChange}
        />
        <Pressable
          onPress={onTogglePassword}
          style={styles.eyeBtn}
          hitSlop={8}
        >
          <Ionicons
            name={showPassword ? "eye-off-outline" : "eye-outline"}
            size={20}
            color={colors.textMuted}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing[2], marginBottom: Spacing[2] },
  label: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: "600",
    marginTop: Spacing[2],
  },
  input: {
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    color: colors.text,
    paddingHorizontal: Spacing[3],
    paddingVertical: Spacing[4],
    fontSize: 15,
  },
  inputWithIcon: {
    flex: 1,
    paddingRight: 44,
  },
  passwordRow: {
    position: "relative",
    justifyContent: "center",
  },
  eyeBtn: {
    position: "absolute",
    right: Spacing[2],
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});

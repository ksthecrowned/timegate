import { createContext, useContext, type ComponentPropsWithRef } from 'react';
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextProps,
  type TextStyle,
} from 'react-native';

/** Police de marque : un fichier par graisse, choisi d'après `fontWeight`. */
export const BRAND_FONTS = {
  'RedHatDisplay-Medium': require('../../assets/fonts/RedHatDisplay-Medium.ttf'),
  'RedHatDisplay-SemiBold': require('../../assets/fonts/RedHatDisplay-SemiBold.ttf'),
  'RedHatDisplay-Bold': require('../../assets/fonts/RedHatDisplay-Bold.ttf'),
  'RedHatDisplay-ExtraBold': require('../../assets/fonts/RedHatDisplay-ExtraBold.ttf'),
};

export function brandFont(weight?: TextStyle['fontWeight']): keyof typeof BRAND_FONTS {
  const value = weight === 'bold' ? 700 : Number(weight) || 500;
  if (value >= 800) return 'RedHatDisplay-ExtraBold';
  if (value >= 700) return 'RedHatDisplay-Bold';
  if (value >= 600) return 'RedHatDisplay-SemiBold';
  return 'RedHatDisplay-Medium';
}

const InsideText = createContext(false);

/** `Text` de React Native avec la police TimeGate. À utiliser partout à la place de l'original. */
export function Text({ style, ...props }: TextProps) {
  const nested = useContext(InsideText);
  const flat = StyleSheet.flatten(style);
  // Un texte imbriqué sans graisse propre hérite de son parent ; une police explicite est respectée.
  const keep = Boolean(flat?.fontFamily) || (nested && !flat?.fontWeight);
  return (
    <InsideText.Provider value>
      <NativeText
        {...props}
        style={
          keep ? style : [style, { fontFamily: brandFont(flat?.fontWeight), fontWeight: 'normal' }]
        }
      />
    </InsideText.Provider>
  );
}

export function TextInput({ style, ...props }: ComponentPropsWithRef<typeof NativeTextInput>) {
  const flat = StyleSheet.flatten(style);
  return (
    <NativeTextInput
      {...props}
      style={[style, { fontFamily: brandFont(flat?.fontWeight), fontWeight: 'normal' }]}
    />
  );
}

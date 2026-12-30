export type DeviceFacts = {
  brand: string | null;
  modelName: string | null;
  osName: string | null;
  osVersion: string | null;
};

/** Ex. « Samsung SM-A155F · Android 14 » : ce que l'administrateur lit avant d'approuver. */
export function buildDeviceLabel(d: DeviceFacts): string | undefined {
  const model = d.modelName?.trim();
  if (!model) return undefined;
  const brand = d.brand?.trim() ?? '';
  const named =
    !brand || brand.toLowerCase() === 'apple' || model.toLowerCase().startsWith(brand.toLowerCase())
      ? model
      : `${brand.charAt(0).toUpperCase()}${brand.slice(1)} ${model}`;
  const system = d.osName ? [d.osName, d.osVersion].filter(Boolean).join(' ') : '';
  return [named, system].filter(Boolean).join(' · ').slice(0, 140);
}

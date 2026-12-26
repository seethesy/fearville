'use client';
import { SettingSwitch } from '@/components/hub/setting-switch';

/** The personal "Keep screen awake during games" setting, on by default. */
export function KeepAwakeToggle() {
  return (
    <SettingSwitch setting="keepAwake" label="Keep screen awake during games" />
  );
}

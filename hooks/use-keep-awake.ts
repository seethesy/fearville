'use client';
import { useEffect } from 'react';
import { keepScreenAwake } from '@/lib/native/keep-awake';

/** Keep the screen on while `active` (seated at a table) is true. */
export function useKeepAwake(active: boolean) {
  useEffect(() => (active ? keepScreenAwake() : undefined), [active]);
}

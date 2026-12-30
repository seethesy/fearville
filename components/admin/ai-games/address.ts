// The record page in the address, so that a reload or a link opens it again
// as it was.
import {
  readFilters,
  writeFilters,
  type Filters,
} from '@/lib/ai-games/filters';
import { readRates, writeRates, type Rates } from '@/lib/ai-games/rates';
import { keepAddress } from '@/lib/page-change';

export type View = { filters: Filters; rates: Rates };
export function viewNow(): View {
  const params = new URLSearchParams(window.location.search);
  return { filters: readFilters(params), rates: readRates(params) };
}
export const keepView = ({ filters, rates }: View) =>
  keepAddress(
    '?' +
      new URLSearchParams({
        tab: 'ai',
        ...writeFilters(filters),
        ...writeRates(rates),
      }).toString(),
  );

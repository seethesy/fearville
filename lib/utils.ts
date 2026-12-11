import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// "1 win", "2 wins", "1 loss", "0 losses".
export function countOf(n: number, one: string, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}

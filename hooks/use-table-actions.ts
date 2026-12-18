'use client';
import { createContext, useContext } from 'react';
import { tableActionFetch } from '@/lib/game/action-fetch';
export type TableActionFetch = typeof tableActionFetch;
export const TableActions = createContext<TableActionFetch>(tableActionFetch);
export const TableOnline = createContext(true);
export const useTableOnline = () => useContext(TableOnline);
export const useTableActions = () => useContext(TableActions);

'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_BRAND, type Brand } from '@/core/brand';

const Ctx = createContext<Brand>(DEFAULT_BRAND);

export function BrandProvider({ brand, children }: { brand: Brand; children: ReactNode }) {
  return <Ctx.Provider value={brand}>{children}</Ctx.Provider>;
}

/** The company look for this page (see src/core/brand.ts). */
export const useBrand = () => useContext(Ctx);

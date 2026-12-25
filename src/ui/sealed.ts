"use client";
import { create } from "zustand";

/** day, month, year as they are written on the seal */
export const sealDate = (at: number) => ((d) => `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`)(new Date(at));

/** the day of the newest seal, for the line under the lab's name; `progress.ts` finds it once the lab stands */
export const useSealed = create<{ at: number | null }>(() => ({ at: null }));

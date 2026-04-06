import type { StateCreator } from "zustand"

import type { MIDIState } from "@/lib/store"

export type StoreSlice<T> = StateCreator<MIDIState, [["zustand/devtools", never]], [], T>



/**
 * Global State Management with Zustand (slice-based)
 */

import { create } from "zustand"
import { devtools } from "zustand/middleware"

import { createPlaybackSlice, type PlaybackSlice } from "@/lib/store/slices/playbackSlice"
import { createSessionSlice, type SessionSlice } from "@/lib/store/slices/sessionSlice"
import { createSystemSlice, type SystemSlice } from "@/lib/store/slices/systemSlice"
import { createUISlice, type UISlice } from "@/lib/store/slices/uiSlice"

export type { MIDISession, NoteColorMode, PlaybackState, QuantizeValue, ViewerMode } from "@/lib/store/types"

export type MIDIState = SessionSlice & UISlice & PlaybackSlice & SystemSlice

export const useMIDIStore = create<MIDIState>()(
  devtools(
    (set, get, api) => ({
      ...createSessionSlice(set, get, api),
      ...createUISlice(set, get, api),
      ...createPlaybackSlice(set, get, api),
      ...createSystemSlice(set, get, api),
    }),
    { name: "midi-store" },
  ),
)


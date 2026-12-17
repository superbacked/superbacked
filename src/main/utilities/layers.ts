// The stacking order of what shows over the whole window, bottom to top
// — one place, so no modal or overlay picks a number of its own (layers
// local to a view, such as the start screen button under modals, stay
// with their component). Modals take theirs through their role (see
// src/main/components/Modal.tsx).
//
// A view’s own modals:
//
// - task: the work at hand (unlock, archives, print, applets) — Mantine’s
//   own modal layer, with its popovers one step above (300)
// - viewer: shows something a task modal holds (QR code)
// - decision: asks or reports about what is being done right now
//   (confirmations, weak passphrase, errors, YubiKey touch)
//
// The app’s modals, raised from the menu, by navigation or by the
// window closing, whatever the view shows:
//
// - application: asks before something that reaches past the view
//   (leaving it, turning concealed secrets on or off) — its answer can
//   take the view’s modals away and stop the work the view has under
//   way, so it must open neither under them nor under loading
// - utility: opened from the menu at any moment (about, settings), so
//   above whatever shows then, loading and the app’s questions included
//   — closing it returns to what was there. Dismissed as soon as
//   another modal opens (see src/main/components/ModalLayers.tsx), so
//   it does not stay over one that opens after it
//
// The launch disclaimer shows in front of every modal, the app’s
// included — nothing is answered before its terms are. Loading covers a
// view’s modals while the app is busy and notifications show over
// everything. The title bar (1000) and the drop overlay
// (2000) keep layers of their own above these. The files overlay is
// what a standalone archive is put together on (see
// src/main/components/FileManager.tsx)
export const layers = {
  filesOverlay: 200,
  task: 200,
  filesOverlayContent: 300,
  viewer: 600,
  decision: 700,
  loading: 900,
  loadingLabel: 920,
  application: 930,
  utility: 940,
  utilityPopover: 945,
  launchDisclaimerOverlay: 946,
  launchDisclaimer: 948,
  notifications: 950,
} as const

export type ModalLayer =
  "application" | "decision" | "task" | "utility" | "viewer"

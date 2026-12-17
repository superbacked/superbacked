import React, {
  FunctionComponent,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router"

import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import { TranslationKey } from "@/src/shared/types/i18n"

// Triggering a route is navigation, or a restart of the view when the
// route is the current one — the File menu (through the IPC event) and
// the in-window start screen button (see
// src/main/components/StartScreenButton.tsx) share the rule, so the two
// behave alike. Either way the current view is discarded, so a view
// that would lose something by it (see useLeavePrompt below) is asked
// about first. A trigger always acts: work a view has under way is the
// view’s to stop when it is left, never a reason to refuse the trigger.
// Closing the window or quitting the app discards the view just the
// same, so the main process holds the close of a window that reported
// something to lose and has it ask here first (see
// src/utilities/ipc/leaveGuard.ts)

// How the modal names what leaving would lose — the view’s own words
// for its title, description and confirming answer, rather than “input”
type LeaveCopy = {
  confirmKey: TranslationKey
  descriptionKey: TranslationKey
  titleKey: TranslationKey
}

const MenuEventsContext = createContext<{
  key: number
  setLeaveCopy: (leaveCopy: null | LeaveCopy) => void
  trigger: (to: string) => void
}>({
  key: 0,
  setLeaveCopy: () => {
    // Without a provider there is nothing to guard
  },
  trigger: () => {
    // Without a provider there is nothing to trigger
  },
})

export const MenuEventsContextConsumer = MenuEventsContext.Consumer

export const useMenuTrigger = () => {
  return useContext(MenuEventsContext).trigger
}

// Called by a view to report that leaving it would lose something — a
// form holding input that was not submitted, or a restore under way.
// While it would, a trigger asks first, naming what would be lost in
// the view’s own words (the confirming answer is “Discard” unless the
// view words it otherwise). Nothing is touched while there is nothing
// to lose, so a component within a view can report alongside the view
// as long as the two never do at once. Cleared when the reporter
// unmounts, so the next view starts unguarded
export const useLeavePrompt = (
  wouldLose: boolean,
  titleKey: TranslationKey,
  descriptionKey: TranslationKey,
  confirmKey: TranslationKey = "components.menuEvents.discard"
) => {
  const { setLeaveCopy } = useContext(MenuEventsContext)
  useEffect(() => {
    if (wouldLose === false) {
      return
    }
    setLeaveCopy({
      confirmKey: confirmKey,
      descriptionKey: descriptionKey,
      titleKey: titleKey,
    })
    return () => {
      setLeaveCopy(null)
    }
  }, [confirmKey, descriptionKey, setLeaveCopy, titleKey, wouldLose])
}

interface MenuEventsProps {
  children?: React.ReactNode
}

const MenuEvents: FunctionComponent<MenuEventsProps> = function (props) {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const [key, setKey] = useState(0)
  // A ref rather than state — only a trigger reads it, so reporting must
  // not render anything
  const leaveCopyRef = useRef<null | LeaveCopy>(null)
  // Where a trigger was headed when it stopped to ask (`null` when it is
  // the window that is closing), with the copy of the view it would
  // leave — kept after the modal closes, so the copy does not vanish
  // while the modal fades
  const [prompt, setPrompt] = useState<null | {
    destination: null | string
    leaveCopy: LeaveCopy
  }>(null)
  const [promptOpened, setPromptOpened] = useState(false)

  // What the prompt showing is waiting to do — a ref beside the state, as
  // it is read where rendering must not be waited for. A destination of
  // `null` is the window closing, held by the main process for an answer
  const pendingRef = useRef<null | { destination: null | string }>(null)

  const go = useCallback(
    (to: string) => {
      if (to === location.pathname) {
        setKey((prev) => prev + 1)
      } else {
        void navigate(to)
      }
    },
    [location.pathname, navigate]
  )
  const goRef = useRef(go)
  useEffect(() => {
    goRef.current = go
  }, [go])

  // Do what the prompt was asked about: leave for the route, or let the
  // main process close the window (and go on quitting, when that is
  // what closed it)
  const leave = useCallback((destination: null | string) => {
    pendingRef.current = null
    setPromptOpened(false)
    if (destination === null) {
      void window.api.invoke.confirmWindowClose()
    } else {
      goRef.current(destination)
    }
  }, [])

  // Stay — a close the main process was holding is called off, and the
  // quit it may have come from with it
  const stay = useCallback(() => {
    const pending = pendingRef.current
    pendingRef.current = null
    setPromptOpened(false)
    if (pending !== null && pending.destination === null) {
      void window.api.invoke.cancelWindowClose()
    }
  }, [])

  // Ask before leaving. A prompt already showing gives way to the new
  // one — when a route takes the place of the window closing, the close
  // is called off rather than left waiting for an answer that will now
  // be about something else
  const ask = useCallback(
    (destination: null | string, leaveCopy: LeaveCopy) => {
      if (
        pendingRef.current !== null &&
        pendingRef.current.destination === null &&
        destination !== null
      ) {
        void window.api.invoke.cancelWindowClose()
      }
      pendingRef.current = { destination: destination }
      setPrompt({ destination: destination, leaveCopy: leaveCopy })
      setPromptOpened(true)
    },
    []
  )

  // The main process is told as well, as it is the one that holds the
  // window’s close. A prompt showing follows what it asks about: its
  // words change with the view’s (creation finishing turns a backup to
  // discard into blocks to discard), and once there is nothing left to
  // lose it goes away without doing what was asked — the window stays
  // and a quit is called off. What ended the question is something the
  // view has to show (a restore that failed, blocks just sent to the
  // printer), and leaving unasked would take that away with it; asking
  // again finds nothing in the way. Looked at after the reporter has
  // settled — one that changes its words withdraws them before giving
  // the new ones
  const setLeaveCopy = useCallback(
    (leaveCopy: null | LeaveCopy) => {
      leaveCopyRef.current = leaveCopy
      void window.api.invoke.setLeaveGuard(leaveCopy !== null)
      if (leaveCopy !== null) {
        setPrompt((previous) => {
          return previous === null
            ? previous
            : { destination: previous.destination, leaveCopy: leaveCopy }
        })
        return
      }
      queueMicrotask(() => {
        if (leaveCopyRef.current === null && pendingRef.current !== null) {
          stay()
        }
      })
    },
    [stay]
  )

  const trigger = useCallback(
    (to: string) => {
      if (leaveCopyRef.current !== null) {
        ask(to, leaveCopyRef.current)
      } else {
        go(to)
      }
    },
    [ask, go]
  )

  useEffect(() => {
    const removeListener = window.api.events.menuTriggeredRoute(trigger)
    return () => {
      removeListener()
    }
  }, [trigger])

  // The window’s close was held for it to ask — when what there was to
  // lose is gone in the meantime, the answer is given at once
  useEffect(() => {
    const removeListener = window.api.events.windowCloseRequested(() => {
      if (leaveCopyRef.current !== null) {
        ask(null, leaveCopyRef.current)
      } else {
        void window.api.invoke.confirmWindowClose()
      }
    })
    return () => {
      removeListener()
    }
  }, [ask])

  return (
    <MenuEventsContext.Provider
      value={{
        key: key,
        setLeaveCopy: setLeaveCopy,
        trigger: trigger,
      }}
    >
      {props.children}
      {prompt !== null ? (
        <ConfirmationModal
          callToAction="cancel"
          confirmLabel={t(prompt.leaveCopy.confirmKey)}
          description={t(prompt.leaveCopy.descriptionKey)}
          layer="application"
          onCancel={stay}
          onConfirm={() => {
            leave(prompt.destination)
          }}
          opened={promptOpened}
          title={t(prompt.leaveCopy.titleKey)}
        />
      ) : null}
    </MenuEventsContext.Provider>
  )
}

export default MenuEvents

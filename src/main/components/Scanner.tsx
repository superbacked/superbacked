import styled from "@emotion/styled"
import {
  ActionIcon,
  Avatar,
  Box,
  Button,
  ComboboxItem,
  Group,
  Select,
  Space,
  Text,
} from "@mantine/core"
import { IconDeviceDesktop, IconSettings, IconVideo } from "@tabler/icons-react"
import {
  Fragment,
  ReactNode,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

import { CustomDesktopCapturerSource } from "@/src/handlers/getDesktopCapturerSources"
import ActionBadge from "@/src/main/components/ActionBadge"
import Dropzone from "@/src/main/components/Dropzone"
import ErrorModal, { ErrorState } from "@/src/main/components/ErrorModal"
import { framePadding } from "@/src/main/components/Frame"
import Loading from "@/src/main/components/Loading"
import { playConfirmationSound } from "@/src/main/utilities/confirmationSound"
import { useDebounce } from "@/src/main/utilities/debounce"
import { decodeQrCode } from "@/src/main/utilities/decodeQrCode"
import { useEscape } from "@/src/main/utilities/escape"
import { fileToImageData } from "@/src/main/utilities/fileToImageData"
import {
  useFocusOnShow,
  useFocusReturnTarget,
} from "@/src/main/utilities/focus"
import { showRefusalNotification } from "@/src/main/utilities/refusalNotification"

const maxFrameRate = 24
const minVideoWidth = 1280
const minVideoHeight = 720
const maxVideoWidth = 1920
const maxVideoHeight = 1080

// Holds the focus while none of its controls asks for it, so it shows
// no focus ring (see src/main/components/Frame.tsx)
const Container = styled.div`
  outline: none;
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  width: 100%;
  height: 100%;
  align-items: center;
  flex-direction: column;
  justify-content: center;
  z-index: 0;
`

const CenterContainer = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
`

interface VideoProps {
  radius?: number
}

const Video = styled.video<VideoProps>`
  position: absolute;
  top: 0;
  left: 0;
  background-color: transparent;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
  object-fit: cover;
  width: 100%;
  height: 100%;
  z-index: -1;
`

const GuideContainer = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
`

const Guide = styled.div`
  height: ${(2 / 3) * 100}%;
  aspect-ratio: 1;
  border-radius: 4px;
  box-shadow: 0 0 0 100vh rgba(0, 0, 0, 0.25);
`

interface ImageProps {
  radius?: number
}

export const Image = styled.img<ImageProps>`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
  object-fit: cover;
  z-index: -1;
`

// What the scanner scans with: a device is a camera, a source a screen
// or a window being recorded
export type ScannerSourceType = "device" | "source"

interface Source {
  id: string
  type: ScannerSourceType
}

export interface Code {
  value: string
}

export interface ScannerRef {
  beep: () => void
  // What Escape does to a scan under way, for the host’s hint to offer
  // the pointer too (see src/main/components/EscapeHint.tsx)
  cancel: () => void
  chooseFile: () => Promise<void>
  clear: () => void
  // Hold a scan under way while what was scanned is seen to — the
  // camera stays open and the image taken shows, until `start` takes
  // the scan up again, at once. For what takes a moment and needs
  // nothing of the user (a block being unlocked): `stop` closes the
  // camera, which then takes its time to open again
  pause: () => void
  // Start a scan, or take up one that is paused
  start: () => void
  stop: () => void
  isUsingCamera: () => boolean
}

// How long a code has to be out of the camera’s sight to be handed
// over again once it is back, in milliseconds
const outOfSightMs = 2000

type ScannerProps = {
  handleCode: (code: string, imageDataUrl?: string) => boolean
  autoBeep?: boolean
  autoStart?: boolean
  autoStop?: boolean
  dropzone?: boolean
  badge?: ReactNode
  stopOnEscape?: boolean
  streamingBadge?: (sourceType: ScannerSourceType) => ReactNode
}

class NoDeviceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "NoDeviceError"
  }
}

/**
 * Scanner component for detecting QR codes using camera or screen recording or optional dropzone
 *
 * @param handleCode callback function that handles detected codes — returns whether it took the code: `false` passes it over, which a camera goes on from and a dropped or chosen file is refused for (as is a file holding no code)
 * @param autoBeep automatically play confirmation sound when code is detected, defaults to `true`
 * @param autoStart automatically start camera on mount, defaults to `false`
 * @param autoStop automatically stop scanning once code is detected, defaults to `true`
 * @param dropzone enable dropzone (inactive while streaming), defaults to `false`
 * @param badge display badge (optional)
 * @param stopOnEscape stop streaming on Escape and return to the idle state, and cancel the source settings on Escape, defaults to `false` — for full-view embeddings only, as in a modal Escape already closes the modal
 * @param streamingBadge badge displayed while streaming instead of `badge`, given what the scanner is scanning with so it can name what stopping stops — a camera until a source is chosen (optional)
 *
 * @example
 * const scannerRef = useRef<ScannerRef>(null)
 *
 * <Scanner
 *   ref={scannerRef}
 *   handleCode={(code) => {
 *     console.log(code)
 *     return true
 *   }}
 * />
 */
const Scanner = forwardRef<ScannerRef, ScannerProps>((props, ref) => {
  const { t } = useTranslation()
  const videoRef = useRef<null | HTMLVideoElement>(null)
  const mediaStreamRef = useRef<null | MediaStream>(null)
  const computingRef = useRef(false)
  // A scan that is paused reads no frame (see pause())
  const pausedRef = useRef(false)
  const [isPaused, setIsPaused] = useState(false)
  // The code the camera last saw and when — a code is handed over as
  // it comes into sight, not for as long as it stays there: a camera
  // that scans on (one that is not stopped for the code, or that is
  // started again with the code still in front of it) would otherwise
  // hand the same code over with every frame. Out of sight for a moment
  // (see outOfSightMs) and back, it is handed over again — longer than
  // the frames a code held still is missed in. The time a scan is
  // stopped or paused does not count, as nothing is looked at then
  const lastSeenRef = useRef<null | { at: number; code: string }>(null)
  const readingResumedRef = useRef(false)
  const handleCodeRef = useRef(props.handleCode)
  const getInitialSource = (): null | Source => {
    const deviceId = window.api.invokeSync.getConfig("scannerDevice")
    if (deviceId !== undefined && deviceId !== "") {
      return { id: deviceId, type: "device" }
    }
    const sourceId = window.api.invokeSync.getConfig("scannerSource")
    if (sourceId !== undefined && sourceId !== "") {
      return { id: sourceId, type: "source" }
    }
    return null
  }
  const sourceRef = useRef<null | Source>(getInitialSource())
  // Counts captures and stops, so a capture can tell it was stopped
  // while it awaited the device list or the stream (see capture())
  const captureIdRef = useRef(0)
  // Settings open from the idle state only (the cog beside the button
  // that starts a stream, or the error modal once a failed capture has
  // returned to idle), so closing them has nothing to resume
  const [showSourceSettings, setShowSourceSettings] = useState(false)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [sources, setSources] = useState<CustomDesktopCapturerSource[]>([])
  const [source, setSource] = useState<null | Source>(sourceRef.current)
  const [deviceDropdownOpened, setDeviceDropdownOpened] = useState(false)
  const [sourceDropdownOpened, setSourceDropdownOpened] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<null | ErrorState<
    | "components.scanner.pleaseAllowCameraAccess"
    | "components.scanner.pleaseConnectCamera"
    | "components.scanner.cameraDoesNotMeetMinimumRequirementOf720p"
    | "components.scanner.pleaseAllowScreenRecording"
    | "components.scanner.couldNotRunScanner"
  >>(null)
  const [isUsingCamera, setIsUsingCamera] = useState(false)
  const [isStreaming, setIsStreaming] = useState(false)
  const [imageDataUrl, setImageDataUrl] = useState<null | string>(null)
  const {
    handleCode,
    autoBeep = true,
    autoStart = false,
    autoStop = true,
    dropzone = false,
    stopOnEscape = false,
  } = props

  const updateSource = useCallback((newSource: null | Source) => {
    sourceRef.current = newSource
    setSource(newSource)
  }, [])

  const stop = useCallback(() => {
    setIsStreaming(false)
    pausedRef.current = false
    setIsPaused(false)
    // A capture still awaiting its stream (the permission prompt can hold
    // it for seconds) must not attach it once stopped — see capture()
    captureIdRef.current++
    if (mediaStreamRef.current !== null) {
      for (const track of mediaStreamRef.current.getTracks()) {
        if (track.readyState === "live") {
          track.stop()
        }
      }
      mediaStreamRef.current = null
    }
    if (videoRef.current !== null) {
      videoRef.current.srcObject = null
    }
  }, [])

  const compute = useCallback(
    async (imageData?: ImageData, isUsingDropzone = false) => {
      if (imageData === undefined && pausedRef.current === true) {
        return
      }
      // Lowered however the frame ends — left up by a decoder that
      // throws, no frame would be looked at again (see the camera loop)
      computingRef.current = true
      try {
        let canvas: null | HTMLCanvasElement = null
        if (imageData === undefined && videoRef.current !== null) {
          if (
            videoRef.current.videoWidth === 0 ||
            videoRef.current.videoHeight === 0
          ) {
            // Wait for video to be ready
            return
          }
          canvas = document.createElement("canvas")
          canvas.width = videoRef.current.videoWidth
          canvas.height = videoRef.current.videoHeight
          const canvas2d = canvas.getContext("2d")
          if (canvas2d === null) {
            throw new Error("Could not get canvas context")
          }
          const ratio = canvas.width / canvas.height
          let height: number, width: number
          if (ratio > 1) {
            height = canvas.height
            width = height * ratio
            if (width > canvas.width) {
              width = canvas.width
              height = width / ratio
            }
          } else {
            width = canvas.width
            height = width / ratio
            if (height > canvas.height) {
              height = canvas.height
              width = height * ratio
            }
          }
          const x = -(width - canvas.width) / 2
          const y = -(height - canvas.height) / 2
          canvas2d.drawImage(videoRef.current, x, y, width, height)
          imageData = canvas2d.getImageData(x, y, width, height)
        } else if (imageData !== undefined) {
          canvas = document.createElement("canvas")
          canvas.width = imageData.width
          canvas.height = imageData.height
          const canvas2d = canvas.getContext("2d")
          if (canvas2d === null) {
            throw new Error("Could not get canvas context")
          }
          canvas2d.putImageData(imageData, 0, 0)
        }
        if (imageData === undefined) {
          // Wait for image data
          return
        }
        // No QR code found: a camera goes on scanning
        const code = await decodeQrCode(imageData)
        if (isUsingDropzone === false) {
          // A code still in sight is not handed over again (see
          // lastSeenRef) — a file dropped or chosen is, every time
          const now = Date.now()
          const lastSeen = lastSeenRef.current
          if (lastSeen !== null && readingResumedRef.current === true) {
            lastSeen.at = now
          }
          readingResumedRef.current = false
          if (code !== null && code !== "") {
            const inSight =
              lastSeen !== null &&
              lastSeen.code === code &&
              now - lastSeen.at < outOfSightMs
            lastSeenRef.current = { at: now, code: code }
            if (inSight === true) {
              return
            }
          }
        }
        if (
          canvas !== null &&
          code !== null &&
          code !== "" &&
          (isUsingDropzone === true ||
            (videoRef.current !== null && mediaStreamRef.current !== null))
        ) {
          setImageDataUrl(canvas.toDataURL("image/jpeg", 100))
          const handled = handleCodeRef.current(code)
          if (handled === false && isUsingDropzone === true) {
            showRefusalNotification("components.scanner.fileNotABlock")
          }
          if (autoBeep === true) {
            void playConfirmationSound()
          }
          if (autoStop === true) {
            stop()
          }
        } else if (isUsingDropzone === true) {
          // A camera goes on looking when a frame holds no code — a file
          // dropped or chosen is all there is to look at, so it is
          // refused like one whose code is passed over
          showRefusalNotification("components.scanner.fileNotABlock")
        }
      } finally {
        computingRef.current = false
      }
    },
    [autoBeep, autoStop, stop]
  )

  const debouncedCompute = useDebounce(compute, 100)

  const updateDevices = useCallback(async (): Promise<MediaDeviceInfo[]> => {
    const enumerateDevices = await navigator.mediaDevices.enumerateDevices()
    const videoInputDevices: MediaDeviceInfo[] = []
    for (const enumerateDevice of enumerateDevices) {
      if (enumerateDevice.kind === "videoinput") {
        videoInputDevices.push(enumerateDevice)
      }
    }
    videoInputDevices.sort((a, b) => a.label.localeCompare(b.label))
    setDevices(videoInputDevices)
    return videoInputDevices
  }, [])

  const capture = useCallback(async () => {
    // Stopped while awaiting a device list or a stream (Escape, the
    // cancel of the modal around the scanner, an unmount) — nothing
    // awaited after that may reach the state or the video element
    const captureId = ++captureIdRef.current
    const cancelled = () => captureId !== captureIdRef.current
    try {
      setError(null)
      setIsLoading(true)
      const updatedDevices = await updateDevices()
      if (cancelled() === true) {
        setIsLoading(false)
        return
      }
      let currentSource = sourceRef.current
      if (currentSource === null) {
        if (updatedDevices[0] !== undefined) {
          currentSource = {
            id: updatedDevices[0].deviceId,
            type: "device",
          }
          updateSource(currentSource)
        }
      } else if (currentSource.type === "device") {
        const deviceExists = updatedDevices.some(
          (device) => device.deviceId === currentSource?.id
        )
        if (deviceExists === false) {
          window.api.invokeSync.unsetConfig("scannerDevice")
          if (updatedDevices[0] !== undefined) {
            currentSource = {
              id: updatedDevices[0].deviceId,
              type: "device",
            }
            updateSource(currentSource)
          } else {
            currentSource = null
            updateSource(null)
          }
        }
      }
      if (currentSource === null) {
        throw new NoDeviceError("No device available")
      }
      let constraints: MediaStreamConstraints
      if (currentSource.type === "device") {
        constraints = {
          audio: false,
          video: {
            deviceId: {
              exact: currentSource.id,
            },
            frameRate: { max: maxFrameRate },
            width: { min: minVideoWidth, max: maxVideoWidth },
            height: { min: minVideoHeight, max: maxVideoHeight },
          },
        }
      } else {
        constraints = {
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: "desktop",
              chromeMediaSourceId: currentSource.id,
              maxFrameRate: maxFrameRate,
            },
          } as MediaTrackConstraints,
        }
      }
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      if (cancelled() === true) {
        // The stream arrived for a capture nobody wants — release the
        // device rather than leave its light on behind the idle button
        for (const track of stream.getTracks()) {
          track.stop()
        }
        setIsLoading(false)
        return
      }
      mediaStreamRef.current = stream
      setIsLoading(false)
      if (videoRef.current !== null) {
        const metadataTimeout = setTimeout(() => {
          if (currentSource !== null && currentSource.type === "device") {
            setError({
              message: "components.scanner.pleaseAllowCameraAccess",
            })
            // Back to idle, so closing the error (which opens the source
            // settings) and cancelling those returns to the idle state,
            // with the focus on the cog
            stop()
            setIsUsingCamera(false)
          }
        }, 1000)
        videoRef.current.srcObject = mediaStreamRef.current
        videoRef.current.onloadedmetadata = async () => {
          clearTimeout(metadataTimeout)
          await videoRef.current?.play()
        }
        videoRef.current.ontimeupdate = async () => {
          clearTimeout(metadataTimeout)
          if (computingRef.current === false && pausedRef.current === false) {
            await debouncedCompute()
          }
        }
      }
    } catch (captureError) {
      setIsLoading(false)
      if (cancelled() === true) {
        // A denied prompt after the user already gave up is not an error
        // worth a modal
        return
      }
      // A failed capture returns to idle (see the metadata timeout above)
      stop()
      setIsUsingCamera(false)
      if (
        captureError instanceof Error &&
        captureError.name === "NoDeviceError"
      ) {
        setError({ message: "components.scanner.pleaseConnectCamera" })
      } else if (
        sourceRef.current !== null &&
        sourceRef.current.type === "device" &&
        captureError instanceof Error &&
        captureError.name === "NotAllowedError"
      ) {
        setError({ message: "components.scanner.pleaseAllowCameraAccess" })
      } else if (
        sourceRef.current !== null &&
        sourceRef.current.type === "device" &&
        captureError instanceof Error &&
        captureError.name === "NotReadableError"
      ) {
        setError({ message: "components.scanner.pleaseConnectCamera" })
      } else if (
        sourceRef.current !== null &&
        sourceRef.current.type === "device" &&
        captureError instanceof Error &&
        captureError.name === "OverconstrainedError"
      ) {
        setError({
          message:
            "components.scanner.cameraDoesNotMeetMinimumRequirementOf720p",
        })
      } else if (
        sourceRef.current !== null &&
        sourceRef.current.type === "source" &&
        captureError instanceof Error &&
        captureError.name === "NotReadableError"
      ) {
        setError({ message: "components.scanner.pleaseAllowScreenRecording" })
      } else {
        setError({ message: "components.scanner.couldNotRunScanner" })
      }
    }
  }, [updateDevices, updateSource, stop, debouncedCompute])

  const start = useCallback(() => {
    if (
      mediaStreamRef.current === null ||
      mediaStreamRef.current.active === false
    ) {
      setIsUsingCamera(true)
      setIsStreaming(true)
      readingResumedRef.current = true
      void capture()
    } else if (pausedRef.current === true) {
      pausedRef.current = false
      setIsPaused(false)
      readingResumedRef.current = true
    }
  }, [capture])

  const pause = useCallback(() => {
    if (
      mediaStreamRef.current !== null &&
      mediaStreamRef.current.active === true
    ) {
      pausedRef.current = true
      setIsPaused(true)
    }
  }, [])

  // Selecting a device or source is an explicit intent to scan (unlike
  // merely closing settings) — persist it, close settings and start streaming
  const submitDevice = useCallback(
    (deviceId: string) => {
      updateSource({ id: deviceId, type: "device" })
      window.api.invokeSync.setConfig("scannerDevice", deviceId)
      window.api.invokeSync.unsetConfig("scannerSource")
      setShowSourceSettings(false)
      start()
    },
    [updateSource, start]
  )

  const submitSource = useCallback(
    (sourceId: string) => {
      updateSource({ id: sourceId, type: "source" })
      window.api.invokeSync.unsetConfig("scannerDevice")
      window.api.invokeSync.setConfig("scannerSource", sourceId)
      setShowSourceSettings(false)
      start()
    },
    [updateSource, start]
  )

  const updateSources = async (): Promise<CustomDesktopCapturerSource[]> => {
    const result = await window.api.invoke.getDesktopCapturerSources()
    if (result.success === false) {
      setError({ message: "components.scanner.pleaseAllowScreenRecording" })
      return []
    }
    const sortedSources = result.customDesktopCapturerSources.sort((a, b) =>
      a.label.localeCompare(b.label)
    )
    setSources(sortedSources)
    // On Linux, set source to selected window
    // See https://www.electronjs.org/docs/latest/api/desktop-capturer#caveats
    const sourceId = sortedSources[0]?.id
    if (
      window.api.platform === "linux" &&
      sourceId !== undefined &&
      sourceId !== ""
    ) {
      submitSource(sourceId)
    }
    return sortedSources
  }

  const beep = useCallback(() => {
    void playConfirmationSound()
  }, [])

  const clear = useCallback(() => {
    setImageDataUrl(null)
  }, [])

  const getIsUsingCamera = useCallback(() => {
    return isUsingCamera
  }, [isUsingCamera])

  // Back to the idle state — a scan stopped by the user, not one
  // paused for a capture, so the camera is no longer in use, and a
  // scan started afterwards is a new one: the code last seen is handed
  // over again, in sight or not
  const cancel = useCallback(() => {
    stop()
    setIsUsingCamera(false)
    lastSeenRef.current = null
  }, [stop])

  // The keyboard’s way to what is otherwise dropped on the scanner: a
  // block saved as a file, chosen with the system’s dialog, read by the
  // main process (see src/handlers/chooseFiles.ts) and decoded here
  // like a dropped one. Offered by the host’s badge (see
  // src/main/components/ChooseHint.tsx)
  const chooseFile = useCallback(async () => {
    try {
      const chosenFile = await window.api.invoke.chooseBlockFile()
      if (chosenFile === null) {
        return
      }
      if (chosenFile.data === null) {
        showRefusalNotification("components.scanner.fileNotABlock")
        return
      }
      setIsUsingCamera(false)
      const imageData = await fileToImageData(
        new File([new Uint8Array(chosenFile.data)], chosenFile.name, {
          type: chosenFile.type,
        })
      )
      await compute(imageData, true)
    } catch {
      showRefusalNotification("components.scanner.couldNotHandleFile")
    }
  }, [compute])

  useImperativeHandle(
    ref,
    () => ({
      beep: beep,
      cancel: cancel,
      chooseFile: chooseFile,
      clear: clear,
      pause: pause,
      start: start,
      stop: stop,
      isUsingCamera: getIsUsingCamera,
    }),
    [beep, cancel, chooseFile, clear, pause, start, stop, getIsUsingCamera]
  )

  useEffect(() => {
    handleCodeRef.current = handleCode
  }, [handleCode])

  useEffect(() => {
    if (autoStart === true) {
      start()
    }
  }, [autoStart, start])

  // Escape cancels the scan — the stream stops and the idle state (the
  // button that starts it) returns. Only while streaming, and never a
  // press that is for a modal showing over the scan (see
  // src/main/utilities/escape.ts). Nor while the scan is paused: what
  // was scanned is being seen to, and the badge that offers to stop it
  // is not showing
  useEscape(
    stopOnEscape === true && isStreaming === true && isPaused === false,
    cancel
  )

  useEffect(() => {
    return () => {
      stop()
    }
  }, [stop])

  // The state before a stream starts — the button that starts it, with
  // the source settings cog beside it. A source is chosen before
  // streaming: changing it mid-stream is Escape (back to idle), then the
  // cog
  const isIdle =
    autoStart === false &&
    isLoading === false &&
    isStreaming === false &&
    isUsingCamera === false &&
    imageDataUrl === null

  // Focus follows what the scanner shows, as the control that had it is
  // gone each time (see src/main/utilities/focus.ts): the source
  // settings take it when they open (on the device select, marked,
  // while no source is chosen, and on their container once one is, as
  // nothing is then left to fill in), the cog that opened them takes it
  // back when they are cancelled (back to where it was, like a modal
  // that is cancelled — cancelling names it), and the start button,
  // marked, takes it when a scan is stopped. Not as the scanner first
  // shows: that is for the view or modal holding it to decide
  const sourceSettingsButtonRef = useRef<HTMLButtonElement>(null)
  const settingsFocusReturn = useFocusReturnTarget()
  const shown =
    showSourceSettings === true ? "settings" : isIdle === true ? "idle" : "busy"
  const contentRef = useFocusOnShow<HTMLDivElement>(
    shown,
    false,
    settingsFocusReturn
  )

  // Both ways of cancelling the source settings: their button, and
  // Escape in the full view, the way it closes the front modal — unless
  // a modal shows over them, or a select is open and takes the key to
  // close its dropdown (see src/main/utilities/escape.ts)
  const cancelSettings = () => {
    settingsFocusReturn.set(sourceSettingsButtonRef)
    setShowSourceSettings(false)
  }
  // An error of the camera or the screen recording leads to the source
  // settings, where another source is chosen — a file dropped or chosen
  // and refused has nothing to do with them, and is said in a
  // notification instead (see
  // src/main/utilities/refusalNotification.ts)
  const closeError = () => {
    if (error !== null) {
      setShowSourceSettings(true)
    }
    setError(null)
  }
  useEscape(
    stopOnEscape === true && showSourceSettings === true,
    cancelSettings
  )

  if (showSourceSettings === true) {
    const deviceData: ComboboxItem[] = []
    for (const device of devices) {
      deviceData.push({ label: device.label, value: device.deviceId })
    }
    interface CustomComboboxItem extends ComboboxItem {
      thumbnailDataUrl: string
    }
    const sourceData: CustomComboboxItem[] = []
    for (const sourceItem of sources) {
      sourceData.push({
        label: sourceItem.label,
        thumbnailDataUrl: sourceItem.thumbnailDataUrl,
        value: sourceItem.id,
      })
    }
    return (
      <Fragment>
        <Container ref={contentRef} tabIndex={-1}>
          {/* Laid out like every other form. The scanner’s container
              fills its parent edge to edge, the parent’s padding
              included (it is positioned, as the camera view must reach
              the window’s edges), so the frame’s inset is given here —
              the selects then span the width every view’s content does
              (see src/main/components/Frame.tsx). The width is set
              explicitly, as the container centers its children and
              would otherwise shrink the selects to their own width */}
          <Box px={framePadding} w="100%">
            <Select
              comboboxProps={{ keepMounted: false }}
              data={deviceData}
              // Where to start while no source is chosen, as the scanner
              // cannot start without one. Neither select is required on
              // its own (they are alternatives), so the rule cannot tell
              // — and the mark reads the source, not what the select
              // shows, which is nothing until the device list is loaded
              data-autofocus={source === null ? true : undefined}
              dropdownOpened={deviceDropdownOpened}
              label={t("components.scanner.device")}
              leftSection={<IconVideo size={16} />}
              maxDropdownHeight={240}
              onDropdownClose={() => setDeviceDropdownOpened(false)}
              onDropdownOpen={async () => {
                await updateDevices()
                setDeviceDropdownOpened(true)
              }}
              // onOptionSubmit rather than onChange — onChange does not
              // fire when the clicked option is already selected, and
              // clicking the current device must still close settings and
              // start streaming
              onOptionSubmit={submitDevice}
              placeholder={`${t("components.scanner.selectDevice")}…`}
              value={
                source !== null && source.type === "device" ? source.id : null
              }
            />
            <Space h="lg" />
            <Select
              comboboxProps={{ keepMounted: false }}
              data={sourceData}
              dropdownOpened={sourceDropdownOpened}
              label={t("components.scanner.source")}
              leftSection={<IconDeviceDesktop size={16} />}
              maxDropdownHeight={240}
              onDropdownClose={() => setSourceDropdownOpened(false)}
              onDropdownOpen={async () => {
                await updateSources()
                // On Linux, source is selected automatically
                if (window.api.platform !== "linux") {
                  setSourceDropdownOpened(true)
                }
              }}
              // onOptionSubmit rather than onChange — onChange does not
              // fire when the clicked option is already selected, and
              // clicking the current source must still close settings and
              // start streaming
              onOptionSubmit={submitSource}
              placeholder={`${t("components.scanner.selectSource")}…`}
              renderOption={({ option }) => (
                <Group wrap="nowrap">
                  <Avatar
                    src={(option as CustomComboboxItem).thumbnailDataUrl}
                  />
                  <Text>{option.label}</Text>
                </Group>
              )}
              value={
                source !== null && source.type === "source" ? source.id : null
              }
            />
            <Space h="xl" />
            <Button
              fullWidth
              onClick={cancelSettings}
              size="sm"
              variant="default"
            >
              {t("common.cancel")}
            </Button>
          </Box>
        </Container>
        <ErrorModal error={error} onClose={closeError} />
      </Fragment>
    )
  } else {
    return (
      // An element for the focus to look into, which lays nothing out
      // of its own — what it holds is placed against the scanner’s
      // parent, as before
      <div ref={contentRef} style={{ display: "contents" }}>
        <Dropzone
          accept={["application/pdf", "image/jpeg"]}
          // Not while a scan is under way — the camera has the scanner
          // then, and the hint shown offers to stop it only
          active={dropzone === true && isStreaming === false}
          filesOnly
          maxFiles={1}
          maxSize={1 * 1024 ** 2} // 1 MB
          // Everything dropped, with what the limits above turned away
          // — counted here, as several files are turned away for their
          // number only when each passes the other limits. None of
          // several is looked into, so they are only said to be too
          // many, and one turned away is not a block as the app saves
          // them
          onDropAny={async (files, fileRejections) => {
            if (files.length + fileRejections.length > 1) {
              showRefusalNotification("components.scanner.dropOneFileAtATime")
              return
            }
            const file = files[0]
            if (file === undefined) {
              showRefusalNotification("components.scanner.fileNotABlock")
              return
            }
            try {
              setIsUsingCamera(false)
              const imageData = await fileToImageData(file)
              await compute(imageData, true)
            } catch {
              showRefusalNotification("components.scanner.couldNotHandleFile")
            }
          }}
        />
        <Video ref={videoRef} />
        {isLoading === true ? (
          <Loading dialog="components.scanner.loading" visible={isLoading} />
        ) : null}
        {isIdle === true ? (
          <Fragment>
            <CenterContainer>
              {/* The source settings cog beside the action it configures,
                  opening the settings view at once rather than a menu */}
              <Group gap="xs" wrap="nowrap">
                <Button
                  data-autofocus
                  onClick={start}
                  size="sm"
                  variant="default"
                >
                  {/* Named for what it starts: a scan, as the host’s
                      badge calls it, with what the scanner is set to
                      scan with — a camera until a source is chosen —
                      so that it says whether a camera turns on. What
                      stops it is named the same way (see the host’s
                      streaming badge) */}
                  {source !== null && source.type === "source"
                    ? t("components.scanner.scanUsingScreenRecording")
                    : t("components.scanner.scanUsingCamera")}
                </Button>
                <ActionIcon
                  aria-label={t("components.scanner.sourceSettings")}
                  onClick={() => {
                    setShowSourceSettings(true)
                  }}
                  ref={sourceSettingsButtonRef}
                  size="input-sm"
                  variant="default"
                >
                  <IconSettings size={18} />
                </ActionIcon>
              </Group>
            </CenterContainer>
          </Fragment>
        ) : null}
        {isLoading === false && isStreaming === true && isPaused === false ? (
          <Fragment>
            <GuideContainer>
              <Guide />
            </GuideContainer>
          </Fragment>
        ) : null}
        {/* The image taken shows once the scan is stopped, and over the
            video while it is paused — the camera stays open under it */}
        {isLoading === false &&
        (isStreaming === false || isPaused === true) &&
        imageDataUrl !== null ? (
          <Image src={imageDataUrl} />
        ) : null}
        {/* The badge retires once a code is captured, like the other
          discovery hints — a capture always sets imageDataUrl (camera and
          dropzone alike) and clear() resets it, so the next-block badge
          reappears when a blockset restart clears the scanner. While
          streaming, the streaming badge (which can offer to stop) takes
          over when given */}
        {props.badge !== undefined &&
        props.badge !== null &&
        error === null &&
        imageDataUrl === null ? (
          <ActionBadge color="dark">
            {isStreaming === true && props.streamingBadge !== undefined
              ? props.streamingBadge(source?.type ?? "device")
              : props.badge}
          </ActionBadge>
        ) : null}
        <ErrorModal error={error} onClose={closeError} />
      </div>
    )
  }
})

Scanner.displayName = "Scanner"

export default Scanner

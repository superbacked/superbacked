import { Global, css } from "@emotion/react"
import {
  ActionIcon,
  Autocomplete,
  Button,
  Input,
  MantineProvider,
  MantineTheme,
  PasswordInput,
  Select,
  Textarea,
  getSize,
} from "@mantine/core"
import { MantineEmotionProvider, emotionTransform } from "@mantine/emotion"
import { Notifications, notifications } from "@mantine/notifications"
import { Fragment, useEffect } from "react"
import { MemoryRouter, Route, Routes } from "react-router"

import { emotionCache } from "@/emotion-cache"
import { setLocale } from "@/src/i18n"
import About from "@/src/main/components/About"
import ClipboardQrCode from "@/src/main/components/ClipboardQrCode"
import ConcealedSecrets from "@/src/main/components/ConcealedSecrets"
import CopyWithoutClearingClipboard from "@/src/main/components/CopyWithoutClearingClipboard"
import Disclaimer from "@/src/main/components/Disclaimer"
import MenuEvents, {
  MenuEventsContextConsumer,
} from "@/src/main/components/MenuEvents"
import ModalLayers from "@/src/main/components/ModalLayers"
import Settings from "@/src/main/components/Settings"
import StartScreenButton from "@/src/main/components/StartScreenButton"
import TitleBar from "@/src/main/components/TitleBar"
import Views from "@/src/main/components/Views"
import { Api } from "@/src/main/preload"
import Create from "@/src/main/routes/Create"
import Duplicate from "@/src/main/routes/Duplicate"
import ProvisionYubiKey from "@/src/main/routes/ProvisionYubiKey"
import Restore from "@/src/main/routes/Restore"
import StartScreen from "@/src/main/routes/StartScreen"
import VerifyBlockIntegrity from "@/src/main/routes/VerifyBlockIntegrity"
import { watchCopies } from "@/src/main/utilities/clipboard"
import { watchHeldEnter } from "@/src/main/utilities/heldEnter"
import { layers } from "@/src/main/utilities/layers"
import {
  notificationAutoCloseMs,
  notificationHeight,
} from "@/src/main/utilities/notificationSlot"
import { watchSelections } from "@/src/main/utilities/primarySelection"
import { startScreenPath } from "@/src/main/utilities/routes"
import { verifyBlockIntegrityPath } from "@/src/shared/routes"

import "@fontsource/roboto-mono/latin-400.css"
import "@fontsource/roboto-mono/latin-700.css"
import "@mantine/core/styles.css"
import "@mantine/dropzone/styles.css"
import "@mantine/notifications/styles.css"

await setLocale(window.api.invokeSync.getLocale())

declare global {
  interface Window {
    api: Api
  }
}

const App = () => {
  useEffect(() => {
    const removeListener = window.api.events.systemLocaleChange((locale) => {
      notifications.clean()
      void setLocale(locale)
    })
    return () => {
      removeListener()
    }
  }, [])
  // Copies and cuts made by hand anywhere in the window are handled
  // like those of the copy buttons (see
  // src/main/utilities/clipboard.ts)
  useEffect(() => {
    return watchCopies()
  }, [])
  // Enter acts once per press anywhere in the window (see
  // src/main/utilities/heldEnter.ts)
  useEffect(() => {
    return watchHeldEnter()
  }, [])
  // Text selected in the window does not stay in the primary selection
  // (see src/main/utilities/primarySelection.ts)
  useEffect(() => {
    return watchSelections()
  }, [])
  return (
    <MantineEmotionProvider cache={emotionCache}>
      <MantineProvider
        cssVariablesResolver={() => ({
          variables: {
            "--sb-border": "rgba(255,255,255,0.07)",
            "--sb-overlay-shadow": "0 2px 4px rgba(0,0,0,0.25)",
            "--sb-gradient":
              "linear-gradient(135deg, var(--mantine-color-gradient-9) 0%, var(--mantine-color-gradient-0) 100%)",
            "--sb-input-height-xs": "32px",
            "--sb-input-height-sm": "40px",
            "--sb-input-height-md": "48px",
            "--sb-input-height-lg": "56px",
            "--sb-input-height-xl": "64px",
            "--sb-input-padding-y-xs": "6px",
            "--sb-input-padding-y-sm": "8px",
            "--sb-input-padding-y-md": "12px",
            "--sb-input-padding-y-lg": "16px",
            "--sb-input-padding-y-xl": "20px",
          },
          dark: {
            "--mantine-color-body": "var(--mantine-color-dark-9)",
            "--mantine-color-dark-filled-hover": "var(--mantine-color-dark-8)",
            // Primary text is set here, never as a color override on Text or
            // Title in theme.components — Highlight wraps content in a nested
            // Text whose override would clobber c="dimmed" on the parent.
            // Overrides that should match body text reference
            // var(--mantine-color-text); only gradient definitions and
            // deliberate accents reference the gradient stops directly.
            "--mantine-color-text": "var(--mantine-color-gradient-0)",
            // One red for everything red — Mantine draws field errors in
            // its error color and filled shapes such as progress bars in
            // its red fill (both red 8 in the dark scheme), and text
            // given c="red" in its red text color (red 4, close to the
            // peach body text). All three are red 6: lighter than
            // Mantine’s error red, for small text on the page and on
            // modals, and still plainly red beside the body text
            "--mantine-color-error": "var(--mantine-color-red-6)",
            "--mantine-color-red-filled": "var(--mantine-color-red-6)",
            "--mantine-color-red-text": "var(--mantine-color-red-6)",
          },
          light: {},
        })}
        forceColorScheme="dark"
        stylesTransform={emotionTransform}
        theme={{
          colors: {
            dark: [
              "#d5d7e0",
              "#b3b1c4",
              "#8d8aa8",
              "#6b678e",
              "#4d4f66",
              "#343149",
              "#2b2c3d",
              "#1a1829",
              "#151321",
              "#0f0e19",
            ],
            pink: [
              "#fafafa",
              "#faf4f9",
              "#fbedf7",
              "#fbe7f6",
              "#fbe0f5",
              "#fcdaf3",
              "#fcd3f2",
              "#fccdf1",
              "#fdc6ef",
              "#fdc0ee",
            ],
            gradient: [
              "#fbd6cd",
              "#fbd4d1",
              "#fbd1d4",
              "#fccfd8",
              "#fcccdc",
              "#fccadf",
              "#fcc7e3",
              "#fdc5e7",
              "#fdc2ea",
              "#fdc0ee",
            ],
          },
          components: {
            // A text field that suggests — sized like every input and
            // with the options of a select (see Select below), so it
            // sits among its siblings as one of them. Its dropdown is a
            // popover and takes the popover’s surface (see Popover
            // below)
            Autocomplete: Autocomplete.extend({
              vars: (_theme, props) => {
                const size = props.size ?? "sm"
                return {
                  wrapper: {
                    "--input-height": getSize(size, "sb-input-height"),
                    "--input-padding-y": getSize(size, "sb-input-padding-y"),
                    "--input-padding": getSize(size, "sb-input-padding-y"),
                    "--input-line-height": "var(--mantine-line-height)",
                  },
                }
              },
              styles: {
                option: {
                  color: "var(--mantine-color-text)",
                  borderRadius: "var(--mantine-radius-sm)",
                  "&[data-combobox-selected]": {
                    backgroundImage: "var(--sb-gradient)",
                    color: "var(--mantine-color-dark-9)",
                  },
                },
              },
            }),
            Combobox: {
              styles: {
                dropdown: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  borderColor: "var(--sb-border)",
                  borderWidth: 2,
                  boxShadow: "var(--sb-overlay-shadow)",
                },
                option: {
                  color: "var(--mantine-color-text)",
                  borderRadius: "var(--mantine-radius-sm)",
                  "&[data-combobox-selected]": {
                    backgroundImage: "var(--sb-gradient)",
                    color: "var(--mantine-color-dark-9)",
                  },
                },
              },
            },
            ActionIcon: ActionIcon.extend({
              // Targets `icon` selector directly because Mantine’s `color`
              // prop routes through --ai-color which is variant-dependent
              // and not consistently picked up by the SVG.
              styles: {
                root: {
                  // Mirrors the Button default variant, so icon buttons and
                  // buttons read as one family — the disabled state
                  // included
                  "&[data-variant='default']": {
                    backgroundColor: "var(--mantine-color-dark-7)",
                    borderColor: "var(--sb-border)",
                    borderWidth: 2,
                    color: "var(--mantine-color-text)",
                    "&:disabled:not([data-loading])": {
                      opacity: 0.5,
                    },
                  },
                },
                icon: {
                  color: "var(--mantine-color-text)",
                },
              },
              // The input sizes take the input heights (see the Input
              // theme entry below), so an icon button beside a button or
              // an input of the same size is level with it
              vars: (_theme, props) => {
                if (
                  typeof props.size === "string" &&
                  props.size.startsWith("input-")
                ) {
                  return {
                    root: {
                      "--ai-size": getSize(
                        props.size.slice("input-".length),
                        "sb-input-height"
                      ),
                    },
                  }
                }
                return { root: {} }
              },
            }),
            Anchor: {
              // A link in running text draws its focus ring with the
              // rounded corners every other control’s has — an outline
              // follows the radius of what it surrounds, and a link has
              // none of its own
              styles: {
                root: {
                  borderRadius: "var(--mantine-radius-sm)",
                },
              },
            },
            CloseButton: {
              // Round like the corner button and the scanner’s floating
              // controls, so every top-right control shares one shape —
              // visible on hover and focus only, as the button has no
              // background at rest. Reaches modal
              // headers, notifications and the file list alike
              defaultProps: {
                radius: "xl",
              },
              styles: {
                root: {
                  color: "var(--mantine-color-text)",
                },
              },
            },
            ButtonGroup: {
              // Mantine’s adjacent-edge rule is calc(--button-border-width
              // / 2) per side, so 2px here yields a 2px visible separator
              // (matches our default-variant 2px outer border).
              styles: {
                group: {
                  "--button-border-width": "2px",
                },
              },
            },
            Button: Button.extend({
              defaultProps: {
                loaderProps: { color: "currentColor" },
              },
              // Buttons take the input heights of the same size (see the
              // Input theme entry below), so a size is a size for both —
              // an sm button is level with the sm input every form uses.
              // Icon buttons beside a button use the matching input size
              // (see ActionIcon above)
              vars: (_theme, props) => {
                const size = props.size ?? "sm"
                if (typeof size === "string" && size.includes("compact")) {
                  return { root: {} }
                }
                return {
                  root: {
                    "--button-height": getSize(size, "sb-input-height"),
                  },
                }
              },
              styles: (theme: MantineTheme) => ({
                root: {
                  "&[data-variant='default']": {
                    backgroundColor: "var(--mantine-color-dark-7)",
                    borderColor: "var(--sb-border)",
                    borderWidth: 2,
                    color: "var(--mantine-color-text)",
                    // The colors above outrank Mantine’s own disabled
                    // style, so the state is drawn here — dimmed like the
                    // gradient variants below. A loading button is
                    // disabled too but busy, not unavailable, so it keeps
                    // its strength
                    "&:disabled:not([data-loading])": {
                      opacity: 0.5,
                    },
                  },
                  "&[data-variant='signatureGradient']": {
                    background: "var(--sb-gradient)",
                    color: theme.colors.dark[9],
                    "&:disabled": {
                      background: "var(--sb-gradient)",
                      color: theme.colors.dark[9],
                      opacity: 0.5,
                    },
                  },
                  "&[data-variant='signatureTextGradient']": {
                    background: "transparent",
                    backgroundImage: "var(--sb-gradient)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                    backgroundClip: "text",
                    "&:disabled": {
                      opacity: 0.5,
                    },
                  },
                },
              }),
            }),
            Input: Input.extend({
              // Default props.size to "sm" because Mantine’s getSize() returns
              // undefined for undefined size — leaving --input-padding-y unset
              // and forcing CSS fallback to 0, which is why TextInput vs
              // PasswordInput visually diverged when no `size` was passed.
              // --input-placeholder-color is the only knob that reaches both
              // Input (.m_8fb7ebe7::placeholder) and PasswordInput’s inner
              // input (.m_f2d85dd2::placeholder).
              vars: (_theme, props) => {
                const size = props.size ?? "sm"
                return {
                  wrapper: {
                    "--input-height": getSize(size, "sb-input-height"),
                    "--input-padding-y": getSize(size, "sb-input-padding-y"),
                    "--input-padding": getSize(size, "sb-input-padding-y"),
                    "--input-line-height": "var(--mantine-line-height)",
                    "--input-placeholder-color": "var(--mantine-color-dark-4)",
                    "--input-section-color": "var(--mantine-color-dark-4)",
                    "--input-bd": "var(--sb-border)",
                  },
                }
              },
              styles: {
                input: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  borderWidth: 2,
                  color: "var(--mantine-color-text)",
                  caretColor: "var(--mantine-color-text)",
                  fontSize: "var(--input-fz, var(--mantine-font-size-sm))",
                },
              },
            }),
            PasswordInput: PasswordInput.extend({
              defaultProps: {
                visibilityToggleButtonProps: {
                  variant: "transparent",
                },
              },
              styles: (_theme, props) => {
                // Default props.size to "sm" so getSize() never returns
                // undefined — see the same comment on Input.extend above.
                // PasswordInput’s `vars` typing is restricted to --psi-*, so
                // we set the Input-level variables via `styles.wrapper`.
                // The inner input is `position: absolute; inset: 0` and has
                // no padding-block in its CSS module — apply vertical padding
                // there so it visually matches TextInput.
                const size = props.size ?? "sm"
                return {
                  wrapper: {
                    "--input-height": getSize(size, "sb-input-height"),
                    "--input-padding-y": getSize(size, "sb-input-padding-y"),
                    "--input-padding": getSize(size, "sb-input-padding-y"),
                    "--input-line-height": "var(--mantine-line-height)",
                    "--input-placeholder-color": "var(--mantine-color-dark-4)",
                  },
                  innerInput: {
                    paddingBlock: getSize(size, "sb-input-padding-y"),
                  },
                }
              },
            }),
            InputWrapper: {
              styles: {
                label: {
                  color: "var(--mantine-color-text)",
                  marginBottom: 8,
                },
              },
            },
            NumberInput: {
              // The increment and decrement controls keep a quiet
              // surface in every state — the app never brightens
              // hovered or pressed controls (same treatment as
              // SegmentedControl labels below)
              styles: {
                control: {
                  "&:hover": {
                    backgroundColor: "transparent",
                  },
                  "&:active": {
                    backgroundColor: "transparent",
                  },
                },
              },
            },
            Kbd: {
              // A key cap one surface step below the card it sits on, in
              // dimmed text — Mantine’s dark defaults (dark-6 surface,
              // dark-0 text) would make a shortcut hint the brightest
              // thing on the start screen
              styles: {
                root: {
                  backgroundColor: "var(--mantine-color-dark-8)",
                  borderColor: "var(--sb-border)",
                  color: "var(--mantine-color-dimmed)",
                },
              },
            },
            Modal: {
              defaultProps: {
                padding: "lg",
              },
              styles: {
                content: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                },
                // The header is sticky and opaque, so it paints over
                // anything reaching above the body — including the focus
                // ring (2px offset + 2px outline) of a control on the
                // body’s first line, as a body under a header has no top
                // padding. Four pixels move from the header’s bottom to
                // the body’s top, clearing the ring without changing the
                // distance between title and content (min-height drops
                // from Mantine’s 60px by the same amount, so headers it
                // governs shrink as well). Capped by the modal’s own
                // padding, so zero-padding modals (the scanner in
                // src/main/routes/Create.tsx) keep content flush
                header: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  minHeight: 56,
                  paddingBottom:
                    "calc(max(var(--mb-padding, var(--mantine-spacing-md)), 4px) - 4px)",
                },
                body: {
                  "&:not(:only-child)": {
                    paddingTop:
                      "min(var(--mb-padding, var(--mantine-spacing-md)), 4px)",
                  },
                },
                title: {
                  fontWeight: "bold",
                  backgroundImage: "var(--sb-gradient)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  backgroundClip: "text",
                },
                overlay: {
                  backdropFilter: "blur(4px)",
                },
              },
            },
            Notification: {
              styles: {
                // Toasts hug their message instead of stretching to the
                // container (whose width only caps wrapping — see
                // containerWidth below); auto left margin keeps them
                // pinned to the container’s right edge
                // As tall without a close button as with one, so the
                // hint badge beside them is centered on every one (see
                // src/main/components/ActionBadge.tsx)
                root: {
                  "&::before": { display: "none" },
                  marginLeft: "auto",
                  maxWidth: "100%",
                  minHeight: notificationHeight,
                  width: "fit-content",
                },
                title: {
                  color: "var(--mantine-color-text)",
                },
                // Neither the body nor the message clips, as Mantine’s
                // do: a message may hold a button (see
                // src/main/utilities/notificationWithButton.tsx), whose
                // focus ring reaches past it — same reason as the badge
                // that holds hints (see
                // src/main/components/ActionBadge.tsx). The toast’s own
                // padding leaves the ring room inside its edge
                body: {
                  overflow: "visible",
                },
                description: {
                  color: "var(--mantine-color-text)",
                  overflow: "visible",
                },
                closeButton: {
                  "&:hover": {
                    backgroundColor: "var(--mantine-color-dark-7)",
                  },
                },
              },
            },
            Popover: {
              styles: {
                dropdown: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  borderColor: "var(--sb-border)",
                  borderWidth: 2,
                  boxShadow: "var(--sb-overlay-shadow)",
                },
                arrow: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  borderColor: "var(--sb-border)",
                  borderWidth: 2,
                },
              },
            },
            SegmentedControl: {
              // Labels stay body-text colored in every state — the app
              // never dims resting labels nor brightens hovered ones, and
              // selection is carried by the indicator, so no dividers
              // are drawn between segments either
              defaultProps: {
                withItemsBorders: false,
              },
              styles: {
                // The track one step lighter than Mantine’s (dark 8) —
                // the surface buttons and inputs sit on, so the control
                // reads as one of them on the page
                root: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                },
                label: {
                  color: "var(--mantine-color-text)",
                  "--sc-label-color": "var(--mantine-color-text)",
                  "&:hover": {
                    color: "var(--mantine-color-text)",
                  },
                },
              },
            },
            Tooltip: {
              styles: {
                tooltip: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  boxShadow: "var(--sb-overlay-shadow)",
                  color: "var(--mantine-color-text)",
                },
              },
            },
            Select: Select.extend({
              vars: (_theme, props) => {
                const size = props.size ?? "sm"
                return {
                  wrapper: {
                    "--input-height": getSize(size, "sb-input-height"),
                    "--input-padding-y": getSize(size, "sb-input-padding-y"),
                    "--input-padding": getSize(size, "sb-input-padding-y"),
                    "--input-line-height": "var(--mantine-line-height)",
                  },
                }
              },
              styles: {
                option: {
                  color: "var(--mantine-color-text)",
                  borderRadius: "var(--mantine-radius-sm)",
                  "&[data-combobox-selected]": {
                    backgroundImage: "var(--sb-gradient)",
                    color: "var(--mantine-color-dark-9)",
                  },
                },
              },
            }),
            Switch: {
              styles: {
                label: {
                  color: "var(--mantine-color-text)",
                },
                // Off, the track takes the surface and the outline of
                // inputs and default buttons (Mantine’s is dark 5, two
                // steps lighter) — the outline is an inset shadow rather
                // than a border, so the track keeps its size and the
                // thumb its place. On and disabled keep Mantine’s colors
                track: {
                  "input:not(:checked):not(:disabled) + &": {
                    backgroundColor: "var(--mantine-color-dark-7)",
                    boxShadow: "inset 0 0 0 2px var(--sb-border)",
                  },
                },
              },
            },
            Text: {
              styles: {
                root: {
                  "&[data-variant='signatureGradient']": {
                    backgroundImage: "var(--sb-gradient)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                    backgroundClip: "text",
                  },
                },
              },
            },
            Title: {
              styles: {
                root: {
                  "&[data-variant='signatureGradient']": {
                    backgroundImage: "var(--sb-gradient)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                    backgroundClip: "text",
                  },
                },
              },
            },
            Textarea: Textarea.extend({
              vars: (_theme, props) => {
                const size = props.size ?? "sm"
                return {
                  wrapper: {
                    "--input-padding-y": getSize(size, "sb-input-padding-y"),
                    "--input-padding": getSize(size, "sb-input-padding-y"),
                    "--input-placeholder-color": "var(--mantine-color-dark-4)",
                    "--input-bd": "var(--sb-border)",
                  },
                }
              },
              styles: {
                input: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  borderWidth: 2,
                  color: "var(--mantine-color-text)",
                  caretColor: "var(--mantine-color-text)",
                },
              },
            }),
          },
          fontFamily: "'Roboto Mono', monospace",
          fontFamilyMonospace: "'Roboto Mono', monospace",
          headings: {
            fontFamily: "'Roboto Mono', monospace",
          },
          primaryColor: "pink",
        }}
      >
        <Global
          styles={css`
            html,
            body {
              background-color: var(--mantine-color-body);
            }
            body {
              user-select: none;
            }
            /* A field the app focused while the pointer is in use keeps
               its resting border — it takes the caret, and shows as
               focused once a key is pressed or it is clicked (see
               src/main/utilities/focus.ts). The second selector is for
               a field whose border is drawn by an element around its
               input. A field in error keeps the error’s border. The
               attribute alone decides, with no focus pseudo-class:
               Mantine’s focused border also comes from :focus-within,
               which keeps matching while the window is not the active
               one, when :focus does not */
            .mantine-Input-wrapper:not([data-error])
              .mantine-Input-input[data-quiet-focus],
            .mantine-Input-wrapper:not([data-error])
              .mantine-Input-input:has([data-quiet-focus]) {
              --input-bd: var(--sb-border);
            }
            /* Any other control the app focused that way — a button, a
               link — shows no outline until then. The browser decides
               on its own whether to draw one, and draws it after a drop
               or as the focus comes from a field */
            :is(button, a, [tabindex])[data-quiet-focus]:focus-visible {
              outline: none;
            }
            /* A select shows its choice in a field that is read, not
               typed in, and the browser selects the whole text of a
               field the Tab key brings the focus to — which would show
               the choice highlighted, like text about to be typed
               over. The selection stays and shows nothing */
            .mantine-Select-input[readonly]::selection {
              background-color: transparent;
              color: var(--mantine-color-text);
            }
            /* The sign a notification gives when something else is said
               in its place: it comes in again, from where Mantine
               brings a notification in (out of sight past its own
               width, at the right) to where it rests. Two of the same,
               as an animation starts again only when its name changes
               (see src/main/utilities/notificationSlot.ts) */
            @keyframes sb-notification-again-a {
              from {
                opacity: 0;
                transform: translateX(100%);
              }
            }
            @keyframes sb-notification-again-b {
              from {
                opacity: 0;
                transform: translateX(100%);
              }
            }
          `}
        />
        <TitleBar />
        <MemoryRouter>
          {/* Around the navigation guard, whose own modal is one of the
              modals that dismiss about and settings */}
          <ModalLayers>
            <MenuEvents>
              <MenuEventsContextConsumer>
                {(context) => {
                  return (
                    <Fragment>
                      <Views>
                        <Routes>
                          <Route
                            element={<StartScreen key={context.key} />}
                            path={startScreenPath}
                          />
                          <Route
                            element={<Create key={context.key} />}
                            path="/create"
                          />
                          <Route
                            element={<Restore key={context.key} />}
                            path="/restore"
                          />
                          <Route
                            element={<Duplicate key={context.key} />}
                            path="/duplicate"
                          />
                          <Route
                            element={<VerifyBlockIntegrity key={context.key} />}
                            path={verifyBlockIntegrityPath}
                          />
                          <Route
                            element={<ProvisionYubiKey key={context.key} />}
                            path="/provision-yubikey"
                          />
                        </Routes>
                        <StartScreenButton />
                      </Views>
                      <About />
                      <ClipboardQrCode />
                      <ConcealedSecrets />
                      <CopyWithoutClearingClipboard />
                      <Settings />
                    </Fragment>
                  )
                }}
              </MenuEventsContextConsumer>
            </MenuEvents>
          </ModalLayers>
        </MemoryRouter>
        <Disclaimer />
        {/* The width is a wrap ceiling, not a toast width — toasts fit
            their content (see the Notification theme entry), and 500
            keeps the clipboard-clearing message on one line in both
            locales. Layered above every modal (see
            src/main/utilities/layers.ts) — settings fires a saved toast
            while open */}
        <Notifications
          // The time a notification shows for, which the slots count
          // themselves (see src/main/utilities/notificationSlot.ts) —
          // given here as well, for one shown outside a slot
          autoClose={notificationAutoCloseMs}
          containerWidth={500}
          // The container is as wide as its width allows whatever it
          // holds, and a toast only as wide as its message — the rest
          // of it, beside a toast, shows nothing and lets the pointer
          // through to what is under it (the scanner’s badge and its
          // links, at the bottom of the window)
          styles={{
            notification: { pointerEvents: "auto" },
            root: { pointerEvents: "none" },
          }}
          zIndex={layers.notifications}
        />
      </MantineProvider>
    </MantineEmotionProvider>
  )
}

export default App

import { Global, css } from "@emotion/react"
import {
  ActionIcon,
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
import Disclaimer from "@/src/main/components/Disclaimer"
import MenuEvents, {
  MenuEventsContextConsumer,
} from "@/src/main/components/MenuEvents"
import NavigationMenu from "@/src/main/components/NavigationMenu"
import SelectionAsQrCode from "@/src/main/components/SelectionAsQrCode"
import Settings from "@/src/main/components/Settings"
import TitleBar from "@/src/main/components/TitleBar"
import { Api } from "@/src/main/preload"
import Create from "@/src/main/routes/Create"
import Duplicate from "@/src/main/routes/Duplicate"
import Home from "@/src/main/routes/Home"
import ProvisionYubiKey from "@/src/main/routes/ProvisionYubiKey"
import Restore from "@/src/main/routes/Restore"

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
  return (
    <MantineEmotionProvider cache={emotionCache}>
      <MantineProvider
        forceColorScheme="dark"
        stylesTransform={emotionTransform}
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
          },
          light: {},
        })}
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
                  // buttons read as one family
                  "&[data-variant='default']": {
                    backgroundColor: "var(--mantine-color-dark-7)",
                    borderColor: "var(--sb-border)",
                    borderWidth: 2,
                    color: "var(--mantine-color-text)",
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
            CloseButton: {
              // Round like the corner button and the scanner’s floating
              // controls, so every top-right dismiss or menu control
              // shares one shape — visible on hover and focus only, as
              // the button has no background at rest. Reaches modal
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
              // thing on the home view
              styles: {
                root: {
                  backgroundColor: "var(--mantine-color-dark-8)",
                  borderColor: "var(--sb-border)",
                  color: "var(--mantine-color-dimmed)",
                },
              },
            },
            Menu: {
              // Same surface as Popover and Combobox dropdowns — and the
              // same hover as Combobox options, whose dark-mode hover
              // (dark-7) disappears against the dark-7 dropdown
              styles: {
                dropdown: {
                  backgroundColor: "var(--mantine-color-dark-7)",
                  borderColor: "var(--sb-border)",
                  borderWidth: 2,
                  boxShadow: "var(--sb-overlay-shadow)",
                },
                item: {
                  color: "var(--mantine-color-text)",
                  borderRadius: "var(--mantine-radius-sm)",
                  "--menu-item-hover": "var(--mantine-color-dark-7)",
                },
                // The dropdown’s own border rather than dark-4, which
                // reads as a rule across the dark-7 surface
                divider: {
                  borderColor: "var(--sb-border)",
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
                root: {
                  "&::before": { display: "none" },
                  marginLeft: "auto",
                  maxWidth: "100%",
                  width: "fit-content",
                },
                title: {
                  color: "var(--mantine-color-text)",
                },
                description: {
                  color: "var(--mantine-color-text)",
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
              // selection is carried by the indicator
              styles: {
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
          `}
        />
        <TitleBar />
        <MemoryRouter>
          <MenuEvents>
            <MenuEventsContextConsumer>
              {(context) => {
                return (
                  <Fragment>
                    <Routes>
                      <Route path="/" element={<Home key={context.key} />} />
                      <Route
                        path="/create"
                        element={<Create key={context.key} />}
                      />
                      <Route
                        path="/restore"
                        element={<Restore key={context.key} />}
                      />
                      <Route
                        path="/duplicate"
                        element={<Duplicate key={context.key} />}
                      />
                      <Route
                        path="/provision-yubikey"
                        element={<ProvisionYubiKey key={context.key} />}
                      />
                    </Routes>
                    <NavigationMenu />
                    <SelectionAsQrCode />
                    <About />
                    <Settings />
                  </Fragment>
                )
              }}
            </MenuEventsContextConsumer>
          </MenuEvents>
        </MemoryRouter>
        <Disclaimer />
        {/* The width is a wrap ceiling, not a toast width — toasts fit
            their content (see the Notification theme entry), and 500
            keeps the clipboard-clearing message on one line in both
            locales. Layered above Settings (400), which fires a saved
            toast while open, and below Loading (500) and About (1000) */}
        <Notifications containerWidth={500} zIndex={450} />
      </MantineProvider>
    </MantineEmotionProvider>
  )
}

export default App

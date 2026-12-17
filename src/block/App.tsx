import { Global, css } from "@emotion/react"
import styled from "@emotion/styled"
import { MantineProvider } from "@mantine/core"
import { MantineEmotionProvider, emotionTransform } from "@mantine/emotion"
import { TFunction } from "i18next"
import { FunctionComponent, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { emotionCache } from "@/emotion-cache"
import QrCode from "@/src/block/components/QrCode"
import Logo from "@/src/block/logo.svg"
import { BlockApi } from "@/src/block/preload"
import { Data } from "@/src/handlers/create"
import { setLocale } from "@/src/i18n"
import pdfToJpeg from "@/src/shared/utilities/pdfToJpeg"
import "@fontsource/roboto-mono/latin-400.css"
import "@fontsource/roboto-mono/latin-700.css"
import "@mantine/core/styles.css"

await setLocale(window.blockApi.invokeSync.getLocale())

declare global {
  interface Window {
    blockApi: BlockApi
  }
}

// 4x6-inch block card, pinned to the top-left of its container: the page for
// the clean preview/save render, or the BlockFrame for the carrier print
// layout (which centers it on a larger sheet with trim marks).
const Card = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  width: 4in;
  height: 6in;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
  padding: 0.34in;
`

const Hash = styled.div`
  font-size: 0.15625in;
  font-weight: bold;
  text-align: center;
  margin-top: 0.5in;
  overflow-wrap: break-word;
`

const Recover = styled.div`
  position: absolute;
  top: 3in;
  right: 0.125in;
  font-size: 0.09375in;
  text-align: center;
  transform: translateY(-50%) rotate(180deg);
  writing-mode: vertical-rl;
`

const Disclaimer = styled.div`
  position: absolute;
  right: 2in;
  bottom: 0.125in;
  width: 2.5in;
  font-size: 0.09375in;
  font-weight: bold;
  text-align: center;
  transform: translateX(50%);
`

const LogoContainer = styled.div`
  position: absolute;
  right: 0.125in;
  bottom: 0.125in;
  width: 0.5in;
  height: 0.5in;
`

// Print layout: the page is sized to the 4x6 block plus its trim mark bleed
// (0.25in per side) — smaller than any imageable area — and scaled by the
// calibration factor so the printed block can be measured against true size.
const trimBleed = 0.25 // in, trim mark extent beyond the 4x6 block
const printPageWidth = 4 + 2 * trimBleed // in
const printPageHeight = 6 + 2 * trimBleed // in

const PrintPage = styled.div`
  position: relative;
`

// Media-sized page that centers the print block (with white margin around the
// trim marks) so the print lands centered on the sheet.
const MediaPage = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
`

const BlockFrame = styled.div`
  position: relative;
  width: 4in;
  height: 6in;
  overflow: visible;
`

// Trim mark geometry (matches Superbacked iOS): 0.25in marks, 5pt gap from
// the block corner, 0.5pt stroke.
const markLength = 0.25
const markGap = 5 / 72
const markStroke = 0.5 / 72

const TrimMarks: FunctionComponent = () => {
  const width = 4
  const height = 6
  const gap = markGap
  const mark = markLength
  const lines: [number, number, number, number][] = [
    // Top-left corner
    [-mark, 0, -gap, 0],
    [0, -mark, 0, -gap],
    // Top-right corner
    [width + gap, 0, width + mark, 0],
    [width, -mark, width, -gap],
    // Bottom-left corner
    [-mark, height, -gap, height],
    [0, height + gap, 0, height + mark],
    // Bottom-right corner
    [width + gap, height, width + mark, height],
    [width, height + gap, width, height + mark],
  ]
  return (
    <svg
      height="6in"
      style={{ position: "absolute", top: 0, left: 0, overflow: "visible" }}
      viewBox="0 0 4 6"
      width="4in"
    >
      {lines.map(([x1, y1, x2, y2]) => (
        <line
          key={`${x1},${y1},${x2},${y2}`}
          stroke="black"
          strokeWidth={markStroke}
          x1={x1}
          x2={x2}
          y1={y1}
          y2={y2}
        />
      ))}
    </svg>
  )
}

// The cut line: the block’s outline, dotted, drawn on the edge the trim
// marks point at and with their stroke — for cutting the block out using
// scissors, where the marks ask for a knife and a ruler. Each dot is a
// dash of no length with round ends, as wide as the stroke. The dots
// are 2pt apart, which divides the block’s sides (288pt and 432pt), so
// one lands on every corner
const cutLinePitch = 2 / 72

const CutLine: FunctionComponent = () => {
  return (
    <svg
      height="6in"
      style={{ position: "absolute", top: 0, left: 0, overflow: "visible" }}
      viewBox="0 0 4 6"
      width="4in"
    >
      <rect
        fill="none"
        height={6}
        stroke="black"
        strokeDasharray={`0 ${cutLinePitch}`}
        strokeLinecap="round"
        strokeWidth={markStroke}
        width={4}
        x={0}
        y={0}
      />
    </svg>
  )
}

// What to measure on the calibration block is the distance between the
// two vertical trim marks above it, which is the block’s width and what
// the scale is computed from (see trimMarkWidthMm in
// src/main/routes/Create.tsx). The marks stay the only reference: a
// caption sits between them, halfway up their length, with an arrow
// from each side of it toward the mark on that side — dashed and twice
// a mark’s stroke, so it is not taken for one, and stopping short of
// the mark by the gap that separates the marks of a corner
const measureArrowHead = 0.07 // in

const Measure = styled.div`
  position: absolute;
  top: ${-(markGap + markLength) / 2}in;
  left: ${markGap}in;
  width: ${4 - 2 * markGap}in;
  display: flex;
  align-items: center;
  gap: 0.06in;
  font-size: 0.09375in;
  font-weight: bold;
  line-height: 1;
  transform: translateY(-50%);
  white-space: nowrap;
`

const MeasureArrow: FunctionComponent<{ direction: "left" | "right" }> = ({
  direction,
}) => (
  <div
    style={{
      flex: 1,
      height: `${measureArrowHead}in`,
      position: "relative",
    }}
  >
    <div
      style={{
        borderTop: `${2 * markStroke}in dashed black`,
        // Up to the head’s base and no further — under the head the
        // line would show past its tip, being wider than the tip is
        left: direction === "left" ? `${measureArrowHead}in` : 0,
        position: "absolute",
        right: direction === "right" ? `${measureArrowHead}in` : 0,
        top: "50%",
        transform: "translateY(-50%)",
      }}
    />
    <svg
      height={`${measureArrowHead}in`}
      style={{
        position: "absolute",
        top: 0,
        ...(direction === "left" ? { left: 0 } : { right: 0 }),
      }}
      viewBox="0 0 1 1"
      width={`${measureArrowHead}in`}
    >
      <polygon
        fill="black"
        points={direction === "left" ? "0,0.5 1,0 1,1" : "1,0.5 0,0 0,1"}
      />
    </svg>
  </div>
)

// The calibration block’s QR code with a word across its middle, on
// white — it shows at a glance that this is no backup, and the code no
// longer scans, so nobody is asked for a passphrase nothing answers to.
// The code fills the block’s width as it does on any block, and what
// is cleared for the word follows its modules, so none is cut (see
// src/block/components/QrCode.tsx)
const qrCodeWidth = 4 - 2 * 0.34 // in, the block less its padding
const sampleFontSize = 0.28 // in
// Roboto Mono sets every character 0.6 of its size wide
const sampleCharacterWidth = 0.6 * sampleFontSize // in
const samplePadding = 0.08 // in, around the word

const sampleClear = (word: string): { height: number; width: number } => {
  return {
    height: (sampleFontSize + 2 * samplePadding) / qrCodeWidth,
    width:
      (word.length * sampleCharacterWidth + 2 * samplePadding) / qrCodeWidth,
  }
}

const SampleQrCode = styled.div`
  position: relative;
  align-self: stretch;
  & > svg {
    display: block;
    width: 100%;
  }
`

const SampleMark = styled.div`
  position: absolute;
  top: 50%;
  left: 50%;
  font-size: ${sampleFontSize}in;
  font-weight: bold;
  line-height: 1;
  transform: translate(-50%, -50%);
  white-space: nowrap;
`

// The calibration block is drawn like any block, its label saying what
// it is in the app’s language — the block is the same for everyone and
// carries none of its own. Two things set it apart: the word across its
// QR code, and what to measure pointed out above it
const BlockContent: FunctionComponent<{ data: Data; t: TFunction }> = ({
  data,
  t,
}) => {
  const label =
    data.calibration === true ? t("block.calibrationBlock") : data.label
  return (
    <>
      {data.calibration === true ? (
        <SampleQrCode>
          <QrCode
            clear={sampleClear(t("block.sample"))}
            ecc={data.ecc}
            value={data.payloadText}
          />
          <SampleMark>{t("block.sample")}</SampleMark>
        </SampleQrCode>
      ) : (
        <QrCode ecc={data.ecc} value={data.payloadText} />
      )}
      <Hash>
        {data.shortHash}
        {label !== undefined && label !== "" ? ` ${label}` : null}
      </Hash>
      {data.calibration === true ? (
        <Measure>
          <MeasureArrow direction="left" />
          {t("block.measureBetweenTheseTwoCutMarks")}
          <MeasureArrow direction="right" />
        </Measure>
      ) : null}
      {data.disableBranding !== true ? (
        <>
          <Disclaimer>{t("block.importantDocumentDoNotDiscard")}</Disclaimer>
          <Recover>superbacked.com/recover</Recover>
          <LogoContainer>
            <Logo height="0.5in" width="0.5in" />
          </LogoContainer>
        </>
      ) : null}
    </>
  )
}

const App = () => {
  const { t } = useTranslation()
  const [data, setData] = useState<null | Data>(null)
  useEffect(() => {
    const dataChangeListener = window.blockApi.events.dataChange(setData)
    const pdfToJpegListener = window.blockApi.events.pdfToJpeg(
      async (pdfBuffer) => {
        const jpeg = await pdfToJpeg(pdfBuffer)
        return jpeg
      }
    )
    return () => {
      dataChangeListener()
      pdfToJpegListener()
    }
  }, [])
  useEffect(() => {
    if (data !== null) {
      void document.fonts.ready.then(() => {
        requestAnimationFrame(() => {
          window.blockApi.ready()
        })
      })
    }
  }, [data])
  if (data !== null) {
    const printScale = data.printScale
    const printMedia = data.printMedia
    // The block + trim marks, scaled by printScale and centered on the sheet.
    const printBlock = (
      <PrintPage
        style={{
          width: `${printPageWidth}in`,
          height: `${printPageHeight}in`,
          transform: `scale(${printScale ?? 1})`,
          transformOrigin: "center",
        }}
      >
        <BlockFrame
          style={{
            position: "absolute",
            top: `${trimBleed}in`,
            left: `${trimBleed}in`,
          }}
        >
          <Card>
            <BlockContent data={data} t={t} />
          </Card>
          {data.cutLine === true ? <CutLine /> : null}
          <TrimMarks />
        </BlockFrame>
      </PrintPage>
    )
    return (
      <MantineEmotionProvider cache={emotionCache}>
        <MantineProvider
          forceColorScheme="light"
          stylesTransform={emotionTransform}
          theme={{
            colors: {
              dark: [
                "#d5d7e0",
                "#acaebf",
                "#8c8fa3",
                "#666980",
                "#4d4f66",
                "#34354a",
                "#2b2c3d",
                "#1c1b24",
                "#1c1b24",
                "#1c1b24",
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
              html {
                @page {
                  size: ${
                    printMedia !== undefined
                      ? `${printMedia.width}in ${printMedia.height}in`
                      : "4in 6in"
                  };
                }
              }
              body {
                margin: 0;
                user-select: none;
              }
            `}
          />
          {printMedia !== undefined ? (
            <MediaPage
              style={{
                width: `${printMedia.width}in`,
                height: `${printMedia.height}in`,
              }}
            >
              {printBlock}
            </MediaPage>
          ) : (
            <Card>
              <BlockContent data={data} t={t} />
            </Card>
          )}
        </MantineProvider>
      </MantineEmotionProvider>
    )
  }
  return null
}

export default App

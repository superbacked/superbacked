import encodeQR, { ErrorCorrection } from "qr"
import { FunctionComponent, useMemo } from "react"

interface QrCodeProps {
  // Clears the middle of the code, for what is set over it — given as
  // fractions of the code’s width and grown to whole modules, so that
  // none is cut. A code cleared this way no longer scans
  clear?: { height: number; width: number }
  ecc: ErrorCorrection
  value: string
}

// The least odd count of modules that covers a fraction of the code — a
// code is an odd number of modules wide, so an odd count is what sits
// in its middle with its edges on module edges
const oddModules = (fraction: number, size: number): number => {
  const count = Math.min(Math.ceil(fraction * size), size)
  return count % 2 === 1 ? count : Math.min(count + 1, size)
}

const QrCode: FunctionComponent<QrCodeProps> = (props) => {
  const { path, size } = useMemo(() => {
    const raw = encodeQR(props.value, "raw", { ecc: props.ecc })
    const qrSize = raw.length
    let qrPath = ""
    for (let y = 0; y < qrSize; y++) {
      for (let x = 0; x < qrSize; x++) {
        if (raw[y]?.[x] === true) {
          qrPath += `M${x} ${y}h1v1h-1z`
        }
      }
    }
    return { path: qrPath, size: qrSize }
  }, [props.ecc, props.value])

  const clearWidth =
    props.clear === undefined ? 0 : oddModules(props.clear.width, size)
  const clearHeight =
    props.clear === undefined ? 0 : oddModules(props.clear.height, size)

  return (
    <svg viewBox={`0 0 ${size} ${size}`} xmlns="http://www.w3.org/2000/svg">
      <path d={path} fill="black" />
      {props.clear !== undefined ? (
        <rect
          fill="white"
          height={clearHeight}
          width={clearWidth}
          x={(size - clearWidth) / 2}
          y={(size - clearHeight) / 2}
        />
      ) : null}
    </svg>
  )
}

export default QrCode

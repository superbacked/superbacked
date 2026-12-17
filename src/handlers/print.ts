import { PaperSize } from "@/src/shared/types/print"
import { parsePrintJobId } from "@/src/shared/utilities/printJobId"
import {
  getSenderWebContents,
  getSenderWindow,
} from "@/src/utilities/ipc/handleContext"
import spawn from "@/src/utilities/spawn"
import { getMainWindow } from "@/src/windows"

export interface Printer {
  name: string
  displayName: string
  isDefault: boolean
}

export type PrinterStatus = "printing" | "standby"

export const getPrinters = async (): Promise<Printer[]> => {
  const window = getSenderWindow() ?? getMainWindow()
  if (window === null) {
    throw new Error("Could not get sender window")
  }
  const printers = await window.webContents.getPrintersAsync()

  // Known limit: lpstat answers with a sentence, in the system’s
  // language, and has no other form — it is read here by its English
  // wording. Where the sentence is translated (German is, French is
  // not), and where the default is an instance of a printer
  // (“NAME/instance”), no printer is taken for the default and none is
  // preselected. Asking for English works on Linux alone, as on macOS
  // the language comes from the system settings, and reading the name
  // by its place in the sentence would be a guess
  const { stdout } = await spawn("lpstat", ["-d"])
  const defaultPrinterName =
    stdout !== "no system default destination"
      ? stdout.replace("system default destination: ", "").trim()
      : null

  const sanitizedPrinters: Printer[] = []
  for (const printer of printers) {
    sanitizedPrinters.push({
      name: printer.name,
      displayName: printer.displayName,
      isDefault: printer.name === defaultPrinterName,
    })
  }
  return sanitizedPrinters
}

export const getDefaultPrinter = async (): Promise<null | Printer> => {
  const printers = await getPrinters()
  for (const printer of printers) {
    if (printer.isDefault === true) {
      return printer
    }
  }
  return null
}

export const getPrinterPageSizes = async (
  printer: string,
  timeout = 3000
): Promise<string> => {
  // Timeboxed — CUPS can block indefinitely resolving a queue whose
  // device is asleep or unreachable, which would otherwise leave the
  // print modal’s paper select disabled forever with no feedback. The
  // default stays short because the select is grayed while this runs:
  // healthy queues answer in milliseconds, and a cut-off slow one
  // degrades to the all-sizes fallback with print-time validation as
  // the safety net. A killed lpoptions yields no PageSize line, so the
  // timeout surfaces as the error below and callers fall back
  const { stdout } = await spawn("lpoptions", ["-p", printer, "-l"], {
    timeout,
  })
  const lines = stdout.split("\n")
  const pageSizeLine = lines.find((line) =>
    line.startsWith("PageSize/Media Size:")
  )
  if (pageSizeLine === undefined) {
    throw new Error("Could not determine printer page sizes")
  }
  return pageSizeLine.replace("PageSize/Media Size:", "").trim()
}

// For each paper size: the named CUPS page size, and the custom media fallback
// used when the printer supports custom sizes but not the named one.
const paperSizeMedia: Record<PaperSize, { named: string; custom: string }> = {
  letter: { named: "Letter", custom: "Custom.8.5x11in" },
  statement: { named: "Statement", custom: "Custom.5.5x8.5in" },
}

// Printer’s supported page sizes, with the default marker stripped
const getPageSizes = async (
  printer: string,
  timeout?: number
): Promise<string[]> => {
  return (await getPrinterPageSizes(printer, timeout))
    .split(/\s+/)
    .map((pageSize) => pageSize.replace(/^\*/, ""))
}

// Paper sizes the printer can produce, given its supported page sizes
export const getSupportedPaperSizes = async (
  printer: string
): Promise<PaperSize[]> => {
  const pageSizes = await getPageSizes(printer)
  const supportsCustomPageSize = pageSizes.includes("Custom.WIDTHxHEIGHT")
  return (Object.keys(paperSizeMedia) as PaperSize[]).filter(
    (paperSize) =>
      supportsCustomPageSize ||
      pageSizes.includes(paperSizeMedia[paperSize].named)
  )
}

// The jobs each window has queued and not yet seen through, by the id
// of its web contents — what the window can cancel (see cancelPrintJobs
// below). Kept here rather than handed to the window, so a window can
// only ever cancel what it queued itself, never another job on the
// printer
const queuedJobs = new Map<number, { jobId: string; printer: string }[]>()
const watchedSenders = new Set<number>()

/**
 * Print base64-encoded JPEG or PDF
 * @param printer printer name
 * @param data base64-encoded JPEG or PDF
 * @returns stdout
 */
export const print = async (
  printer: string,
  data: string,
  copies: number,
  paperSize: PaperSize = "letter",
  heavyweight = false
): Promise<string> => {
  const execaArguments: string[] = [
    "-d",
    printer,
    "-n",
    copies.toString(),
    "-o",
    "Duplex=None",
    "-o",
    "Quality=High",
  ]
  // Prefer the named page size, fall back to a custom size, else fail.
  // Print time gets a generous timeout: the user has already committed,
  // and a USB printer waking from sleep can take several seconds to
  // answer — the modal’s short default would misreport it as failed
  const pageSizes = await getPageSizes(printer, 15000)
  const { named, custom } = paperSizeMedia[paperSize]
  if (pageSizes.includes(named)) {
    execaArguments.push(...["-o", `media=${named}`])
  } else if (pageSizes.includes("Custom.WIDTHxHEIGHT")) {
    execaArguments.push(...["-o", `media=${custom}`])
  } else {
    throw new Error(`Printer does not support ${named} or custom page sizes`)
  }
  if (heavyweight) {
    // Heavy / synthetic stock (cardstock, TerraSlate, index cards)
    execaArguments.push(...["-o", "MediaType=stationery-heavyweight"])
  }
  // Read before the job is queued — the window may be gone by the time
  // it is
  const sender = getSenderWebContents()
  const { stdout } = await spawn("lp", execaArguments, {
    input: Buffer.from(data, "base64"),
  })
  const jobId = parsePrintJobId(printer, stdout)
  if (sender !== null && jobId !== null) {
    const jobs = queuedJobs.get(sender.id) ?? []
    jobs.push({ jobId: jobId, printer: printer })
    queuedJobs.set(sender.id, jobs)
    // Nothing is left to cancel once the window is gone — watched for
    // once per window, however many jobs it queues
    if (watchedSenders.has(sender.id) === false) {
      const senderId = sender.id
      watchedSenders.add(senderId)
      sender.once("destroyed", () => {
        queuedJobs.delete(senderId)
        watchedSenders.delete(senderId)
      })
    }
  }
  return stdout
}

export const getPrinterStatus = async (
  printer: string
): Promise<PrinterStatus> => {
  const { stdout } = await spawn("lpstat", ["-o", printer])
  if (stdout === "") {
    // The printer’s queue is empty, so the jobs the window queued on it
    // are through — none is left to cancel
    const sender = getSenderWebContents()
    if (sender !== null) {
      const jobs = (queuedJobs.get(sender.id) ?? []).filter((job) => {
        return job.printer !== printer
      })
      if (jobs.length === 0) {
        queuedJobs.delete(sender.id)
      } else {
        queuedJobs.set(sender.id, jobs)
      }
    }
    return "standby"
  } else {
    return "printing"
  }
}

/**
 * Cancel the jobs the window that invoked the handler has queued and
 * not yet seen through. A page the printer already holds still prints,
 * and one under way may come out in part — the queue is all that can be
 * called back
 */
export const cancelPrintJobs = async (): Promise<void> => {
  const sender = getSenderWebContents()
  if (sender === null) {
    return
  }
  const jobs = queuedJobs.get(sender.id) ?? []
  queuedJobs.delete(sender.id)
  for (const job of jobs) {
    // One at a time, as a job that is through by now fails the command
    // — which is no reason to leave the others queued
    await spawn("cancel", [job.jobId]).catch(() => {
      // Already printed, or already cancelled
    })
  }
}

/**
 * Find the id of the job a print was queued as in what `lp` answered
 * (“request id is Printer-42 (1 file(s))”) — by the printer’s name
 * rather than by the words around it, which follow the system’s
 * language
 * @param printer printer name the job was sent to
 * @param output what `lp` wrote to stdout
 * @returns job id (`Printer-42`), or `null` when none is named
 */
export const parsePrintJobId = (
  printer: string,
  output: string
): null | string => {
  const prefix = `${printer}-`
  let from = 0
  for (;;) {
    const start = output.indexOf(prefix, from)
    if (start === -1) {
      return null
    }
    const digits = /^\d+/.exec(output.slice(start + prefix.length))
    if (digits !== null) {
      return `${prefix}${digits[0]}`
    }
    from = start + prefix.length
  }
}

import assert from "assert"
import { suite, test } from "node:test"

import { parsePrintJobId } from "@/src/shared/utilities/printJobId"

suite("printJobId", () => {
  test("finds the job id in what lp answers", () => {
    assert.strictEqual(
      parsePrintJobId(
        "HP_LaserJet",
        "request id is HP_LaserJet-42 (1 file(s))"
      ),
      "HP_LaserJet-42"
    )
  })

  test("finds the job id whatever the system’s language", () => {
    assert.strictEqual(
      parsePrintJobId(
        "HP_LaserJet",
        "l’identifiant de requête est HP_LaserJet-7 (1 fichier(s))"
      ),
      "HP_LaserJet-7"
    )
  })

  test("skips the printer’s name where no number follows it", () => {
    // A printer whose name ends as another begins, and a name that
    // holds a hyphen of its own
    assert.strictEqual(
      parsePrintJobId("Office", "Office-Color queued as Office-12"),
      "Office-12"
    )
    assert.strictEqual(
      parsePrintJobId("Office-Color", "request id is Office-Color-3"),
      "Office-Color-3"
    )
  })

  test("finds none when no job is named", () => {
    assert.strictEqual(parsePrintJobId("HP_LaserJet", ""), null)
    assert.strictEqual(
      parsePrintJobId("HP_LaserJet", "request id is Other-42 (1 file(s))"),
      null
    )
  })
})

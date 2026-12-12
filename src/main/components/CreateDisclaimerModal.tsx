import { FunctionComponent } from "react"
import { useTranslation } from "react-i18next"

import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import { TranslationKey } from "@/src/shared/types/i18n"

interface CreateDisclaimerModalProps {
  // No secret holds text — each is there for its detached archive
  // alone, so the requirement reads for archives only (see
  // archiveOnlySecret in src/utilities/core/block.ts)
  archiveOnly?: boolean
  backupType: "singleBlock" | "2of3" | "3of5" | "4of7"
  detachedArchiveCount?: number
  // A blockset whose first secret takes no passphrase — the requirement
  // reads without one, and names the concealed secrets, which take
  // theirs (see deriveBlocksetWithNoPassphraseKey in
  // src/utilities/core/block.ts)
  noPassphrase?: boolean
  secretCount?: number
  // Number of blocks of a blockset, which its sentences name
  shares?: number
  // Number of blocks that restore a blockset, which its sentences name
  threshold?: number
  // 1-based positions of YubiKey-protected secrets, in creation order
  yubikeyProtectedPositions?: number[]
  opened: boolean
  onClose: () => void
  onConfirm: () => void
}

const CreateDisclaimerModal: FunctionComponent<CreateDisclaimerModalProps> = (
  props
) => {
  const { i18n, t } = useTranslation()

  const secretCount = props.secretCount ?? 1
  const detachedArchiveCount = props.detachedArchiveCount ?? 0
  const yubikeyProtectedPositions = props.yubikeyProtectedPositions ?? []
  const yubikeyProtectedCount = yubikeyProtectedPositions.length
  // One set of sentences for every blockset type — they take its
  // threshold and number of blocks
  const container =
    props.backupType === "singleBlock" ? "singleBlock" : "blockset"

  let descriptionKey: TranslationKey
  // Drives plural selection — the secret count everywhere, except the
  // mixed-protection sentences whose plural noun is the protected secrets
  let descriptionCount = secretCount
  // 1-based positions of the secrets a sentence singles out — those
  // protected by YubiKey, or the concealed secrets of a blockset with
  // no passphrase, which take theirs where the first secret takes none
  let positions = yubikeyProtectedPositions
  if (
    props.backupType !== "singleBlock" &&
    props.noPassphrase === true &&
    secretCount === 1
  ) {
    // One secret, so at most one archive — the secret, the secret and
    // its archive, or the archive alone
    if (props.archiveOnly === true) {
      descriptionKey =
        "components.createDisclaimerModal.noPassphraseArchiveOnlyDescription"
    } else if (detachedArchiveCount === 0) {
      descriptionKey =
        "components.createDisclaimerModal.noPassphraseDescription"
    } else {
      descriptionKey =
        "components.createDisclaimerModal.noPassphraseWithArchiveDescription"
    }
  } else if (
    props.backupType !== "singleBlock" &&
    props.noPassphrase === true
  ) {
    // Concealed secrets — every secret after the first — take
    // passphrases, named by position so that what the blocks alone
    // restore is not overstated. They are what the sentences count
    descriptionCount = secretCount - 1
    positions = Array.from({ length: secretCount - 1 }, (_, index) => {
      return index + 2
    })
    if (props.archiveOnly === true) {
      descriptionKey =
        "components.createDisclaimerModal.noPassphraseArchiveOnlyWithConcealedSecretsDescription"
    } else if (detachedArchiveCount === 0) {
      descriptionKey =
        "components.createDisclaimerModal.noPassphraseWithConcealedSecretsDescription"
    } else if (detachedArchiveCount === 1) {
      descriptionKey =
        "components.createDisclaimerModal.noPassphraseWithOneArchiveAndConcealedSecretsDescription"
    } else {
      descriptionKey =
        "components.createDisclaimerModal.noPassphraseWithMultipleArchivesAndConcealedSecretsDescription"
    }
  } else if (props.archiveOnly === true) {
    // Every secret has an archive and nothing else, so archives are
    // what the sentences count — the same three cases as below
    descriptionCount = detachedArchiveCount
    if (
      props.backupType === "singleBlock" &&
      yubikeyProtectedCount > 0 &&
      yubikeyProtectedCount === secretCount
    ) {
      descriptionKey =
        "components.createDisclaimerModal.singleBlockArchiveOnlyWithYubiKeyDescription"
    } else if (
      props.backupType === "singleBlock" &&
      yubikeyProtectedCount > 0
    ) {
      descriptionCount = yubikeyProtectedCount
      descriptionKey =
        "components.createDisclaimerModal.singleBlockArchiveOnlyWithSomeYubiKeyDescription"
    } else {
      descriptionKey = `components.createDisclaimerModal.${container}ArchiveOnlyDescription`
    }
  } else if (
    props.backupType === "singleBlock" &&
    yubikeyProtectedCount > 0 &&
    yubikeyProtectedCount === secretCount
  ) {
    // YubiKey protection applies to single blocks only — with every
    // secret protected, the requirement reads collectively
    if (detachedArchiveCount === 0) {
      descriptionKey =
        "components.createDisclaimerModal.singleBlockWithYubiKeyDescription"
    } else if (detachedArchiveCount === 1) {
      descriptionKey =
        "components.createDisclaimerModal.singleBlockWithOneArchiveAndYubiKeyDescription"
    } else {
      descriptionKey =
        "components.createDisclaimerModal.singleBlockWithMultipleArchivesAndYubiKeyDescription"
    }
  } else if (props.backupType === "singleBlock" && yubikeyProtectedCount > 0) {
    // Some secrets protected, others not — the YubiKey clause names the
    // protected secrets by position so the universal requirements are not
    // overstated
    descriptionCount = yubikeyProtectedCount
    if (detachedArchiveCount === 0) {
      descriptionKey =
        "components.createDisclaimerModal.singleBlockWithSomeYubiKeyDescription"
    } else if (detachedArchiveCount === 1) {
      descriptionKey =
        "components.createDisclaimerModal.singleBlockWithOneArchiveAndSomeYubiKeyDescription"
    } else {
      descriptionKey =
        "components.createDisclaimerModal.singleBlockWithMultipleArchivesAndSomeYubiKeyDescription"
    }
  } else if (detachedArchiveCount === 0) {
    descriptionKey = `components.createDisclaimerModal.${container}Description`
  } else if (detachedArchiveCount === 1) {
    descriptionKey = `components.createDisclaimerModal.${container}WithOneArchiveDescription`
  } else {
    descriptionKey = `components.createDisclaimerModal.${container}WithMultipleArchivesDescription`
  }

  // Asked like every question before an action (see
  // src/main/components/ConfirmationModal.tsx): what creating means,
  // and two answers
  return (
    <ConfirmationModal
      callToAction="confirm"
      confirmLabel={t("components.createDisclaimerModal.create")}
      description={t(descriptionKey, {
        count: descriptionCount,
        positions: new Intl.ListFormat(i18n.language, {
          type: "conjunction",
        }).format(positions.map(String)),
        shares: props.shares,
        threshold: props.threshold,
        totalCount: secretCount,
      })}
      layer="decision"
      onCancel={props.onClose}
      onConfirm={props.onConfirm}
      opened={props.opened}
      title={t(
        props.backupType === "singleBlock"
          ? "components.createDisclaimerModal.createBlock"
          : "components.createDisclaimerModal.createBlockset"
      )}
    />
  )
}

export default CreateDisclaimerModal

# Blockset technical documentation

## Abstract

This document specifies the design and implementation of blocksets. A blockset encrypts a secret using a random key called the Shamir key, then splits that key — never the secret — one share per block using Shamir Secret Sharing (via [sss](https://github.com/dsprenkels/sss-cli)): enough blocks rebuild the key and unlock the secret, any smaller number reveals nothing. Each block — carrying the whole encrypted secret and one share — is encrypted a second time using [fixed-size encryption](fixed-size-encryption.md), exactly like any other block (see the [block technical documentation](block.md)): two layers of encryption, so a blockset keeps every property of a block while adding threshold recovery. A blockset can also be created with no passphrase, which gives up some of those properties: the threshold alone protects its first secret. The source code ([src/utilities/core/blockset.ts](../../src/utilities/core/blockset.ts) and [src/utilities/crypto/shamir.ts](../../src/utilities/crypto/shamir.ts)) is the ground truth for this document.

## Introduction

Superbacked protects secrets too important to lose and too sensitive to share — critical credentials, signing keys and digital assets. Secrets are backed up — encrypted, offline, with succession planning built in — or never stored at all: derived on demand from a master passphrase and YubiKey.

Blocksets extend blocks with threshold recovery — because some secrets need to outlive you. A blockset — a set of blocks — splits recovery of a secret among the people you trust: no single person can recover secrets alone, but together the right group can recover what matters, even without you.

A blockset never splits the secret itself. The app creates a new random key — the Shamir key — encrypts the secret using it, and splits the key one share per block. Each block — carrying the whole encrypted secret and one share — is then encrypted again using fixed-size encryption, exactly like any other block (see the [block technical documentation](block.md)). Enough blocks — for example, any two of three — rebuild the key and unlock the secret, while any smaller number reveals nothing. Store the blocks in separate locations or hand them to separate people you trust — no single block, and no combination of blocks below the threshold, can be used to recover the secret.

A blockset can also be created with no passphrase. The threshold of blocks is then all that protects its first secret, which gives up part of what is described above and is not meant for high-stakes secrets (see [Blocksets with no passphrase](#blocksets-with-no-passphrase)).

## Terminology

- **Blockset**: a set of blocks that each carry, for every secret, the encrypted secret and one share — enabling threshold recovery.
- **Blockset with no passphrase**: a blockset whose first secret is restored without a passphrase — the threshold is that secret’s only protection (see [Blocksets with no passphrase](#blocksets-with-no-passphrase)). The app labels the option “No passphrase”.
- **Shamir key**: the random encryption key that seals a secret (each secret of a blockset has its own) — Shamir Secret Sharing splits this key, not the secret.
- **Shamir Secret Sharing**: a scheme that splits a secret into a chosen number of shares, such that any threshold of them reconstructs it and any fewer reveal nothing.
- **Share**: one of the parts the Shamir key is split into — any threshold of shares rebuilds the key, and any fewer — even one short of the threshold — reveal nothing about it.
- **Threshold**: the number of blocks required to reconstruct a secret (for example, 2 in a 2-of-3 blockset).

Block, secret, concealed secret and passphrase carry the same meaning as in the [block technical documentation](block.md).

## Overview

When you create a blockset, the app:

1. Encrypts each secret using a new random key — the Shamir key.
2. Splits the Shamir key into shares using Shamir Secret Sharing.
3. Assembles one block per share — each block carries, for every secret, the encrypted secret together with one share.
4. Encrypts and outputs each block exactly like a single block (see the [block technical documentation](block.md)).

The app offers three blockset subtypes — 2-of-3, 3-of-5 and 4-of-7 (threshold-of-blocks). A blockset takes at least two blocks to restore: creation rejects a threshold of one (see `validateBlockset` in [src/utilities/core/blockset.ts](../../src/utilities/core/blockset.ts)).

## Composition

Two layers of encryption wrap every secret in a blockset, applied one after the other:

1. **sss encrypts the secret and splits the key.** sss creates a new random key — the Shamir key — encrypts the secret using it and splits the key into shares, one per block.
2. **Fixed-size encryption seals every block.** Each block — carrying the encrypted secret and one share — is encrypted under a key that names what it holds, so restoration recognizes shares by which key authenticates, not by a plaintext marker. For a secret that takes a passphrase, it is the `blockset-key` HKDF domain key, derived from the passphrase exactly like a single block derives `block-key`. For the first secret of a [blockset with no passphrase](#blocksets-with-no-passphrase), it is a key derived from the block salt.

When a blockset holds several secrets, each block carries the encrypted secret and one share of every secret (see `encryptBlockset` in [src/utilities/core/blockset.ts](../../src/utilities/core/blockset.ts)).

Encrypting twice is what gives a blockset its guarantees. The single block and blockset backup types yield indistinguishable blocks: the outer layer always uses the same fixed-size encryption, so a blockset’s block looks like any other. And recovery is gated twice: a valid passphrase unlocks a block, and when the block belongs to a blockset, the secret stays sealed until enough blocks meet the threshold and rebuild the Shamir key — a requirement enforced by the encryption itself, not by policy. A [blockset with no passphrase](#blocksets-with-no-passphrase) gives up part of both: its first secret is gated by the threshold alone, and its blocks can be identified (see [Risks](#risks)). There is no separate linking metadata to protect — what binds the blocks of a blockset together is the shares themselves.

## Threshold recovery

Recovery peels the two layers in reverse order:

1. **Fixed-size encryption decrypts each block.** Each block is decrypted exactly as a single block (see [Restoration workflow](block.md#restoration-workflow) in the block technical documentation): the passphrase — or the key derived from the block salt, for a [blockset with no passphrase](#blocksets-with-no-passphrase) — yields the encrypted secret and one share rather than the secret itself. The share’s [version byte](#version-declaration) is validated before anything else.
2. **Enough shares rebuild the Shamir key.** The app collects shares block by block; once the threshold is met, the shares rebuild the Shamir key and the secret is decrypted. Below the threshold, reconstruction fails and you are prompted for the next block. A single block never yields the secret: restoration never combines fewer than two shares, whatever threshold a share was split for (see `restoreMessage` in [src/handlers/restore.ts](../../src/handlers/restore.ts)).

While a blockset is being restored, the app holds in memory the shares collected and, when the blockset takes one, the passphrase that decrypted them. They are released when the secret is restored, when the user stops restoring the blockset and when the view is left, the page reloads or the window closes (see `replaceSession` in [src/handlers/restore.ts](../../src/handlers/restore.ts)).

### Blocks of other blocksets

Every block of a blockset carries the same encrypted secret beside its share, and every other blockset another, as each draws a Shamir key of its own — even for the same secret. Restoration compares what each new share carries with the first one collected, so a block of another blockset is recognized before it is combined with anything (see `sharesBelongTogether` in [src/utilities/crypto/shamir.ts](../../src/utilities/crypto/shamir.ts)):

- Two kinds of block are not part of the blockset without any comparison: a block that does not decrypt the way the blockset’s blocks do (every block of a blockset decrypts using the same passphrase, or with none) and a block that holds a secret of its own, which is no share at all. A block that fails for another reason — the key derivation not completing, a YubiKey, a newer version — is reported as that failure and not as a block of another blockset (see `restoreBlock` in [src/handlers/restore.ts](../../src/handlers/restore.ts))
- A share of another secret of the same blockset carries another encrypted secret too, so it is not part of the restoration either
- Such a block changes nothing: nothing of it is shown or added to the blockset and the blockset being restored stays as it is, so a block scanned or dropped by mistake costs nothing (see `restoreMessage` in [src/handlers/restore.ts](../../src/handlers/restore.ts))
- The app says that the block is not part of the blockset and asks whether to unlock it. Unlocking it stops restoring the blockset, then restores the block like one scanned with nothing being restored — its passphrase is asked for, even when it is the blockset’s

### Tampering

A block carries nothing that tells whether it is one its owner created, and the comparison above tells an honest mix-up, not a forgery. Superbacked detects tampering only against the hashes of the blocks, saved when the blockset was created and kept apart from it (see [Integrity](block.md#integrity) in the block technical documentation). Without them, this is what someone who can replace or alter blocks can achieve:

- **A substitute secret**: two or more blocks replaced by blocks of a blockset of the attacker’s making restore that blockset’s secret when they are scanned first, whatever the threshold of the blockset they replace — the forged blockset’s threshold is its maker’s to choose, and the blocks left alone are never asked for. A custodian cannot tell the substitute from the secret, and the app does not say how many blocks a secret was restored from. This takes access to two blocks and no passphrase, whether or not the blockset they replace takes one: the forged blocks can be those of a [blockset with no passphrase](#blocksets-with-no-passphrase), as the first block scanned is tried without a passphrase before one is asked for. The one sign is that the app says “Blockset was created without passphrase — blocks alone restore secret.” where a passphrase was expected
- **A dispute over which block is genuine**: a single replaced block does not combine with the others, and which block is asked about depends on the order they are scanned in. Scanned after genuine blocks, it is the one that is not part of the blockset. Scanned first, the genuine ones are. Neither the app nor the custodians can tell which block was replaced
- **A restoration that never completes**: a block crafted to carry the encrypted secret of a blockset beside a share of its maker’s own passes the comparison, then never combines, as sss authenticates the secret it rebuilds. The app keeps asking for the next block and does not say which block is at fault. The forged share stays collected, so the way out is to stop restoring the blockset and scan its blocks again without the suspect one. Forging one takes the encrypted secret: any block of a blockset with no passphrase, or a block and its passphrase otherwise
- **A misleading prompt**: fixed-size encryption does not authenticate a block as a whole (see the [fixed-size encryption technical documentation](fixed-size-encryption.md#known-limitations)), so an entry sealed without a passphrase can be written into the padding of a block without knowing its passphrase. Restoration then says that the blockset was created without passphrase in place of asking for one, and the genuine secret is reached through “Enter passphrase”

Two things hold whatever is done to the blocks. Restoration never combines fewer than two blocks (see [Threshold recovery](#threshold-recovery)). And a secret is never altered or disclosed by tampering: it is restored whole from a threshold of its own blocks or not at all, as sss authenticates it. Tampering can deny a secret or put another in its place — detecting either takes a reference kept apart from the blocks.

The saved hashes are that reference. Each block has a hash of its own, which covers the whole block, so every case above shows as a block that does not match:

- **Before blocks are restored**, File → “Verify block integrity” compares blocks with the saved hashes with no passphrase, so whoever keeps a block can verify it alone
- **After a secret is restored**, “Verify integrity” compares the blocks it was restored from with the saved hashes and names the ones that are not verified — a substitute secret is restored from blocks that are not among them
- **When a restoration does not complete**, File → “Verify block integrity” gives the hash of each block in turn and tells the replaced or forged block from the genuine ones

One saved hash is enough to verify a secret, on one condition: the block it matches is among the blocks the secret was restored from. A block combines only with blocks of its own blockset, as their encrypted secrets are compared and sss authenticates the secret it rebuilds, so a secret restored from a block that matches is that blockset’s secret. A block verified apart from the restoration proves nothing of a secret restored from other blocks, as a substitute secret takes none of the genuine ones.

Whoever holds one hash — an attorney or a notary, with the hash of one block in a will — has two ways to use it:

- **After the secret is restored**, “Verify integrity” takes that one hash: the block it matches is verified and the others are not, as no hash was given for them — the app cannot tell that from a block that was altered, and says so. The verified block being among the blocks the secret was restored from is what makes the secret that blockset’s, whatever is said of the others
- **Before**, File → “Verify block integrity” verifies the block alone. It is then scanned first when the blockset is restored. A block that does not belong with it is said not to be part of the blockset, and the answer to give is “Cancel”: “Unlock” stops restoring the blockset and leaves the verified block out, so what is restored next is no longer bound to it

Saving the hash of every block lets every block used be verified, whatever the threshold.

Verification is the user’s to do: a secret is to be verified, from the blocks it was restored from, before it is relied on.

### Version declaration

Every share carries the blockset scheme version as its first byte, inside the block envelope: `[block scheme header][blockset version (1 byte)][share]`. The two versions live on independent axes, each declared at the top of the bytes its scheme owns — the [scheme header](../../src/utilities/crypto/schemeHeader.ts) names the block envelope and the byte names the composition, read only after a key that seals shares authenticates, so restoration already knows the type:

- A supported version reveals the share; an unsupported one reports that the blockset requires a newer version of Superbacked, never a wrong passphrase
- The byte costs one byte of block capacity per share (see `getBlockUsage` in [src/utilities/core/block.ts](../../src/utilities/core/block.ts))
- Version 1 is the [legacy prefix convention](legacy/blockset.md), which never wrote the byte
- A [blockset with no passphrase](#blocksets-with-no-passphrase) carries the same byte and the same share — the key that authenticates tells it apart, so it has no version of its own

## Key derivation

Each share’s key is derived exactly like a [block’s](block.md#key-derivation) — a memory-hard Argon2d stretch at the active [KDF profile](../../src/shared/kdfProfiles.ts) followed by the `blockset-key` HKDF domain key. The share of the first secret of a [blockset with no passphrase](#blocksets-with-no-passphrase) is the exception: its key is derived from the block salt, with no stretch.

### Paranoid mode

A blockset created under [Paranoid mode](../../src/shared/kdfProfiles.ts) derives every share’s key at the paranoid profile, exactly like a single block — and restoring its blocks requires the mode enabled. The first secret of a [blockset with no passphrase](#blocksets-with-no-passphrase) is unaffected, as its key is not stretched — it restores with the mode on or off.

### YubiKey second factor

The [YubiKey second factor](block.md#yubikey-second-factor) is supported for single blocks only, never blocksets — a blockset’s shares are meant to restore on any machine holding enough blocks, a property a hardware binding would defeat and creation rejects the combination outright (see `validateBlockset` in [src/utilities/core/blockset.ts](../../src/utilities/core/blockset.ts)).

## Blocksets with no passphrase

The first secret of a blockset with no passphrase takes none: in each block, its share is sealed using a key derived from the block salt alone, so there is nothing to stretch and nothing to remember.

```typescript
export const deriveBlocksetWithNoPassphraseKey = (salt: Buffer): Buffer => {
  return Buffer.from(
    hkdfSync("sha256", salt, "", "blockset-with-no-passphrase-key", 32)
  )
}
```

The salt travels in the block payload, so anyone holding a block can derive its key. The block is the same fixed-size block and the share carries the same [version byte](#version-declaration). Two rules bound the option:

- **Concealed secrets**: a blockset with no passphrase holds concealed secrets like any other — each takes its own passphrase, is sealed using the `blockset-key` HKDF domain key and keeps its plausible deniability. Only the first secret goes without a passphrase, as a concealed secret without one would not be concealed (see `encryptBlocksetWithNoPassphrase` in [src/utilities/core/blockset.ts](../../src/utilities/core/blockset.ts))
- **Blocksets only**: a single block always takes a passphrase — creation has no form of one without (see `encryptBlock` in [src/utilities/core/block.ts](../../src/utilities/core/block.ts))

### Risks

Every risk follows from the key being public:

- **The threshold is the only protection**: anyone holding a threshold of blocks restores the first secret, and no passphrase stands between a single block and its share
- **Copies are shares**: a photo, a scan or a saved JPG or PDF file of a block is as good as the block — copies a passphrase would have made useless
- **Creation gathers every block**: the blocks of a blockset are printed or saved from one computer, so a printer that keeps what it prints (its memory, spool or job history) or a filesystem that persists may hold copies of every block at once — a threshold and more, in one place. [Superbacked OS](superbacked-os-security.md) persists nothing to disk, which covers the filesystem and not the printer
- **Blocks can be identified**: trying the key tells whether a block belongs to a blockset with no passphrase — at no cost, as no stretch is involved. The rest of the block stays indistinguishable from random data
- **Blocks can be linked**: the blocks of one blockset carry the same encrypted secret, so anyone holding two of them can tell that they belong together
- **One block reveals the secret’s size**: every block carries the whole encrypted secret beside its share, so decrypting one block shows how long the secret is, though nothing of what it says — and with it, how much room the block has left for concealed secrets
- **Blocks prove nothing about their maker**: anyone can create blocks that are unlocked without a passphrase, where unlocking a block using a passphrase shows that whoever created it knew that passphrase
- **Blocksets that take a passphrase are exposed too**: the first block scanned is tried without a passphrase before one is asked for, so blocks created without a passphrase can stand in for the blocks of any blockset (see [Tampering](#tampering))
- **An archive is protected by the threshold alone**: the first secret is what restores an archive bound to it (see the [detached archive technical documentation](detached-archive.md))
- **Not for high-stakes secrets**: the app says so every time “No passphrase” is turned on

### Restoration

- When no blockset is being restored, the app tries a block against the key derived from its salt before it asks for a passphrase (see `decryptBlocksetBlockWithNoPassphrase` in [src/utilities/core/block.ts](../../src/utilities/core/block.ts)). A [legacy](legacy/blockset.md) block is never tried this way, as it predates blocksets with no passphrase
- A block that this key decrypts belongs to a blockset with no passphrase. The app says so and restores the block only once the user continues — the view asks, then calls the function that restores such a block (see `restoreBlocksetBlockWithNoPassphrase` in [src/handlers/restore.ts](../../src/handlers/restore.ts)). The next blocks of that blockset are restored without asking again
- While a blockset that takes a passphrase is being restored, each block is tried using that passphrase and never against this key (see `restoreBlock` in [src/handlers/restore.ts](../../src/handlers/restore.ts))
- A passphrase the user enters for a block is all that is tried on it. This is how concealed secrets are reached and why a wrong passphrase fails as one (see `decryptBlock` in [src/utilities/core/block.ts](../../src/utilities/core/block.ts))
- Versions of Superbacked that predate blocksets with no passphrase ask for a passphrase and report that the block could not be unlocked

## Creation workflow

With the app in create mode:

1. Select a blockset subtype (2-of-3, 3-of-5 or 4-of-7) and optionally enter a label.
2. Enter a secret and its passphrase — or turn on “No passphrase” and click “Use no passphrase” to create a [blockset with no passphrase](#blocksets-with-no-passphrase).
3. Optionally, enable concealed secrets under View → “Enable concealed secrets” and add them using the “Add secret” button — each with its own passphrase — up to three secrets in all, block capacity permitting.
4. Click “Create blockset”, then “Create” to confirm.
5. The app creates the shares, assembles one block per share and asks the user to print each block or save it as a JPG or PDF file.
6. Optionally, click “Show hashes…”, enter a label for each hash, then click “Save…” or “Show as QR code” to keep the hashes apart from the blocks (see [Integrity](block.md#integrity) in the block technical documentation).

## Restoration workflow

With the app in restore mode:

1. Scan, drag and drop or choose a block.
2. Enter a passphrase and click “Unlock” — when the app says “Blockset was created without passphrase — blocks alone restore secret.” (see [Blocksets with no passphrase](#blocksets-with-no-passphrase)), click “Continue” to restore the first secret or “Enter passphrase” to restore a concealed secret.
3. Scan, drag and drop or choose the next block each time the app prompts for one — when the app says “Block is not part of blockset — unlocking it stops restoring blockset.”, click “Cancel” to keep restoring the blockset or “Unlock” to stop and restore that block (see [Blocks of other blocksets](#blocks-of-other-blocksets)).
4. The app reconstructs the secret once the threshold is met and asks whether to copy or show it.
5. Optionally, click “Verify integrity” and drop, choose, scan or type the hashes saved when the blockset was created (see [Tampering](#tampering)).

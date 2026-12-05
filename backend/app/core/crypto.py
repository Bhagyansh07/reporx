"""AES-GCM helper for provider key material.

Provider keys are encrypted at rest (`provider_keys.key_ciphertext`) with a key
derived from `PROVIDER_KEY_SECRET`. The ciphertext format is
`RXK1 || nonce(12) || ciphertext`, and the plaintext key is never written to
logs, responses or the database in the clear.

No secret is hard-coded here. If `PROVIDER_KEY_SECRET` is unset, key storage is
reported as unavailable rather than falling back to a demo key (brain/10_SECURITY.md).
"""

from __future__ import annotations

import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b"RXK1"
NONCE_BYTES = 12
_AAD = b"reporx-provider-key-v1"


def derive_key(secret: str) -> bytes:
    """Derive a stable 32-byte AES key from the configured secret."""
    if not secret or not secret.strip():
        raise ValueError("provider key secret is empty")
    return hashlib.sha256(secret.encode("utf-8")).digest()


def encrypt_secret(plaintext: str, secret: str) -> bytes:
    if not plaintext or not plaintext.strip():
        raise ValueError("provider key is empty")
    key = derive_key(secret)
    nonce = os.urandom(NONCE_BYTES)
    ciphertext = AESGCM(key).encrypt(nonce, plaintext.encode("utf-8"), _AAD)
    return MAGIC + nonce + ciphertext


def decrypt_secret(blob: bytes, secret: str) -> str:
    if not blob or not blob.startswith(MAGIC):
        raise ValueError("invalid provider key ciphertext")
    body = blob[len(MAGIC) :]
    if len(body) <= NONCE_BYTES:
        raise ValueError("invalid provider key ciphertext")
    nonce, ciphertext = body[:NONCE_BYTES], body[NONCE_BYTES:]
    try:
        plaintext = AESGCM(derive_key(secret)).decrypt(nonce, ciphertext, _AAD)
    except Exception as exc:  # noqa: BLE001 - crypto errors are not actionable to callers
        raise ValueError("provider key ciphertext failed authentication") from exc
    return plaintext.decode("utf-8")


def key_last4(key: str) -> str:
    clean = key.strip()
    return clean[-4:] if len(clean) >= 4 else ""


__all__ = ["decrypt_secret", "derive_key", "encrypt_secret", "key_last4"]

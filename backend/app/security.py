from __future__ import annotations

import hashlib
import hmac
import re
import secrets


NON_DIGITS = re.compile(r"\D+")


def normalize_cpf(value: str) -> str:
    return NON_DIGITS.sub("", value or "")


def validate_cpf(cpf: str) -> bool:
    cpf = normalize_cpf(cpf)
    if len(cpf) != 11 or cpf == cpf[0] * 11:
        return False

    def digit(part: str, factor: int) -> int:
        total = sum(int(number) * weight for number, weight in zip(part, range(factor, 1, -1)))
        remainder = (total * 10) % 11
        return 0 if remainder == 10 else remainder

    first = digit(cpf[:9], 10)
    second = digit(cpf[:9] + str(first), 11)
    return cpf[-2:] == f"{first}{second}"


def normalize_tax_id(value: str) -> str:
    normalized = re.sub(r"[./-]", "", value.strip())
    return normalized.upper() if normalized.isascii() else normalized


def validate_tax_id(tax_id: str) -> bool:
    if re.fullmatch(r"[0-9]{11}", tax_id):
        return validate_cpf(tax_id)
    if not re.fullmatch(r"[A-Z0-9]{12}[0-9]{2}", tax_id) or tax_id == tax_id[0] * 14:
        return False

    def digit(base: str) -> int:
        total = sum((ord(char) - 48) * (2 + index % 8) for index, char in enumerate(reversed(base)))
        remainder = total % 11
        return 0 if remainder < 2 else 11 - remainder

    base = tax_id[:12]
    first = digit(base)
    return tax_id[-2:] == f"{first}{digit(base + str(first))}"


def new_status_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def constant_time_equal(left: str, right: str) -> bool:
    return hmac.compare_digest(left, right)


def mask_cpf(cpf: str) -> str:
    cpf = normalize_cpf(cpf)
    if len(cpf) != 11:
        return "***"
    return f"***.{cpf[3:6]}.{cpf[6:9]}-**"

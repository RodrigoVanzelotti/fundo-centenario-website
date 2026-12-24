from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator

from .security import normalize_tax_id, validate_tax_id


class DonationProgram(str, Enum):
    PROJECTS = "edital-projetos"
    SCHOLARSHIPS = "bolsas-permanencia"
    MENTORING = "mentoria"
    ALUMNI = "masterclasses-alumni"
    PROFESSIONAL_DEVELOPMENT = "desenvolvimento-insercao-profissional"
    GENERAL = "geral"


PROGRAM_LABELS: dict[DonationProgram, str] = {
    DonationProgram.PROJECTS: "Edital de projetos",
    DonationProgram.SCHOLARSHIPS: "Programa de Bolsas de Permanência",
    DonationProgram.MENTORING: "Programa de Mentoria",
    DonationProgram.ALUMNI: "Masterclasses e conteúdo Alumni",
    DonationProgram.PROFESSIONAL_DEVELOPMENT: "Programa de Desenvolvimento e Inserção Profissional",
    DonationProgram.GENERAL: "Contribuição geral",
}


class PaymentMethod(str, Enum):
    PIX = "pix"
    PIX_AUTOMATIC = "pix_automatico"  # Historical records only; not accepted for new payments.
    CARD = "card"
    CARD_RECURRING = "card_recurring"
    BOLETO = "boleto"


class EngineeringCourse(str, Enum):
    ENVIRONMENTAL = "Engenharia Ambiental"
    CARTOGRAPHIC = "Engenharia Cartográfica e de Agrimensura"
    CIVIL = "Engenharia Civil"
    FOOD = "Engenharia de Alimentos"
    COMPUTING = "Engenharia de Computação"
    CONTROL = "Engenharia de Controle e Automação"
    ENERGY = "Engenharia de Energia"
    MATERIALS = "Engenharia de Materiais"
    MINING = "Engenharia de Minas"
    PRODUCTION = "Engenharia de Produção"
    ELECTRICAL = "Engenharia Elétrica"
    PHYSICAL = "Engenharia Física"
    WATER = "Engenharia Hídrica"
    MECHANICAL = "Engenharia Mecânica"
    METALLURGICAL = "Engenharia Metalúrgica"
    CHEMICAL = "Engenharia Química"
    ENERGY_MANAGEMENT = "Engenharia de Gestão de Energia"
    SERVICES = "Engenharia de Serviços"


class CommunityContact(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
    email: Annotated[EmailStr, Field(max_length=254)]


class AlumniRegistration(CommunityContact):
    graduation_year: int = Field(strict=True, ge=1900, le=9999)
    course: EngineeringCourse | Literal["Outro"]
    other_course: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)] | None = None
    updates: bool = False
    events: bool = False
    mentor: bool = False
    talk: bool = False
    jobs: bool = False
    donate: bool = False


class JobSubmission(CommunityContact):
    company: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    kind: Literal["Estágio", "Emprego", "Trainee"]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


BOLETO_MIN_CENTS = 500
BOLETO_MAX_CENTS = 4_999_999


class DonorQuestionnaire(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    cpf: str
    communication_opt_in: bool = False
    anonymous: bool = False
    engineering_course: EngineeringCourse | None = None
    graduation_year: int | None = Field(default=None, strict=True, ge=1000, le=9999)
    graduation_institution: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)] | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 3:
            raise ValueError("Informe seu nome completo.")
        return cleaned

    @field_validator("cpf")
    @classmethod
    def clean_tax_id(cls, value: str) -> str:
        normalized = normalize_tax_id(value)
        if not validate_tax_id(normalized):
            raise ValueError("CPF ou CNPJ inválido.")
        return normalized


class DonationIntentRequest(BaseModel):
    donor: DonorQuestionnaire
    program: DonationProgram
    method: Literal[PaymentMethod.PIX, PaymentMethod.CARD, PaymentMethod.CARD_RECURRING, PaymentMethod.BOLETO]
    amount_cents: int = Field(strict=True, ge=100, le=99_999_999)


class DonationFinalizeRequest(BaseModel):
    donor: DonorQuestionnaire


class DonationOptionsResponse(BaseModel):
    methods: list[PaymentMethod]


class DonationIntentResponse(BaseModel):
    donation_id: str
    status_token: str
    method: PaymentMethod
    status: str
    amount_cents: int
    program: DonationProgram
    program_label: str
    redirect_url: str | None = None
    expires_at: str | None = None


class DonationStatusResponse(BaseModel):
    donation_id: str
    status: str
    method: PaymentMethod
    amount_cents: int
    program: DonationProgram
    program_label: str
    confirmed_at: str | None = None
    persisted: bool = False
    message: str


class PendingDonation(BaseModel):
    donation_id: str
    status_token_hash: str
    donor: DonorQuestionnaire | None = None
    program: DonationProgram
    method: PaymentMethod
    amount_cents: int
    provider_payment_id: str
    provider_status: str = "pending"
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    expires_at_epoch: float


class PaymentConfirmation(BaseModel):
    donation_id: str
    provider_payment_id: str
    status_token_hash: str
    method: PaymentMethod
    program: DonationProgram
    amount_cents: int
    confirmed_at: str
    provider_event_id: str | None = None
    provider_subscription_id: str | None = None


class ConfirmedDonationRecord(BaseModel):
    donation_id: str
    provider_payment_id: str
    method: PaymentMethod
    program: DonationProgram
    program_label: str
    amount_cents: int
    currency: Literal["BRL"] = "BRL"
    donor_name: str
    donor_email: str
    donor_cpf: str
    communication_opt_in: bool
    anonymous: bool = False
    engineering_course: EngineeringCourse | None = None
    graduation_year: int | None = None
    graduation_institution: str | None = None
    created_at: str
    confirmed_at: str

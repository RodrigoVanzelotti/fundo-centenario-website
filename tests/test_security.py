import pytest
from pydantic import ValidationError

from backend.app.models import DonorQuestionnaire
from backend.app.security import normalize_cpf, validate_cpf


def test_valid_cpf():
    assert validate_cpf("529.982.247-25")
    assert normalize_cpf("529.982.247-25") == "52998224725"


def test_invalid_cpf():
    assert not validate_cpf("111.111.111-11")
    assert not validate_cpf("123.456.789-00")


@pytest.mark.parametrize("document", [
    "52998224725x", "00000000000000", "11.222.333/0001-82", "12.ABC.345/01DE-36",
    "12.ABC.345/01DE-3A", "5299822472５",
])
def test_questionnaire_rejects_invalid_document(document):
    with pytest.raises(ValidationError, match="CPF ou CNPJ inválido"):
        DonorQuestionnaire(name="Test Donor", email="test@example.com", cpf=document)

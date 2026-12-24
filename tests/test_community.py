from unittest.mock import Mock

from fastapi.testclient import TestClient

from backend.app import main
from backend.app.emailer import JOB_RECIPIENT, DonationEmailSender


def test_alumni_registration_is_separate_and_safe_to_repeat(monkeypatch):
    records = {}
    repository = Mock()
    repository.allow_submission.return_value = True
    repository.alumni.append_once.side_effect = lambda record: records.setdefault(record["email"], record)
    monkeypatch.setattr(main.service, "repository", repository)
    client = TestClient(main.app)
    payload = {
        "name": "Pessoa Exemplo",
        "email": "ALUMNI@example.org",
        "graduation_year": 2020,
        "course": "Outro",
        "other_course": "Engenharia Experimental",
        "updates": True,
    }

    for name in ("Pessoa Exemplo", "Outro Nome"):
        response = client.post("/api/alumni", json={**payload, "name": name})
        assert response.status_code == 204
        assert response.content == b""
        assert response.headers["Cache-Control"] == "no-store"

    assert list(records) == ["alumni@example.org"]
    assert records["alumni@example.org"]["name"] == "Pessoa Exemplo"
    assert records["alumni@example.org"]["updates"] is True
    repository.donors.append_once.assert_not_called()

    for invalid in ({"other_course": None}, {"graduation_year": 9999}, {"email": "invalid private input"}):
        response = client.post("/api/alumni", json={**payload, **invalid})
        assert response.status_code == 422
        assert "private input" not in response.text
    assert repository.alumni.append_once.call_count == 2


def test_job_email_uses_fixed_recipient_and_reports_delivery_failure(monkeypatch):
    repository = Mock()
    repository.allow_submission.return_value = True
    monkeypatch.setattr(main.service, "repository", repository)
    monkeypatch.setattr(main.settings, "email_enabled", True)
    monkeypatch.setattr(main.settings, "email_from_address", "fundo@example.org")
    send = Mock()
    monkeypatch.setattr(DonationEmailSender, "_send_message", send)
    client = TestClient(main.app)
    job = {
        "company": "Empresa Exemplo",
        "name": "Pessoa Exemplo",
        "email": "vagas@example.org",
        "kind": "Estágio",
        "description": "Oportunidade de teste.",
    }

    assert client.post("/api/vagas", json=job).status_code == 204
    message, recipient = send.call_args.args
    assert recipient == str(message["To"]) == JOB_RECIPIENT
    assert str(message["Reply-To"]) == job["email"]
    assert job["description"] in message.get_content()
    repository.alumni.append_once.assert_not_called()

    assert client.post("/api/vagas", json={**job, "to": "other@example.org"}).status_code == 422
    repository.allow_submission.return_value = False
    assert client.post("/api/vagas", json=job).status_code == 429
    assert send.call_count == 1

    repository.allow_submission.return_value = True
    send.side_effect = OSError("private transport error")
    response = client.post("/api/vagas", json=job)
    assert response.status_code == 503
    assert "private transport error" not in response.text

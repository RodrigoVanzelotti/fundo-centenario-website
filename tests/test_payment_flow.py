import asyncio
import hashlib
import hmac
import json
import time
from urllib.parse import parse_qs

import pytest
from fastapi import HTTPException

from backend.app.config import Settings
from backend.app.models import DonationIntentRequest
from backend.app.providers.stripe import StripePaymentProvider
from backend.app.services import PaymentService


@pytest.mark.parametrize("method", ["pix", "card", "card_recurring", "boleto"])
@pytest.mark.parametrize("tax_id, normalized", [
    ("529.982.247-25", "52998224725"),
    ("11.222.333/0001-81", "11222333000181"),
    ("12.abc.345/01de-35", "12ABC34501DE35"),
])
def test_stripe_checkout_confirms_and_persists_once(tmp_path, stripe_http, method, tax_id, normalized):
    settings = Settings(data_dir=tmp_path, public_base_url="http://localhost:8000")
    service = PaymentService(settings, StripePaymentProvider(settings))
    payload = DonationIntentRequest(
        donor={"name": "Synthetic Donor", "email": "donor@example.com", "cpf": tax_id,
               "engineering_course": "Engenharia Civil", "graduation_year": 2020,
               "graduation_institution": "Instituição de Teste", "anonymous": True},
        program="desenvolvimento-insercao-profissional", method=method, amount_cents=10000,
    )
    response = asyncio.run(service.create_intent(payload))
    assert response.redirect_url.startswith("https://checkout.stripe.com/")
    assert service.get_status(response.donation_id, response.status_token).status == "pending"
    assert not list(tmp_path.glob("*.jsonl"))
    fields = parse_qs(stripe_http[-1].content.decode())
    assert not {"graduation_year", "graduation_institution"}.intersection(fields)
    assert "Instituição de Teste" not in str(fields)
    assert not any("anonymous" in key for key in fields)
    assert normalized not in str(fields)
    metadata = {key[9:-1]: values[0] for key, values in fields.items() if key.startswith("metadata[")}
    if method == "card_recurring":
        kind = "invoice.payment_succeeded"
        obj = {"id": "in_first", "status": "paid", "amount_paid": 10000, "amount_remaining": 0,
               "currency": "brl", "parent": {"subscription_details": {
                   "subscription": "sub_test", "metadata": metadata}}}
    else:
        kind = "checkout.session.completed"
        obj = {"id": service.pending.get(response.donation_id).provider_payment_id,
               "mode": "payment", "payment_status": "paid", "amount_total": 10000,
               "currency": "brl", "metadata": metadata}
    def signed_event(event_type, event_id):
        body = json.dumps({"id": event_id, "type": event_type, "livemode": False,
                           "api_version": settings.stripe_api_version, "data": {"object": obj}}).encode()
        timestamp = str(int(time.time()))
        signature = hmac.new(settings.stripe_webhook_secret.encode(), timestamp.encode() + b"." + body, hashlib.sha256).hexdigest()
        return body, {"stripe-signature": f"t={timestamp},v1={signature}"}

    body, headers = signed_event(kind, "evt_first")
    with pytest.raises(HTTPException) as error:
        asyncio.run(service.process_webhook(body, {"stripe-signature": "invalid"}))
    assert error.value.status_code == 401
    assert not list(tmp_path.glob("*.jsonl"))
    if method == "boleto":
        assert fields["allowed_payment_method_types[0]"] == ["boleto"]
        assert "Engenharia Civil" not in str(fields)
        obj["payment_status"] = "unpaid"
        asyncio.run(service.process_webhook(*signed_event(kind, "evt_boleto_created")))
        assert service.get_status(response.donation_id, response.status_token).status == "awaiting_boleto"
        assert not list(tmp_path.glob("*.jsonl"))
        obj["payment_status"] = "paid"
        body, headers = signed_event("checkout.session.async_payment_succeeded", "evt_boleto_paid")
    for _ in range(2):
        asyncio.run(service.process_webhook(body, headers))
    assert service.get_status(response.donation_id, response.status_token).persisted
    records = (tmp_path / "confirmed_donations.jsonl").read_text(encoding="utf-8").splitlines()
    assert len(records) == 1
    record = json.loads(records[0])
    assert record["donor_cpf"] == normalized
    assert record["engineering_course"] == "Engenharia Civil"
    assert record["anonymous"] is True
    assert record["graduation_year"] == 2020
    assert record["graduation_institution"] == "Instituição de Teste"
    assert record["program"] == "desenvolvimento-insercao-profissional"

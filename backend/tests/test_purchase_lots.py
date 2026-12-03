from datetime import date, timedelta
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.inventory.models import Lot, Stock
from tests.test_critical_flows import domain as domain_fixture

domain = domain_fixture


def receive(client, domain, *, number, batch_number, expiry):
    headers = {"HTTP_X_COMPANY_ID": str(domain["company"].id)}
    payload = {
        "supplier": str(domain["supplier"].id),
        "branch": str(domain["origin_branch"].id),
        "destination_warehouse": str(domain["origin_warehouse"].id),
        "document_type": "INVOICE",
        "document_number": number,
        "document_date": date.today().isoformat(),
        "payment_method": "TRANSFER",
        "items": [
            {
                "variant": str(domain["variant"].id),
                "pack_quantity": "2",
                "purchase_pack_price": "10.00",
                "purchase_factor": "10",
                "expiry_date": expiry.isoformat() if expiry else None,
                "batch_number": batch_number,
            }
        ],
    }
    created = client.post("/api/v1/purchases/", payload, format="json", **headers)
    assert created.status_code == 201, created.data
    received = client.post(f"/api/v1/purchases/{created.data['id']}/receive/", format="json", **headers)
    assert received.status_code == 200, received.data
    return received.data["items"][0]["batch_number"]


@pytest.mark.django_db
def test_purchase_keeps_manufacturer_lot_or_generates_one(domain):
    client = APIClient()
    client.force_authenticate(domain["user"])
    expiry = date.today() + timedelta(days=400)

    # El lote de la caja se guarda tal cual (en mayúsculas) y otra caja del mismo lote se suma a él.
    assert receive(client, domain, number="F001-10", batch_number=" ab-2304 ", expiry=expiry) == "AB-2304"
    assert receive(client, domain, number="F001-11", batch_number="AB-2304", expiry=expiry) == "AB-2304"
    lot = Lot.objects.get(company=domain["company"], variant=domain["variant"], batch_number="AB-2304")
    assert Stock.objects.get(lot=lot).quantity == Decimal("40")

    # Sin lote, se genera uno automático como antes.
    auto = receive(client, domain, number="F001-12", batch_number="", expiry=expiry)
    assert auto.startswith("LOTE-")
    assert Lot.objects.filter(company=domain["company"], variant=domain["variant"]).count() == 2


@pytest.mark.django_db
def test_supply_without_lot_tracking_keeps_a_typed_lot(domain):
    product = domain["variant"].product
    product.requires_expiry = False
    product.save()
    product.requires_lot = False
    product.save(update_fields=["requires_lot"])
    client = APIClient()
    client.force_authenticate(domain["user"])

    assert receive(client, domain, number="F001-20", batch_number="PN-77", expiry=None) == "PN-77"
    lot = Lot.objects.get(company=domain["company"], variant=domain["variant"], batch_number="PN-77")
    assert lot.expiry_date is None
    assert Stock.objects.get(lot=lot).quantity == Decimal("20")

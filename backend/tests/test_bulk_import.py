from datetime import date, timedelta
from decimal import Decimal


def _register(client, name: str, phone: str, role: str) -> dict:
    response = client.post("/api/v1/auth/register", json={
        "name": name, "phone": phone, "password": "BulkUpload!123", "role": role,
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_bulk_preview_flags_bad_and_duplicate_rows_then_confirms_only_valid_rows(client):
    farmer = _register(client, "Bulk farmer", "+8801700000971", "farmer")
    buyer = _register(client, "Bulk buyer", "+8801700000972", "buyer")
    csv_body = """buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date,notes
+8801700000972,onion,5,40,Faridpur,Sadar,{today},first sale
+8801700000972,onion,-1,40,Faridpur,Sadar,{today},bad quantity
+8801700000972,onion,5,40,Faridpur,Sadar,{today},duplicate sale
+8801700000999,onion,4,39,Faridpur,Sadar,{today},unknown buyer
""".format(today=date.today().isoformat())
    preview = client.post(
        "/api/v1/lots/bulk/preview",
        headers={"Authorization": f"Bearer {farmer['access_token']}"},
        files={"file": ("sales.csv", csv_body, "text/csv")},
    )
    assert preview.status_code == 201, preview.text
    data = preview.json()
    assert (data["row_count"], data["valid_count"], data["invalid_count"]) == (4, 1, 3)
    assert any("duplicate" in error for error in data["rows"][2]["errors"])
    assert any("buyer account not found" in error for error in data["rows"][3]["errors"])

    confirmed = client.post(
        "/api/v1/lots/bulk/confirm",
        headers={"Authorization": f"Bearer {farmer['access_token']}"},
        json={"batch_id": data["batch_id"]},
    )
    assert confirmed.status_code == 200, confirmed.text
    result = confirmed.json()
    assert result["created_count"] == 1
    assert result["invalid_count"] == 3
    assert result["status"] == "pending_buyer_confirmation"

    transactions = client.get(
        "/api/v1/transactions", headers={"Authorization": f"Bearer {buyer['access_token']}"},
    )
    assert transactions.status_code == 200
    assert len(transactions.json()) == 1
    assert transactions.json()[0]["source"] == "bulk"
    assert transactions.json()[0]["status"] == "pending"

    buyer_confirmed = client.post(
        f"/api/v1/transactions/{result['transaction_ids'][0]}/confirm",
        headers={"Authorization": f"Bearer {buyer['access_token']}"},
        json={"confirm": True},
    )
    assert buyer_confirmed.status_code == 200, buyer_confirmed.text
    assert buyer_confirmed.json()["status"] == "confirmed"


def test_bulk_preview_and_confirmation_are_farmer_owned_and_single_use(client):
    farmer = _register(client, "Owner farmer", "+8801700000981", "farmer")
    other_farmer = _register(client, "Other farmer", "+8801700000982", "farmer")
    buyer = _register(client, "Owner buyer", "+8801700000983", "buyer")
    csv_body = (
        "buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date\n"
        f"+8801700000983,onion,6,42,Faridpur,Sadar,{date.today().isoformat()}\n"
    )
    preview = client.post("/api/v1/lots/bulk/preview", headers={
        "Authorization": f"Bearer {farmer['access_token']}"},
        files={"file": ("sales.csv", csv_body, "text/csv")},
    )
    assert preview.status_code == 201
    body = {"batch_id": preview.json()["batch_id"]}
    endpoint = "/api/v1/lots/bulk/confirm"
    denied = client.post(endpoint, headers={"Authorization": f"Bearer {other_farmer['access_token']}"}, json=body)
    assert denied.status_code == 404
    confirmed = client.post(endpoint, headers={"Authorization": f"Bearer {farmer['access_token']}"}, json=body)
    assert confirmed.status_code == 200
    replay = client.post(endpoint, headers={"Authorization": f"Bearer {farmer['access_token']}"}, json=body)
    assert replay.status_code == 409


def test_shared_lot_contract_aliases_cover_buyer_confirmation_stock_release_and_rejection(client):
    farmer = _register(client, "Contract farmer", "+8801700000994", "farmer")
    buyer = _register(client, "Contract buyer", "+8801700000995", "buyer")
    farmer_headers = {"Authorization": f"Bearer {farmer['access_token']}"}
    buyer_headers = {"Authorization": f"Bearer {buyer['access_token']}"}
    payload = {
        "buyer_id": buyer["user"]["id"], "crop": "onion", "quantity_kg": "9",
        "price_per_kg": "44", "district": "Faridpur", "upazila": "Sadar",
        "sale_date": date.today().isoformat(),
    }

    created = client.post("/api/v1/lots", headers=farmer_headers, json=payload)
    assert created.status_code == 201, created.text
    lot_id = created.json()["id"]
    assert client.get("/api/v1/lots", headers=farmer_headers).status_code == 200
    detail = client.get(f"/api/v1/lots/{lot_id}", headers=farmer_headers)
    assert detail.status_code == 200, detail.text
    assert detail.json()["chain_valid"] is True

    confirmed = client.post(f"/api/v1/lots/{lot_id}/confirm", headers=buyer_headers)
    assert confirmed.status_code == 200, confirmed.text
    declared = client.post(f"/api/v1/lots/{lot_id}/stock-declaration", headers=buyer_headers, json={
        "purpose": "storage", "storage_location": "Faridpur store",
        "expected_release_date": (date.today() + timedelta(days=5)).isoformat(),
    })
    assert declared.status_code == 200, declared.text
    release = client.post(f"/api/v1/lots/{lot_id}/release", headers=buyer_headers, json={
        "movement_type": "release", "quantity_kg": "2", "note": "Market dispatch",
    })
    assert release.status_code == 200, release.text
    assert Decimal(release.json()["remaining_quantity_kg"]) == Decimal("7")

    rejected_sale = client.post("/api/v1/lots", headers=farmer_headers, json={**payload, "quantity_kg": "8"})
    assert rejected_sale.status_code == 201, rejected_sale.text
    rejected = client.post(f"/api/v1/lots/{rejected_sale.json()['id']}/reject", headers=buyer_headers, json={
        "reason": "Receipt quantity differs",
    })
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"


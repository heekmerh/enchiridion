"""Profile steps: review video unlock codes, the first-referral step and the checkout public key."""

import psycopg
import pytest

from app import flutterwave
from tests.conftest import auth_headers, create_user, fetch


def _admin(db_url):
    admin = create_user(db_url, "admin@example.com", referral_code="admin")
    with psycopg.connect(db_url) as db:
        db.execute("UPDATE enchiridion_web.partners SET is_superuser = true WHERE id = %s", (admin,))
    return auth_headers(admin)


def _code(db_url, email="reader@example.com"):
    return fetch(db_url, """SELECT o.review_code FROM enchiridion_web.onboarding o
                            JOIN enchiridion_web.partners p ON p.id = o.user_id WHERE p.email = %s""", (email,))[0]["review_code"]


def test_each_partner_gets_their_own_code_and_progress_starts_locked(client, db_url):
    reader = create_user(db_url, referral_code="reader")
    other = create_user(db_url, "other@example.com", referral_code="other")
    progress = client.get("/referral/progress", headers=auth_headers(reader)).json()
    client.get("/referral/progress", headers=auth_headers(other))
    assert progress["review_video_verified"] is False
    assert progress["has_first_referral"] is False
    assert progress["referral_code"] == "reader"
    assert len(_code(db_url)) == 8
    assert _code(db_url) != _code(db_url, "other@example.com")


def test_the_right_code_unlocks_the_review_step(client, db_url):
    reader = create_user(db_url, referral_code="reader")
    headers = auth_headers(reader)
    client.get("/referral/progress", headers=headers)
    code = _code(db_url)
    response = client.post("/referral/redeem-review-code", headers=headers, json={"code": f" {code.lower()[:4]}-{code[4:]} "})
    assert response.status_code == 200, response.text
    assert client.get("/referral/progress", headers=headers).json()["review_video_verified"] is True


def test_wrong_codes_are_counted_and_limited(client, db_url):
    reader = create_user(db_url, referral_code="reader")
    headers = auth_headers(reader)
    for _ in range(10):
        response = client.post("/referral/redeem-review-code", headers=headers, json={"code": "WRONG000"})
        assert response.status_code == 400
        assert "doesn't match" in response.json()["detail"]
    assert fetch(db_url, "SELECT review_code_attempts FROM enchiridion_web.onboarding")[0]["review_code_attempts"] == 10
    response = client.post("/referral/redeem-review-code", headers=headers, json={"code": _code(db_url)})
    assert response.status_code == 429


def test_admins_see_every_code_and_can_approve(client, db_url):
    create_user(db_url, referral_code="reader", phone="+2348000000000")
    admin = _admin(db_url)
    rows = {row["email"]: row for row in client.get("/referral/review-codes", headers=admin).json()}
    assert rows["reader@example.com"]["reviewCode"] == _code(db_url)
    assert rows["reader@example.com"]["verified"] is False
    response = client.post("/referral/review-codes/approve", headers=admin, json={"email": "Reader@example.com"})
    assert response.status_code == 200, response.text
    rows = {row["email"]: row for row in client.get("/referral/review-codes", headers=admin).json()}
    assert rows["reader@example.com"]["verified"] is True and rows["reader@example.com"]["verifiedAt"]
    assert client.post("/referral/review-codes/approve", headers=admin, json={"email": "nobody@example.com"}).status_code == 404


def test_partners_cannot_see_or_approve_codes(client, db_url):
    reader = auth_headers(create_user(db_url, referral_code="reader"))
    assert client.get("/referral/review-codes", headers=reader).status_code == 403
    assert client.post("/referral/review-codes/approve", headers=reader, json={"email": "reader@example.com"}).status_code == 403


def test_first_referral_step_completes_when_someone_signs_up_with_the_code(client, db_url):
    reader = auth_headers(create_user(db_url, referral_code="reader"))
    assert client.get("/referral/progress", headers=reader).json()["has_first_referral"] is False
    create_user(db_url, "friend@example.com", referral_code="friend", referred_by="reader")
    assert client.get("/referral/progress", headers=reader).json()["has_first_referral"] is True


@pytest.mark.parametrize("public,secret,status", [
    ("", "FLWSECK_TEST-abc-X", "public_key_not_set_on_backend"),
    ("pk_live_abc", "FLWSECK_TEST-abc-X", "public_key_invalid"),
    ("FLWPUBK-abc-X", "FLWSECK_TEST-abc-X", "test_and_live_keys_mixed"),
    (' "FLWPUBK_TEST-abc-X" ', "FLWSECK_TEST-abc-X", "ok"),
])
def test_checkout_key_status(monkeypatch, public, secret, status):
    monkeypatch.setenv("FLUTTERWAVE_PUBLIC_KEY", public)
    monkeypatch.setenv("FLUTTERWAVE_SECRET_KEY", secret)
    assert flutterwave.key_status() == status


def test_checkout_config_serves_a_clean_public_key(client, db_url, monkeypatch):
    monkeypatch.setenv("FLUTTERWAVE_PUBLIC_KEY", " FLWPUBK_TEST-abc-X\n")
    assert client.get("/referral/checkout-config").json()["publicKey"] == "FLWPUBK_TEST-abc-X"
    monkeypatch.setenv("FLUTTERWAVE_PUBLIC_KEY", "not-a-key")
    assert client.get("/referral/checkout-config").json()["publicKey"] == ""

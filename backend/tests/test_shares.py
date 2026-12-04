import io

from app.models.user import UserRole

from conftest import login, make_user


def upload(client, headers, title="Lecture 1"):
    r = client.post("/api/videos/upload", headers=headers, data={"title": title},
                    files={"file": ("clip.mp4", io.BytesIO(b"fake video bytes"), "video/mp4")})
    assert r.status_code == 201, r.text
    return r.json()["videoId"]


def setup_people(client):
    make_user("teacher@example.com", UserRole.EDUCATOR, name="Tara Teacher")
    make_user("leo@example.com", UserRole.LEARNER, name="Leo Learner")
    make_user("mia@example.com", UserRole.LEARNER, name="Mia Learner")
    make_user("gone@example.com", UserRole.LEARNER, active=False, name="Gone")
    return login(client, "teacher@example.com"), login(client, "leo@example.com"), login(client, "mia@example.com")


def test_recipient_cannot_see_video_before_sharing(client):
    teacher, leo, _ = setup_people(client)
    vid = upload(client, teacher)
    assert client.get(f"/api/videos/{vid}", headers=leo).status_code == 403
    assert client.get("/api/shares/received", headers=leo).json() == []


def test_share_results_and_read_only_access(client):
    teacher, leo, mia = setup_people(client)
    vid = upload(client, teacher)

    r = client.post(f"/api/videos/{vid}/shares", headers=teacher, json={
        "emails": ["LEO@example.com", " nobody@example.com", "teacher@example.com", "gone@example.com", "leo@example.com"],
        "note": "  Watch before Friday  ",
    })
    assert r.status_code == 201, r.text
    data = r.json()
    assert [a["recipient_email"] for a in data["added"]] == ["leo@example.com"]
    assert data["added"][0]["note"] == "Watch before Friday"
    assert data["not_found"] == ["nobody@example.com"]
    assert sorted(data["skipped"]) == ["gone@example.com", "teacher@example.com"]

    again = client.post(f"/api/videos/{vid}/shares", headers=teacher, json={"emails": ["leo@example.com"]}).json()
    assert again["already_shared"] == ["leo@example.com"] and again["added"] == []

    # Leo sees it in "Shared with me" and can open it, read-only.
    received = client.get("/api/shares/received", headers=leo).json()
    assert len(received) == 1 and received[0]["shared_by_name"] == "Tara Teacher" and received[0]["viewed_at"] is None
    v = client.get(f"/api/videos/{vid}", headers=leo).json()
    assert v["access"] == "shared" and v["shared_by_name"] == "Tara Teacher" and v["share_note"] == "Watch before Friday"
    assert client.get(f"/api/videos/{vid}/job", headers=leo).status_code == 200
    assert client.get("/api/shares/received", headers=leo).json()[0]["viewed_at"] is not None

    # ...but can't edit, delete or re-share.
    assert client.patch(f"/api/videos/{vid}/transcript", headers=leo, json={"transcript": "x"}).status_code == 403
    assert client.delete(f"/api/videos/{vid}", headers=leo).status_code == 403
    assert client.post(f"/api/videos/{vid}/shares", headers=leo, json={"emails": ["mia@example.com"]}).status_code == 403
    assert client.get(f"/api/videos/{vid}/shares", headers=leo).status_code == 403

    # Mia wasn't included.
    assert client.get(f"/api/videos/{vid}", headers=mia).status_code == 403

    # Owner still sees it as their own, plus who opened it.
    assert client.get(f"/api/videos/{vid}", headers=teacher).json()["access"] == "owner"
    shares = client.get(f"/api/videos/{vid}/shares", headers=teacher).json()
    assert shares[0]["recipient_name"] == "Leo Learner" and shares[0]["viewed_at"]
    assert client.get("/api/shares/sent", headers=teacher).json() == [{"video_id": vid, "shared_count": 1, "viewed_count": 1}]

    # Shared videos don't show up in the recipient's own library.
    assert client.get("/api/videos/", headers=leo).json() == []

    # Audit trail.
    admin = make_user("admin@example.com", UserRole.ADMINISTRATOR)
    assert admin
    ah = login(client, "admin@example.com")
    actions = [e["action"] for e in client.get("/api/admin/audit-logs?action=video", headers=ah).json()["items"]]
    assert "video.shared" in actions


def test_unshare_and_remove_from_list(client):
    teacher, leo, mia = setup_people(client)
    vid = upload(client, teacher)
    client.post(f"/api/videos/{vid}/shares", headers=teacher, json={"emails": ["leo@example.com", "mia@example.com"]})
    shares = client.get(f"/api/videos/{vid}/shares", headers=teacher).json()
    leo_share = next(s for s in shares if s["recipient_email"] == "leo@example.com")

    assert client.delete(f"/api/videos/{vid}/shares/{leo_share['id']}", headers=teacher).status_code == 204
    assert client.get(f"/api/videos/{vid}", headers=leo).status_code == 403

    mia_share = client.get("/api/shares/received", headers=mia).json()[0]["share_id"]
    assert client.delete(f"/api/shares/received/{mia_share}", headers=leo).status_code == 404  # not Leo's
    assert client.delete(f"/api/shares/received/{mia_share}", headers=mia).status_code == 204
    assert client.get("/api/shares/received", headers=mia).json() == []
    assert client.get(f"/api/videos/{vid}", headers=teacher).status_code == 200  # owner's video untouched


def test_deleting_video_or_users_cleans_up_shares(client):
    teacher, leo, _ = setup_people(client)
    vid = upload(client, teacher)
    client.post(f"/api/videos/{vid}/shares", headers=teacher, json={"emails": ["leo@example.com"]})
    assert client.delete(f"/api/videos/{vid}", headers=teacher).status_code == 204
    assert client.get("/api/shares/received", headers=leo).json() == []

    # Recipient deletes their account while something is shared with them.
    vid2 = upload(client, teacher, "Lecture 2")
    client.post(f"/api/videos/{vid2}/shares", headers=teacher, json={"emails": ["leo@example.com"]})
    make_user("admin@example.com", UserRole.ADMINISTRATOR)
    ah = login(client, "admin@example.com")
    users = client.get("/api/admin/users?q=leo", headers=ah).json()["items"]
    assert client.delete(f"/api/admin/users/{users[0]['id']}", headers=ah).status_code in (200, 204)
    assert client.get(f"/api/videos/{vid2}/shares", headers=teacher).json() == []

    # Owner account deleted: their shared videos go with it.
    client.post(f"/api/videos/{vid2}/shares", headers=teacher, json={"emails": ["mia@example.com"]})
    tid = client.get("/api/admin/users?q=teacher", headers=ah).json()["items"][0]["id"]
    assert client.delete(f"/api/admin/users/{tid}", headers=ah).status_code in (200, 204)


def test_validation(client):
    teacher, _, _ = setup_people(client)
    vid = upload(client, teacher)
    assert client.post(f"/api/videos/{vid}/shares", headers=teacher, json={"emails": []}).status_code == 422
    assert client.post(f"/api/videos/{vid}/shares", headers=teacher, json={"emails": ["  "]}).status_code == 422
    assert client.post(f"/api/videos/{vid}/shares", headers=teacher, json={"emails": ["a@b.c"], "note": "x" * 501}).status_code == 422
    assert client.get("/api/shares/received").status_code == 401

import io
from datetime import datetime, timedelta

from app.core.database import SessionLocal
from app.models.processing_job import JobStatus, ProcessingJob
from app.models.user import User, UserRole
from app.models.video import Video

from conftest import login, make_user


def upload(client, headers, title="Lecture 1", content=b"fake video bytes", name="clip.mp4"):
    return client.post("/api/videos/upload", headers=headers, data={"title": title},
                       files={"file": (name, io.BytesIO(content), "video/mp4")})


# ------------------------------------------------------------------ access control

def test_admin_routes_reject_non_admins(client, creator_headers):
    for path in ["/api/admin/overview", "/api/admin/users", "/api/admin/videos", "/api/admin/jobs",
                 "/api/admin/audit-logs", "/api/admin/settings", "/api/admin/reports/users.csv"]:
        assert client.get(path, headers=creator_headers).status_code == 403, path
        assert client.get(path).status_code == 401, path


def test_overview_counts(client, admin_headers, creator_headers):
    assert upload(client, creator_headers).status_code == 201
    r = client.get("/api/admin/overview", headers=admin_headers)
    assert r.status_code == 200
    data = r.json()
    assert data["users"]["total"] == 2
    assert data["users"]["by_role"]["administrator"] == 1
    assert data["videos"]["total"] == 1
    assert data["jobs"]["by_status"]["QUEUED"] == 1
    assert len(data["activity"]) == 14
    assert data["activity"][-1]["uploads"] == 1
    assert data["activity"][-1]["logins"] == 2
    assert data["storage"]["backend"] == "local"
    assert any(e["action"] == "video.uploaded" for e in data["recent_events"])


# ------------------------------------------------------------------ users

def test_list_users_filters_and_counts(client, admin_headers, creator_headers):
    make_user("learner@example.com", UserRole.LEARNER, name="Leo Learner")
    make_user("gone@example.com", UserRole.LEARNER, active=False, name="Gone User")
    upload(client, creator_headers)

    r = client.get("/api/admin/users", headers=admin_headers).json()
    assert r["total"] == 4
    creator = next(u for u in r["items"] if u["email"] == "creator@example.com")
    assert creator["video_count"] == 1 and creator["last_login_at"]

    assert client.get("/api/admin/users?role=learner", headers=admin_headers).json()["total"] == 2
    assert client.get("/api/admin/users?status=inactive", headers=admin_headers).json()["total"] == 1
    assert client.get("/api/admin/users?q=leo", headers=admin_headers).json()["total"] == 1


def test_change_role_signs_user_out(client, admin_headers, creator_headers):
    uid = client.get("/api/auth/me", headers=creator_headers).json()["id"]
    r = client.patch(f"/api/admin/users/{uid}", headers=admin_headers, json={"role": "educator"})
    assert r.status_code == 200 and r.json()["role"] == "educator"
    assert client.get("/api/auth/me", headers=creator_headers).status_code == 401
    new_headers = login(client, "creator@example.com")
    assert client.get("/api/auth/me", headers=new_headers).json()["role"] == "educator"


def test_deactivate_blocks_access_and_login(client, admin_headers, creator_headers):
    uid = client.get("/api/auth/me", headers=creator_headers).json()["id"]
    assert client.patch(f"/api/admin/users/{uid}", headers=admin_headers, json={"is_active": False}).status_code == 200
    assert client.get("/api/auth/me", headers=creator_headers).status_code == 401
    r = client.post("/api/auth/login", json={"email": "creator@example.com", "password": "password123"})
    assert r.status_code == 403
    assert client.patch(f"/api/admin/users/{uid}", headers=admin_headers, json={"is_active": True}).status_code == 200
    login(client, "creator@example.com")


def test_admin_cannot_demote_or_deactivate_self(client, admin_headers):
    uid = client.get("/api/auth/me", headers=admin_headers).json()["id"]
    assert client.patch(f"/api/admin/users/{uid}", headers=admin_headers, json={"role": "learner"}).status_code == 400
    assert client.patch(f"/api/admin/users/{uid}", headers=admin_headers, json={"is_active": False}).status_code == 400
    assert client.delete(f"/api/admin/users/{uid}", headers=admin_headers).status_code == 400


def test_second_admin_can_be_demoted_but_not_the_last(client, admin_headers):
    other = make_user("admin2@example.com", UserRole.ADMINISTRATOR)
    assert client.patch(f"/api/admin/users/{other.id}", headers=admin_headers, json={"role": "learner"}).status_code == 200
    # Now only one active admin remains (the caller), protected by the self-rule as well.
    db = SessionLocal()
    assert db.query(User).filter(User.role == UserRole.ADMINISTRATOR).count() == 1
    db.close()


def test_delete_user_removes_their_videos(client, admin_headers, creator_headers):
    upload(client, creator_headers)
    uid = client.get("/api/auth/me", headers=creator_headers).json()["id"]
    assert client.delete(f"/api/admin/users/{uid}", headers=admin_headers).status_code == 204
    db = SessionLocal()
    assert db.query(Video).count() == 0
    assert db.query(User).filter(User.email == "creator@example.com").count() == 0
    db.close()
    logs = client.get("/api/admin/audit-logs?action=admin.user_deleted", headers=admin_headers).json()
    assert logs["total"] == 1 and logs["items"][0]["details"]["videos_removed"] == 1
    # The creator's own earlier events are still readable, just unlinked.
    assert client.get("/api/admin/audit-logs?q=creator@example.com", headers=admin_headers).json()["total"] >= 2


def test_users_csv_report(client, admin_headers, creator_headers):
    r = client.get("/api/admin/reports/users.csv", headers=admin_headers)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = r.text.strip().splitlines()
    assert lines[0].startswith("full_name,email,role") and len(lines) == 3


# ------------------------------------------------------------------ content

def test_list_and_delete_any_video(client, admin_headers, creator_headers):
    vid = upload(client, creator_headers, title="Neural nets").json()["videoId"]
    r = client.get("/api/admin/videos?q=neural", headers=admin_headers).json()
    assert r["total"] == 1
    item = r["items"][0]
    assert item["owner_email"] == "creator@example.com" and item["size_bytes"] == len(b"fake video bytes")
    assert client.delete(f"/api/admin/videos/{vid}", headers=admin_headers).status_code == 204
    assert client.get(f"/api/videos/{vid}", headers=creator_headers).status_code == 404


def test_owner_can_delete_own_video_only(client, admin_headers, creator_headers):
    vid = upload(client, creator_headers).json()["videoId"]
    make_user("other@example.com")
    other = login(client, "other@example.com")
    assert client.delete(f"/api/videos/{vid}", headers=other).status_code == 403
    assert client.delete(f"/api/videos/{vid}", headers=creator_headers).status_code == 204


# ------------------------------------------------------------------ jobs

def test_jobs_list_mark_failed_and_reprocess(client, admin_headers, creator_headers):
    vid = upload(client, creator_headers).json()["videoId"]
    jobs = client.get("/api/admin/jobs", headers=admin_headers).json()
    assert jobs["total"] == 1 and jobs["counts"]["QUEUED"] == 1
    job_id = jobs["items"][0]["id"]

    # Still fresh: reprocessing is refused while it's running.
    assert client.post(f"/api/admin/videos/{vid}/reprocess", headers=admin_headers).status_code == 409

    r = client.post(f"/api/admin/jobs/{job_id}/mark-failed", headers=admin_headers)
    assert r.status_code == 200 and r.json()["status"] == "FAILED"
    assert client.get(f"/api/videos/{vid}", headers=creator_headers).json()["status"] == "failed"
    assert client.post(f"/api/admin/jobs/{job_id}/mark-failed", headers=admin_headers).status_code == 409

    r = client.post(f"/api/admin/videos/{vid}/reprocess", headers=admin_headers)
    assert r.status_code == 202 and r.json()["mode"] == "reprocess"
    assert client.get("/api/admin/jobs", headers=admin_headers).json()["total"] == 2


def test_stuck_jobs_are_flagged(client, admin_headers, creator_headers):
    upload(client, creator_headers)
    db = SessionLocal()
    job = db.query(ProcessingJob).first()
    job.status = JobStatus.PROCESSING
    db.commit()
    db.execute(ProcessingJob.__table__.update().values(updated_at=datetime.utcnow() - timedelta(hours=2)))
    db.commit()
    db.close()
    r = client.get("/api/admin/jobs?status=STUCK", headers=admin_headers).json()
    assert r["total"] == 1 and r["items"][0]["is_stuck"] is True and r["counts"]["STUCK"] == 1
    assert client.get("/api/admin/overview", headers=admin_headers).json()["jobs"]["stuck"] == 1


# ------------------------------------------------------------------ audit logs

def test_audit_log_records_and_filters(client, admin_headers, creator_headers):
    client.post("/api/auth/login", json={"email": "creator@example.com", "password": "wrong-password"})
    upload(client, creator_headers)
    r = client.get("/api/admin/audit-logs", headers=admin_headers).json()
    actions = {i["action"] for i in r["items"]}
    assert {"auth.login", "auth.login_failed", "video.uploaded"} <= actions
    assert "auth.login" in r["actions"]
    only_auth = client.get("/api/admin/audit-logs?action=auth", headers=admin_headers).json()
    assert all(i["action"].startswith("auth.") for i in only_auth["items"])
    csv_r = client.get("/api/admin/audit-logs/export?action=auth", headers=admin_headers)
    assert csv_r.status_code == 200 and "auth.login_failed" in csv_r.text


def test_my_activity_history(client, creator_headers):
    upload(client, creator_headers, title="Mine")
    client.patch("/api/users/me", headers=creator_headers, json={"full_name": "Cara C"})
    r = client.get("/api/users/me/activity", headers=creator_headers)
    assert r.status_code == 200
    actions = [i["action"] for i in r.json()]
    assert actions[:3] == ["user.profile_updated", "video.uploaded", "auth.login"]


# ------------------------------------------------------------------ settings

def test_settings_round_trip_and_public_info(client, admin_headers):
    s = client.get("/api/admin/settings", headers=admin_headers).json()
    assert s["allow_registration"] is True and s["storage_backend"] == "local"
    r = client.put("/api/admin/settings", headers=admin_headers,
                   json={"max_upload_size_mb": 1, "announcement": "  Maintenance Friday  "})
    assert r.status_code == 200 and r.json()["max_upload_size_mb"] == 1
    assert r.json()["updated_by_email"] == "admin@example.com"
    info = client.get("/api/platform/info").json()
    assert info["announcement"] == "Maintenance Friday" and info["max_upload_size_mb"] == 1
    assert client.put("/api/admin/settings", headers=admin_headers, json={"max_upload_size_mb": 0}).status_code == 422


def test_registration_switch(client, admin_headers):
    client.put("/api/admin/settings", headers=admin_headers, json={"allow_registration": False})
    body = {"full_name": "New Person", "email": "new@example.com", "password": "password123", "role": "learner"}
    assert client.post("/api/auth/register", json=body).status_code == 403
    client.put("/api/admin/settings", headers=admin_headers, json={"allow_registration": True})
    assert client.post("/api/auth/register", json=body).status_code == 201


def test_upload_limit_and_youtube_switch(client, admin_headers, creator_headers):
    client.put("/api/admin/settings", headers=admin_headers, json={"max_upload_size_mb": 1, "youtube_import_enabled": False})
    big = b"x" * (1024 * 1024 + 10)
    r = upload(client, creator_headers, content=big)
    assert r.status_code == 400 and "1MB" in r.json()["detail"]
    assert upload(client, creator_headers).status_code == 201
    r = client.post("/api/videos/youtube", headers=creator_headers, json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})
    assert r.status_code == 403


def test_settings_changes_are_audited(client, admin_headers):
    client.put("/api/admin/settings", headers=admin_headers, json={"youtube_import_enabled": False})
    logs = client.get("/api/admin/audit-logs?action=admin.settings_changed", headers=admin_headers).json()
    assert logs["total"] == 1
    assert logs["items"][0]["details"]["youtube_import_enabled"] == {"from": True, "to": False}


def test_admin_cannot_be_chosen_at_signup(client):
    body = {"full_name": "Sneaky", "email": "sneaky@example.com", "password": "password123", "role": "administrator"}
    assert client.post("/api/auth/register", json=body).status_code == 422

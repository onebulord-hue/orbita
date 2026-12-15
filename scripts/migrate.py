"""Aplica no Supabase as migrations novas de supabase/migrations (via Management API).
Uso: SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=... python scripts/migrate.py"""
import json, os, pathlib, urllib.request

ref, tok = os.environ["SUPABASE_PROJECT_REF"], os.environ["SUPABASE_ACCESS_TOKEN"]

def q(sql):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/database/query",
        data=json.dumps({"query": sql}).encode(), method="POST",
        headers={"Authorization": f"Bearer {tok}", "content-type": "application/json", "user-agent": "orbita-ci"},
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read() or b"[]")

q("create schema if not exists ops; create table if not exists ops.migrations (name text primary key, applied_at timestamptz default now());")
done = {r["name"] for r in q("select name from ops.migrations")}
for f in sorted(pathlib.Path("supabase/migrations").glob("*.sql")):
    if f.name in done:
        continue
    print("aplicando", f.name)
    q(f.read_text(encoding="utf8") + f"\ninsert into ops.migrations(name) values ('{f.name}');")
print("migrations em dia")

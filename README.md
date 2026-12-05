# RepoRx

IDE-style AI build cockpit: prompt ya imported repo se spec, live workflow graph, sandbox build, proof gate, audit chain aur replay.

## Kya chal raha hai

- Prompt Analyzer: prompt ko structured spec me badalta hai with readiness score.
- Live DAG: Analyze -> Spec -> Schema -> API -> UI -> Sandbox Build -> Proof Test -> Preview.
- Red-team switch: malicious README inject karo, taint gate build ko block karta hai.
- Chaos control: Kill Worker / Resume Worker — checkpoint se wapas aata hai.
- Audit chain: Tamper Audit dabao, chain red ho jati hai.
- 10 free API slots: 3 live-wired, 7 mock + fallback (keys server-side `.env` me).

## Run karo

Frontend:

```bash
npm install
npm run dev
```

Backend (optional — bina backend ke bhi demo mode me chalega):

```bash
cd backend
pip install -r requirements.txt
python run_dev.py          # http://127.0.0.1:8000
```

Seed demo data (optional, needs Postgres):

```bash
cd backend
$env:DATABASE_URL="postgresql://user:pass@127.0.0.1:5432/reporx"
python -m alembic upgrade head
python -m scripts.seed
```

Poora stack Docker se:

```bash
docker compose up --build  # API :8000, Postgres :5432, Redis :6379
```

Keyless demo check (server chalu hone ke baad):

```bash
cd backend
python -m scripts.demo_check
```

Tests:

```bash
cd backend
$env:PYTHONPATH="."
python -m pytest -q        # bina REPORX_TEST_DATABASE_URL = keyless suite
```

Browser: http://localhost:3000

## 5-minute demo

1. Prompt likho: “Clinic booking app with doctors, slots, patients and invoices”.
2. Analyze & Run dabao. Right panel me spec aur readiness dikhega.
3. Center me nodes ek-ek karke chalenge, wires animate hongi.
4. Kill Worker dabao, phir Resume Worker — log me checkpoint resume dikhega.
5. Red-team switch on karo, dobara Run. Build node failed hoga, proof pending rahega.
6. Tamper Audit dabao — audit chain red.
7. Proof passthrough ke liye attack off karke dobara Run karo, proof badge green.

## Enterprise boundary

Ye sprint me end-to-end working product aur enterprise patterns hain: tenant-ready auth, RLS-ready schema, queue/checkpoint, sandbox caps, egress allowlist, hash-chain audit, fallback API gateway.

Multi-region deployment, full Kubernetes, production-grade org policies aur real payment billing future scope me hain — report me clearly likha gaya hai.

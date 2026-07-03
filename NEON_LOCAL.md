# Neon Local Development Setup

## Prerequisites
- Docker Desktop running
- Neon API Key (project-scoped)

## Quick Start

```bash
docker compose up -d neon qdrant
```

## Connection Details

| Service | Host | Port | User | Password | Database |
|---------|------|------|------|----------|----------|
| **Neon Local** | `ep-jolly-flower-alru2a6p.c-3.eu-central-1.aws.neon.tech` | 5432 | `neon` | `npg` | `neondb` |
| **Qdrant** | `localhost` | 6333 (REST) / 6334 (gRPC) | - | - | - |

## /etc/hosts Required

Neon Local uses SNI-based TLS routing via Envoy. The branch endpoint hostname must resolve to `127.0.0.1`:

```bash
sudo bash -c 'echo "127.0.0.1 ep-jolly-flower-alru2a6p.c-3.eu-central-1.aws.neon.tech" >> /etc/hosts'
```

**Note:** The hostname changes when the container creates a new branch. Check `docker logs stassy-app-neon-1` for the current endpoint.

## How It Works

1. Container starts and creates an **ephemeral branch** of the Neon cloud database
2. Branch is a full copy of production data (copy-on-write, instant)
3. **Envoy** (port 5432) terminates TLS and routes via SNI to **PgBouncer** (port 6432)
4. PgBouncer authenticates with `neon`/`npg` (from `/etc/pgbouncer/userlist.txt`)
5. PgBouncer connects upstream to the Neon cloud compute for the branch
6. Branch is deleted when container stops

## Connection from Node.js

```typescript
import { Pool } from 'pg';

const pool = new Pool({
  host: 'ep-jolly-flower-alru2a6p.c-3.eu-central-1.aws.neon.tech',
  port: 5432,
  user: 'neon',
  password: 'npg',
  database: 'neondb',
  ssl: { rejectUnauthorized: false },
});
```

## Gotchas

- **Auth:** The PgBouncer userlist uses `neon`/`npg`, NOT the cloud credentials (`neondb_owner`/`npg_oB0Dcntf2jRG`). The cloud credentials are used internally by PgBouncer to connect upstream.
- **SSL:** Must use `ssl: { rejectUnauthorized: false }` because Neon Local uses a self-signed certificate.
- **Endpoint changes:** Each `docker compose up` may create a new branch with a different endpoint hostname. Always check logs and update `/etc/hosts` if needed.
- **Data isolation:** Writes on the branch do NOT affect production. The branch is ephemeral.

## Environment Variables (root `.env`)

```
NEON_API_KEY=<your-project-scoped-api-key>
NEON_PROJECT_ID=icy-lake-38102921
```

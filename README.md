# MY ITTC

ITTC's own app for students: fees and payments first, more modules later. Separate from
ITTC Tracker; students come over from Tracker through an Excel export.

| Folder | What |
|---|---|
| `supabase/` | Database: migrations, access rules and their tests ([README](supabase/README.md)) |
| `admin/` | Admin panel, Next.js ([README](admin/README.md)) |
| `android/` | Student app, Kotlin (coming) |

Tests, deploys, Android builds and secret checks run on GitHub Actions: see
[docs/ci-cd.md](docs/ci-cd.md) for what runs and which secrets each environment needs.

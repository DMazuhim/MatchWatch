# Firebase to Supabase staging import

This prepares a private copy of Firebase data in Supabase; it does not switch the app off Firebase yet. The staging tables preserve document paths and JSON so the relational application schema and account-linking step can be built without losing Firestore-only fields.

## 1. Prepare Supabase

1. Rotate any Supabase secret key that was shared outside your password manager.
2. In the Supabase SQL Editor, run `migrations/20261231000000_firebase_import_staging.sql`.
3. Keep the Supabase secret key server-side only. Do not put it in a `VITE_` variable or commit it.

## 2. Export and import from Cloud Shell

The importer can run in Google Cloud Shell, opened from the Firebase Console, so Firestore records do not need to be downloaded to your computer. It uses the active `gcloud` credentials in Cloud Shell.

Clone the repository in Cloud Shell (or upload the project files there), install the Firebase CLI temporarily, then export Firebase Authentication users:

```sh
git clone https://github.com/DMazuhim/MatchWatch.git MatchWatch
cd MatchWatch
npx --yes firebase-tools auth:export firebase-auth-export.json --format=json --project gen-lang-client-0173967059
```

If the export command asks you to authenticate, follow its prompt in Cloud Shell. The signed-in Google account must have permission to export Firebase Authentication users and read the Firestore database.

Set the project URL and the newly rotated Supabase secret key in the Cloud Shell environment. Enter the key at the hidden prompt; do not put it in a command, source file, or `VITE_` variable:

```sh
export SUPABASE_URL="https://rijitzsgzcbgygolwtvv.supabase.co"
read -rsp "New Supabase secret key: " SUPABASE_SECRET_KEY
echo
export SUPABASE_SECRET_KEY
export FIREBASE_AUTH_EXPORT=./firebase-auth-export.json
npm run migrate:firebase:supabase
```

The script reads Firestore through the Google Cloud REST API and sends records directly to the private Supabase staging tables. It does not create an export file of Firestore documents. Keep the Auth export only in Cloud Shell and delete it after validating the import.

The importer reads only UID, email, verification state, display name, photo URL, and provider IDs from the Auth export. It does not import password hashes.

Existing users must authenticate again in Supabase. Passwords are intentionally not migrated; the staged Firebase UID and verified email are retained for the later account-linking step.

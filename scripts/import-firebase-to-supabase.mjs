import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const config = JSON.parse(
  await readFile(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')
);

const projectId = process.env.FIREBASE_PROJECT_ID || config.projectId;
const databaseId = process.env.FIREBASE_DATABASE_ID || config.firestoreDatabaseId;
const authExportPath = process.env.FIREBASE_AUTH_EXPORT;
const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

if (!projectId || !databaseId) {
  throw new Error('Firebase project/database configuration is missing.');
}
if (!authExportPath) {
  throw new Error('Set FIREBASE_AUTH_EXPORT to the path of a Firebase Auth JSON export.');
}
if (!supabaseUrl || !supabaseSecretKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in the local environment.');
}

const authExport = JSON.parse(await readFile(resolve(authExportPath), 'utf8'));
const authUsers = Array.isArray(authExport) ? authExport : authExport.users;
if (!Array.isArray(authUsers)) {
  throw new Error('Firebase Auth export must contain a users array.');
}

function getGoogleAccessToken() {
  const credentialCommands = [
    ['auth', 'application-default', 'print-access-token'],
    ['auth', 'print-access-token'],
  ];
  for (const args of credentialCommands) {
    try {
      const token = execFileSync('gcloud', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
      if (token) return token;
    } catch {
      // Try the next Google CLI credential source.
    }
  }
  throw new Error(
    'Could not get Google credentials. In Cloud Shell, run `gcloud auth login` and retry.'
  );
}
const accessToken = getGoogleAccessToken();

const firestoreBase =
  `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
  `/databases/${encodeURIComponent(databaseId)}/documents`;
const rootCollections = [
  'users',
  'publicProfiles',
  'handles',
  'sharedWantToWatch',
  'friendships',
  'sessionCodes',
  'matchSessions',
  'forumPosts',
  'forumReactions',
  'characterVotes',
  'recommendations',
  'notifications',
  'reports',
  'sharedLists',
  'test',
];
const documents = [];

function apiPath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

async function firestoreRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Firestore API returned ${response.status}: ${body.slice(0, 500)}`);
  }
  return response.status === 204 ? null : response.json();
}

function convertValue(value) {
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) {
    const integer = Number(value.integerValue);
    return Number.isSafeInteger(integer)
      ? integer
      : { __firestoreInteger: value.integerValue };
  }
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('stringValue' in value) return value.stringValue;
  if ('bytesValue' in value) return { __firestoreBytesBase64: value.bytesValue };
  if ('referenceValue' in value) return { __firestoreReference: value.referenceValue };
  if ('geoPointValue' in value) return value.geoPointValue;
  if ('arrayValue' in value) {
    return (value.arrayValue.values || []).map(convertValue);
  }
  if ('mapValue' in value) return convertFields(value.mapValue.fields || {});
  throw new Error('Encountered an unsupported Firestore value type.');
}

function convertFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, convertValue(value)]));
}

function firebaseUidForPath(path) {
  const parts = path.split('/');
  if (parts[0] === 'users') return parts[1] || null;
  return null;
}

async function listDocuments(collectionPath) {
  let pageToken;
  do {
    const url = new URL(`${firestoreBase}/${apiPath(collectionPath)}`);
    url.searchParams.set('pageSize', '500');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const page = await firestoreRequest(url);

    for (const document of page.documents || []) {
      const path = document.name.split('/documents/')[1];
      if (!path) throw new Error('Firestore returned a document without a relative path.');
      documents.push({
        path,
        collection_path: collectionPath,
        document_id: path.split('/').at(-1),
        firebase_uid: firebaseUidForPath(path),
        data: convertFields(document.fields || {}),
      });

      await listSubcollections(path);
    }

    pageToken = page.nextPageToken;
  } while (pageToken);
}

async function listSubcollections(documentPath) {
  let pageToken;
  do {
    const url = new URL(`${firestoreBase}/${apiPath(documentPath)}:listCollectionIds`);
    url.searchParams.set('pageSize', '1000');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const page = await firestoreRequest(url, { method: 'POST', body: '{}' });
    for (const collectionId of page.collectionIds || []) {
      await listDocuments(`${documentPath}/${collectionId}`);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
}

function getProviderIds(user) {
  return (user.providerUserInfo || [])
    .map((provider) => provider.providerId)
    .filter((providerId) => typeof providerId === 'string');
}

const authRows = authUsers
  .filter((user) => typeof user.localId === 'string' && user.localId.length > 0)
  .map((user) => ({
    firebase_uid: user.localId,
    email: typeof user.email === 'string' ? user.email : null,
    email_verified: user.emailVerified === true,
    display_name: typeof user.displayName === 'string' ? user.displayName : null,
    photo_url:
      typeof user.photoUrl === 'string'
        ? user.photoUrl
        : typeof user.photoURL === 'string'
          ? user.photoURL
          : null,
    provider_ids: getProviderIds(user),
  }));

async function upsertRows(table, rows, conflictColumn) {
  const chunkSize = 25;
  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const response = await fetch(
      `${supabaseUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictColumn)}`,
      {
        method: 'POST',
        headers: {
          apikey: supabaseSecretKey,
          Authorization: `Bearer ${supabaseSecretKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(rows.slice(offset, offset + chunkSize)),
      }
    );
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Supabase import into ${table} failed (${response.status}): ${body.slice(0, 500)}`);
    }
  }
}

for (const collectionId of rootCollections) {
  await listDocuments(collectionId);
}

await upsertRows('firebase_import_auth_users', authRows, 'firebase_uid');
await upsertRows('firebase_import_documents', documents, 'path');

console.log(`Imported ${authRows.length} Firebase Auth records (passwords were not copied).`);
console.log(`Imported ${documents.length} Firestore documents into the private staging tables.`);

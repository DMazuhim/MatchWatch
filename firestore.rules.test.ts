/**
 * Static verification checks for Firestore security rules invariants.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');

assert.match(rules, /rules_version = '2';/);
assert.match(rules, /allow read, write: if false;/); // Default deny
assert.match(rules, /email_verified == true/); // Verified email check
assert.match(rules, /isValidId\(/); // Document ID validation
assert.match(rules, /affectedKeys\(\)\.hasOnly\(/); // Strict update allowlist
assert.match(rules, /request\.auth\.uid in resource\.data\.allowedViewerIds/); // Friend-scoped list filter
assert.match(rules, /request\.auth\.uid in resource\.data\.participantIds/); // Participant-scoped list filter
assert.match(rules, /existing\(\)\.status != 'closed'/); // Closed session lock
assert.match(rules, /existsAfter\(/); // Batch consistency check
assert.match(rules, /match \/characterVotes\/\{voteId\}/); // Character votes rules
assert.match(rules, /isValidCharacterVote\(/); // Character vote validation
assert.match(rules, /watchedEpisodesCount/); // Tracked TV episodes count
assert.match(rules, /match \/recommendations\/\{recId\}/); // Recommendations feed
assert.match(rules, /isValidRecommendation\(/); // Recommendation schema validation

console.log('All CineMatch security invariants verified in firestore.rules');

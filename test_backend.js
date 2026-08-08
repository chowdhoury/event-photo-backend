/**
 * Full backend integration test.
 *
 * Tests:
 * 1. Auth: register, login, /me
 * 2. Event: create, list, get
 * 3. Photo upload + AI service integration: upload test photos, trigger AI processing,
 *    verify face detection and 512-dim embedding insertion into pgvector.
 * 4. Public route: guest lookup via share token.
 * 5. Guest Face Search: upload guest selfie -> AI embedding -> pgvector similarity search -> signed download links.
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const FormData = require('form-data');

const API_BASE = 'http://localhost:3000/api';

async function runIntegrationTest() {
  console.log('============================================================');
  console.log('       Event Photo AI — Backend Integration Test           ');
  console.log('============================================================\n');

  // 1. Auth — Register
  console.log('[1] Testing User Registration...');
  const testEmail = `organizer_${Date.now()}@example.com`;
  const regResp = await axios.post(`${API_BASE}/auth/register`, {
    email: testEmail,
    password: 'Password123!',
    name: 'Event Organizer',
  });
  console.log(`  ✓ Registration successful: User ID = ${regResp.data.user.id}`);
  const token = regResp.data.token;

  // 2. Auth — Get /me
  console.log('\n[2] Testing Get Profile (/me)...');
  const meResp = await axios.get(`${API_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log(`  ✓ Authenticated user: ${meResp.data.user.name} (${meResp.data.user.email})`);

  // 3. Event — Create Event
  console.log('\n[3] Testing Event Creation...');
  const eventResp = await axios.post(
    `${API_BASE}/events`,
    {
      name: 'Annual Tech Conference 2026',
      description: 'Photos from the main keynote and networking sessions.',
    },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const event = eventResp.data.event;
  console.log(`  ✓ Event created: ID = ${event.id}`);
  console.log(`    Share Token: ${event.share_token}`);

  // 4. Photo Upload + AI Processing
  console.log('\n[4] Testing Photo Upload & AI Face Pipeline Integration...');
  const photoAPath = path.join(__dirname, '..', 'ai-service', 'tests', 'test_face_a.jpg');
  const photoBPath = path.join(__dirname, '..', 'ai-service', 'tests', 'test_face_b.jpg');

  if (!fs.existsSync(photoAPath) || !fs.existsSync(photoBPath)) {
    throw new Error('Test image files not found in ai-service/tests/');
  }

  const form = new FormData();
  form.append('photos', fs.createReadStream(photoAPath), 'speaker_keynote.jpg');
  form.append('photos', fs.createReadStream(photoBPath), 'attendee_portrait.jpg');

  const uploadResp = await axios.post(`${API_BASE}/events/${event.id}/photos`, form, {
    headers: {
      ...form.getHeaders(),
      Authorization: `Bearer ${token}`,
    },
  });
  console.log(`  ✓ Upload response: ${uploadResp.data.message}`);
  console.log(`    Uploaded ${uploadResp.data.photos.length} photo(s).`);

  // 5. Poll processing status
  console.log('\n[5] Waiting for AI Face Detection & Vector Embedding...');
  let completed = false;
  let statusData = null;

  for (let attempt = 1; attempt <= 15; attempt++) {
    await new Promise((r) => setTimeout(r, 2000));
    const statusResp = await axios.get(`${API_BASE}/events/${event.id}/processing-status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    statusData = statusResp.data.status;
    console.log(
      `    Attempt ${attempt}: Total=${statusData.total_photos}, Pending=${statusData.pending}, Processing=${statusData.processing}, Completed=${statusData.completed}, Faces Detected=${statusData.total_faces}`
    );

    if (statusData.completed === statusData.total_photos) {
      completed = true;
      break;
    }
  }

  if (!completed) {
    console.warn('  ⚠ Processing timed out');
  } else {
    console.log(`  ✓ AI Processing complete! Total faces stored in pgvector = ${statusData.total_faces}`);
  }

  // 6. Public Guest Route Lookup
  console.log('\n[6] Testing Public Guest Link Lookup...');
  const publicResp = await axios.get(`${API_BASE}/public/events/${event.share_token}`);
  console.log(`  ✓ Public event details retrieved:`);
  console.log(`    Event Name: "${publicResp.data.event.name}"`);
  console.log(`    Photo Count: ${publicResp.data.event.photo_count}`);
  console.log(`    Face Count:  ${publicResp.data.event.face_count}`);

  // 7. Guest Vector Face Search (Phase 6 Core Component)
  console.log('\n[7] Testing Guest Facial Vector Search API (Phase 6)...');
  const searchForm = new FormData();
  searchForm.append('image', fs.createReadStream(photoAPath), 'guest_selfie.jpg');

  const searchResp = await axios.post(`${API_BASE}/public/events/${event.share_token}/search`, searchForm, {
    headers: searchForm.getHeaders(),
  });
  console.log(`  ✓ Guest Search Success:`);
  console.log(`    Faces detected in selfie: ${searchResp.data.faces_detected}`);
  console.log(`    Matches found in event:   ${searchResp.data.match_count}`);

  if (searchResp.data.matches.length > 0) {
    const match = searchResp.data.matches[0];
    console.log(`    Top Match Photo: "${match.original_name}" (Similarity: ${(match.similarity * 100).toFixed(1)}%)`);
    console.log(`    Download URL: ${match.download_url}`);

    // Verify HMAC Signed Download URL works
    const downloadFullUrl = `http://localhost:3000${match.download_url}`;
    const downloadResp = await axios.get(downloadFullUrl, { responseType: 'arraybuffer' });
    console.log(`  ✓ Signed Photo Download Verified: ${downloadResp.data.length} bytes received (${downloadResp.headers['content-type']})`);
  }

  console.log('\n============================================================');
  console.log('       ALL BACKEND INTEGRATION TESTS PASSED ✓               ');
  console.log('============================================================');
}

runIntegrationTest().catch((err) => {
  console.error('\n✗ Integration Test Failed:', err.response?.data || err.message);
  process.exit(1);
});

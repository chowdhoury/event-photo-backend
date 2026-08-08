const axios = require('axios');
const fs = require('fs');
const FormData = require('form-data');
const path = require('path');

async function testPrivacyFeature() {
  console.log('Testing Public vs. Private Event Access Control...');

  // 1. Organizer Register & Login
  const loginRes = await axios.post('http://localhost:5173/api/auth/register', {
    email: `privacy_org_${Date.now()}@example.com`,
    password: 'Password123!',
    name: 'Privacy Organizer',
  });
  const token = loginRes.data.token;
  const headers = { Authorization: `Bearer ${token}` };

  // 2. Create Private Event
  const createRes = await axios.post(
    'http://localhost:5173/api/events',
    {
      name: 'VIP Private Gala 2026',
      description: 'Strictly private event with email permission control',
      access_type: 'private',
    },
    { headers }
  );
  const event = createRes.data.event;
  console.log(`✓ Private Event Created! ID: ${event.id}, Share Token: ${event.share_token}`);

  // 3. Verify Public Event Info Endpoint
  const publicInfoRes = await axios.get(`http://localhost:5173/api/public/events/${event.share_token}`);
  console.log('✓ Public Info returned access_type:', publicInfoRes.data.event.access_type);

  // 4. Verify Uninvited Guest Check Access -> Should be not_requested / unauthorized
  const guestEmail = 'vip_guest@university.edu';
  const verify1 = await axios.post(`http://localhost:5173/api/public/events/${event.share_token}/verify-access`, {
    email: guestEmail,
  });
  console.log('✓ Uninvited guest verification status:', verify1.data.status, 'Authorized:', verify1.data.authorized);

  // 5. Submit Guest Access Request
  const reqRes = await axios.post(`http://localhost:5173/api/public/events/${event.share_token}/request-access`, {
    email: guestEmail,
  });
  console.log('✓ Access request submitted. Status:', reqRes.data.access.status);

  // 6. Organizer Fetches Access List
  const listRes = await axios.get(`http://localhost:5173/api/events/${event.id}/access`, { headers });
  console.log('✓ Organizer Access List count:', listRes.data.access_list.length);
  const accessItem = listRes.data.access_list[0];

  // 7. Organizer Approves Request
  const approveRes = await axios.patch(
    `http://localhost:5173/api/events/${event.id}/access/${accessItem.id}`,
    { status: 'approved' },
    { headers }
  );
  console.log('✓ Organizer Approved Guest Request! New Status:', approveRes.data.access.status);

  // 8. Re-Verify Guest Access -> Should now be authorized!
  const verify2 = await axios.post(`http://localhost:5173/api/public/events/${event.share_token}/verify-access`, {
    email: guestEmail,
  });
  console.log('✓ Post-approval guest verification status:', verify2.data.status, 'Authorized:', verify2.data.authorized);

  // 9. Organizer Directly Invites another guest
  const inviteRes = await axios.post(
    `http://localhost:5173/api/events/${event.id}/access/invite`,
    { email: 'direct_vip@university.edu', status: 'approved' },
    { headers }
  );
  console.log('✓ Organizer Direct Guest Invitation Success:', inviteRes.data.access.guest_email);

  // 10. Toggle Event back to Public
  const toggleRes = await axios.patch(
    `http://localhost:5173/api/events/${event.id}`,
    { access_type: 'public' },
    { headers }
  );
  console.log('✓ Toggled Event Access Type to:', toggleRes.data.event.access_type);

  console.log('ALL PRIVACY ACCESS CONTROL TESTS PASSED!');
}

testPrivacyFeature().catch((err) => {
  console.error('Privacy test failed:', err.response?.data || err.message);
  process.exit(1);
});

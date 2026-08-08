const axios = require('axios');

async function testAuthGuestAccessFlow() {
  console.log('Testing Authenticated Guest Access Request & Verification Flow...');

  // 1. Organizer Register & Create Private Event
  const orgLogin = await axios.post('http://localhost:5173/api/auth/register', {
    email: `auth_org_${Date.now()}@example.com`,
    password: 'Password123!',
    name: 'Auth Organizer',
  });
  const orgToken = orgLogin.data.token;
  const orgHeaders = { Authorization: `Bearer ${orgToken}` };

  const eventRes = await axios.post(
    'http://localhost:5173/api/events',
    {
      name: 'Authenticated Guest Private Gala',
      description: 'Only logged in guests can request access',
      access_type: 'private',
    },
    { headers: orgHeaders }
  );
  const event = eventRes.data.event;
  console.log(`✓ Step 1: Created Private Event ID: ${event.id}, Share Token: ${event.share_token}`);

  // 2. Guest Registers & Logins
  const guestEmail = `authenticated_guest_${Date.now()}@university.edu`;
  const guestLogin = await axios.post('http://localhost:5173/api/auth/register', {
    email: guestEmail,
    password: 'Password123!',
    name: 'Authenticated Guest',
  });
  console.log(`✓ Step 2: Guest registered & logged in as: ${guestLogin.data.user.email}`);

  // 3. Guest Submits Access Request using their authenticated user email
  const reqRes = await axios.post(`http://localhost:5173/api/public/events/${event.share_token}/request-access`, {
    email: guestLogin.data.user.email,
  });
  console.log('✓ Step 3: Access Request submitted for authenticated guest! Status:', reqRes.data.access.status);

  // 4. Organizer checks pending requests list
  const accessListRes = await axios.get(`http://localhost:5173/api/events/${event.id}/access`, {
    headers: orgHeaders,
  });
  console.log('✓ Step 4: Organizer pending requests count:', accessListRes.data.access_list.length);

  // 5. Organizer approves the request
  const accessItem = accessListRes.data.access_list[0];
  const approveRes = await axios.patch(
    `http://localhost:5173/api/events/${event.id}/access/${accessItem.id}`,
    { status: 'approved' },
    { headers: orgHeaders }
  );
  console.log('✓ Step 5: Organizer Approved Request! New Status:', approveRes.data.access.status);

  // 6. Guest verifies access again
  const verifyRes = await axios.post(`http://localhost:5173/api/public/events/${event.share_token}/verify-access`, {
    email: guestEmail,
  });
  console.log('✓ Step 6: Guest Verification:', verifyRes.data.status, 'Authorized:', verifyRes.data.authorized);

  if (verifyRes.data.authorized && verifyRes.data.status === 'approved') {
    console.log('🎉 AUTHENTICATED GUEST ACCESS REQUEST FLOW 100% SUCCESS!');
  } else {
    console.error('❌ Failed to verify guest access!');
    process.exit(1);
  }
}

testAuthGuestAccessFlow().catch((err) => {
  console.error('Test error:', err.response?.data || err.message);
  process.exit(1);
});

const axios = require('axios');

async function testEndToEndAccessFlow() {
  console.log('Testing End-to-End Private Event Access Request & Approval Flow...');

  // 1. Organizer Register & Login
  const loginRes = await axios.post('http://localhost:5173/api/auth/register', {
    email: `e2e_org_${Date.now()}@example.com`,
    password: 'Password123!',
    name: 'E2E Organizer',
  });
  const token = loginRes.data.token;
  const headers = { Authorization: `Bearer ${token}` };

  // 2. Create Private Event
  const createRes = await axios.post(
    'http://localhost:5173/api/events',
    {
      name: 'E2E Private Gala 2026',
      description: 'End to end access request test',
      access_type: 'private',
    },
    { headers }
  );
  const event = createRes.data.event;
  console.log(`✓ Step 1: Created Private Event ID: ${event.id}, Share Token: ${event.share_token}`);

  // 3. Uninvited Guest enters email on guest portal
  const guestEmail = 'uninvited_guest@university.edu';
  console.log(`✓ Step 2: Uninvited guest ${guestEmail} enters email on public link...`);

  const reqRes = await axios.post(`http://localhost:5173/api/public/events/${event.share_token}/request-access`, {
    email: guestEmail,
  });
  console.log('✓ Step 3: Access request created successfully! Access Status:', reqRes.data.access.status);

  // 4. Organizer checks access requests list
  const listRes = await axios.get(`http://localhost:5173/api/events/${event.id}/access`, { headers });
  console.log('✓ Step 4: Organizer sees pending requests count:', listRes.data.access_list.length);
  const accessItem = listRes.data.access_list[0];

  // 5. Organizer clicks "Approve"
  const approveRes = await axios.patch(
    `http://localhost:5173/api/events/${event.id}/access/${accessItem.id}`,
    { status: 'approved' },
    { headers }
  );
  console.log('✓ Step 5: Organizer clicked Approve! Status updated to:', approveRes.data.access.status);

  // 6. Guest checks status again / submits email again
  const verifyRes = await axios.post(`http://localhost:5173/api/public/events/${event.share_token}/verify-access`, {
    email: guestEmail,
  });
  console.log('✓ Step 6: Guest re-verification status:', verifyRes.data.status, 'Authorized:', verifyRes.data.authorized);

  if (verifyRes.data.authorized && verifyRes.data.status === 'approved') {
    console.log('🎉 END-TO-END ACCESS REQUEST & APPROVAL FLOW VERIFIED 100% WORKING!');
  } else {
    console.error('❌ Access verification failed!');
    process.exit(1);
  }
}

testEndToEndAccessFlow().catch((err) => {
  console.error('Test error:', err.response?.data || err.message);
  process.exit(1);
});

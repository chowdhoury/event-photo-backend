const axios = require('axios');

async function testFrontendProxy() {
  console.log('Testing Vite Frontend Server & API Proxy...');

  const page = await axios.get('http://localhost:5173/');
  console.log('✓ Vite Frontend Server HTML loaded:', page.data.includes('<div id="root"></div>'));

  const reg = await axios.post('http://localhost:5173/api/auth/register', {
    email: `fe_test_${Date.now()}@example.com`,
    password: 'Password123!',
    name: 'Frontend Test User',
  });
  console.log('✓ Vite Proxy -> Express Backend API works:', reg.data.success);
}

testFrontendProxy().catch((e) => {
  console.error('Error:', e.message);
  process.exit(1);
});

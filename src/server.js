const app = require('./app');
const config = require('./config');

const server = app.listen(config.port, () => {
  console.log(`\n  Event Photo AI — Backend Server`);
  console.log(`  ================================`);
  console.log(`  Port:         ${config.port}`);
  console.log(`  Environment:  ${config.nodeEnv}`);
  console.log(`  AI Service:   ${config.aiServiceUrl}`);
  console.log(`  Storage:      ${config.storagePath}`);
  console.log(`  CORS Origin:  ${config.corsOrigin}`);
  console.log(`  ================================\n`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => process.exit(0));
});

process.on('SIGINT', () => {
  console.log('\nSIGINT received. Shutting down...');
  server.close(() => process.exit(0));
});

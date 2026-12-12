const port = process.env.PORT || (process.env.NODE_ENV === 'production' ? '8000' : '3000');

async function check() {
  const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
    signal: AbortSignal.timeout(3000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await response.json();
  if (result.status !== 'ok') throw new Error('Unexpected health response');
}

check().catch(error => {
  console.error(`Portfolio health check failed: ${error.message}`);
  process.exitCode = 1;
});

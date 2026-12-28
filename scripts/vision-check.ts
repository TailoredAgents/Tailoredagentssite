import { checkVision } from '../lib/assistant/openclaw/vision-check';

checkVision()
  .then((result) => console.log('Vision runtime check', result.engine, result.probe, result.model))
  .catch(() => {
    console.error('Vision runtime check failed. Verify the locked worker install and Node binary.');
    process.exitCode = 1;
  });

/**
 * Publishes the built Windows x64 installers (dist-electron/OURSELL-Setup.exe and
 * optionally dist-electron/OURSELL-Portable.exe) to Cloudflare R2 (when R2_* env vars
 * are set) or an explicit HTTPS URL (--url / --portable-url), and marks Windows as
 * ACTIVE / PUBLISHED in Supabase software_releases & software_platforms.
 *
 * Usage:
 *   node scripts/publish-windows-release.cjs
 *   node scripts/publish-windows-release.cjs --url https://releases.example.com/OURSELL-Setup.exe
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { createClient } = require('@supabase/supabase-js');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--') && i + 1 < argv.length) {
      args[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return args;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toLowerCase();
}

async function main() {
  const root = path.resolve(__dirname, '..');
  loadEnvFile(path.join(root, '.env.local'));
  loadEnvFile(path.join(root, '.env'));

  const args = parseArgs(process.argv);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const version = args.version || pkg.version || '1.0.0';

  const setupPath = path.join(root, 'dist-electron', 'OURSELL-Setup.exe');
  if (!fs.existsSync(setupPath)) {
    console.error('Missing dist-electron/OURSELL-Setup.exe. Run "npm run electron:build:win" first.');
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set to publish to Supabase.');
    process.exit(1);
  }

  const setupSize = fs.statSync(setupPath).size;
  const setupSha256 = sha256File(setupPath);
  const r2Configured = Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME
  );

  let storageKey = null;
  let publicDownloadUrl = args.url || null;

  if (!publicDownloadUrl && !r2Configured) {
    console.error(
      'Neither --url nor Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) are configured.'
    );
    process.exit(1);
  }

  if (r2Configured && !publicDownloadUrl) {
    const s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    });
    storageKey = `releases/windows/x64/${version}/OURSELL-Setup.exe`;
    console.log(`Uploading OURSELL-Setup.exe (${setupSize} bytes) to R2 key ${storageKey}...`);
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: storageKey,
        Body: fs.readFileSync(setupPath),
        ContentType: 'application/vnd.microsoft.portable-executable',
      })
    );
    if (process.env.R2_PUBLIC_URL) {
      publicDownloadUrl = `${process.env.R2_PUBLIC_URL.replace(/\/+$/, '')}/${storageKey}`;
    }
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  await supabase
    .from('software_releases')
    .update({ is_latest: false })
    .eq('platform', 'windows')
    .eq('release_channel', 'STABLE');

  const nowIso = new Date().toISOString();
  const { data: created, error: insertErr } = await supabase
    .from('software_releases')
    .insert({
      product_name: 'OURSELL',
      platform: 'windows',
      architecture: 'x64',
      version,
      release_channel: 'STABLE',
      release_status: 'PUBLISHED',
      package_type: 'EXE',
      file_name: 'OURSELL-Setup.exe',
      file_size: setupSize,
      storage_key: storageKey,
      public_download_url: publicDownloadUrl,
      checksum_sha256: setupSha256,
      minimum_os_version: 'Windows 10 / Windows 11 (64-bit)',
      release_notes: `OURSELL POS v${version} for Windows (x64)`,
      is_latest: true,
      published_at: nowIso,
      created_by: 'cli-release-script',
    })
    .select()
    .single();

  if (insertErr) {
    console.error('Failed to insert software_releases record:', insertErr.message);
    process.exit(1);
  }

  await supabase
    .from('software_platforms')
    .update({
      platform_status: 'ACTIVE',
      latest_stable_release_id: created.id,
      minimum_supported_version: 'Windows 10 / Windows 11 (64-bit)',
    })
    .eq('platform_name', 'windows');

  console.log('Published Windows release:', {
    id: created.id,
    version,
    fileSize: setupSize,
    sha256: setupSha256,
    storageKey,
    publicDownloadUrl,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

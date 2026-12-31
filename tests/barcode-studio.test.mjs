import test from 'node:test';
import assert from 'node:assert/strict';
import JsBarcode from 'jsbarcode';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';

function calcEan13(twelve) {
  const sum = twelve.split('').map(Number).reduce((a, d, i) => a + (i % 2 === 0 ? d : d * 3), 0);
  return (10 - (sum % 10)) % 10;
}
function calcEan8(seven) {
  const sum = seven.split('').map(Number).reduce((a, d, i) => a + (i % 2 === 0 ? d * 3 : d), 0);
  return (10 - (sum % 10)) % 10;
}
function calcUpcA(eleven) {
  const sum = eleven.split('').map(Number).reduce((a, d, i) => a + (i % 2 === 0 ? d * 3 : d), 0);
  return (10 - (sum % 10)) % 10;
}

test('GS1 check digits match real retail barcodes', () => {
  assert.equal(calcEan13('890169355426'), 4);
  assert.equal(calcEan13('890105885143'), 4);
  assert.equal(calcEan8('9638507'), 4);
  assert.equal(calcUpcA('03600029145'), 2);
});

test('JsBarcode produces valid pure-data bar encodings for all 5 standards', () => {
  const cases = [
    ['EAN13', '8901693554264'],
    ['EAN8', '96385074'],
    ['UPC', '036000291452'],
    ['CODE128', 'KITKAT-20-OS'],
    ['CODE39', 'SKU-123A'],
  ];

  for (const [format, val] of cases) {
    const out = {};
    JsBarcode(out, val, { format, displayValue: false, margin: 0 });
    assert.ok(Array.isArray(out.encodings) && out.encodings.length > 0, `${format} returned encodings`);
    const binary = out.encodings.map((e) => e.data).join('');
    assert.ok(/^[01]+$/.test(binary), `${format} contains only 0/1 modules`);
    assert.ok(binary.includes('1') && binary.includes('0'), `${format} has both bars and spaces`);
  }
});

test('jsPDF generates exact-dimension A4 Portrait, A4 Landscape, and 1000-label Thermal PDF quickly', () => {
  // A4 Portrait (210 x 297 mm)
  const portrait = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [210, 297], compress: true });
  assert.equal(Math.round(portrait.internal.pageSize.getWidth()), 210);
  assert.equal(Math.round(portrait.internal.pageSize.getHeight()), 297);

  // A4 Landscape (297 x 210 mm)
  const landscape = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [297, 210], compress: true });
  assert.equal(Math.round(landscape.internal.pageSize.getWidth()), 297);
  assert.equal(Math.round(landscape.internal.pageSize.getHeight()), 210);

  // 1,000 vector barcode labels stress test
  const t0 = performance.now();
  const bulk = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [210, 297], compress: true });
  const enc = {};
  JsBarcode(enc, '8901693554264', { format: 'EAN13', displayValue: false, margin: 0 });
  const bars = enc.encodings.map((e) => e.data).join('');
  const cols = 3, rows = 8, perPage = cols * rows;
  const labelW = (210 - 16 - 6) / 3;
  const labelH = (297 - 20 - 21) / 8;

  for (let i = 0; i < 1000; i++) {
    if (i > 0 && i % perPage === 0) bulk.addPage([210, 297], 'portrait');
    const idx = i % perPage;
    const x = 8 + (idx % cols) * (labelW + 3);
    const y = 10 + Math.floor(idx / cols) * (labelH + 3);
    bulk.setFontSize(8);
    bulk.text('KitKat', x + labelW / 2, y + 4, { align: 'center' });
    const modW = (labelW - 6) / bars.length;
    bulk.setFillColor(0, 0, 0);
    let run = -1;
    for (let m = 0; m <= bars.length; m++) {
      const bit = m < bars.length ? bars[m] : '0';
      if (bit === '1' && run === -1) run = m;
      else if (bit === '0' && run !== -1) {
        bulk.rect(x + 3 + run * modW, y + 6, (m - run) * modW, 11, 'F');
        run = -1;
      }
    }
    bulk.text('Rs.20', x + labelW / 2, y + 22, { align: 'center' });
  }
  const buf = bulk.output('arraybuffer');
  const elapsedMs = performance.now() - t0;
  assert.equal(bulk.getNumberOfPages(), Math.ceil(1000 / 24));
  assert.ok(buf.byteLength > 1000, 'PDF buffer has real content');
  assert.ok(elapsedMs < 10000, `1000-label vector PDF finished quickly (${elapsedMs.toFixed(0)}ms)`);
});

test('JSZip creates collision-free individual label archive', async () => {
  const zip = new JSZip();
  const used = new Map();
  const makeName = (title, code) => {
    const stem = `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}_${code}`;
    const n = (used.get(stem) || 0) + 1;
    used.set(stem, n);
    return n === 1 ? `${stem}.png` : `${stem}_${n}.png`;
  };
  for (let i = 0; i < 15; i++) {
    zip.file(makeName('KitKat', '8901058851434'), Buffer.from(`png-${i}`));
  }
  const out = await zip.generateAsync({ type: 'nodebuffer' });
  const loaded = await JSZip.loadAsync(out);
  const files = Object.keys(loaded.files);
  assert.equal(files.length, 15);
  assert.equal(new Set(files).size, 15);
  assert.ok(files.includes('KitKat_8901058851434.png'));
  assert.ok(files.includes('KitKat_8901058851434_15.png'));
});

test('Barcode Studio migration file and routes exist on disk', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const required = [
    'supabase/migrations/20261231140000_barcode_studio_upgrade.sql',
    'src/lib/barcode-studio/types.ts',
    'src/lib/barcode-studio/layoutEngine.ts',
    'src/lib/barcode-studio/renderEngine.ts',
    'src/lib/barcode-studio/apiClient.ts',
    'src/app/api/barcode-studio/dashboard/route.ts',
    'src/app/api/barcode-studio/products/route.ts',
    'src/app/api/barcode-studio/templates/route.ts',
    'src/app/api/barcode-studio/batches/route.ts',
    'src/app/api/barcode-studio/batches/[id]/route.ts',
    'src/components/barcode-studio/BarcodeStudioShell.tsx',
    'src/components/barcode-studio/FormatSelectorCards.tsx',
    'src/components/barcode-studio/ProductSelectionPanel.tsx',
    'src/components/barcode-studio/LabelSettingsPanel.tsx',
    'src/components/barcode-studio/LivePrintPreview.tsx',
    'src/components/barcode-studio/TemplatesPanel.tsx',
    'src/components/barcode-studio/PrintHistoryPanel.tsx',
    'src/components/barcode-studio/BarcodeSvgLabel.tsx',
    'src/components/barcode-studio/SingleBarcodeAssignModal.tsx',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(process.cwd(), rel)), `Missing ${rel}`);
  }
});

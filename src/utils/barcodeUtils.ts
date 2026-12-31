/**
 * Barcode utilities for strict validation, checksum calculation, encoding,
 * duplicate detection, filename sanitization, and compliant code generation.
 */
import JsBarcode from 'jsbarcode';

export type BarcodeType = 'CODE128' | 'EAN13' | 'EAN8' | 'UPCA' | 'CODE39' | 'QR';
export type StudioBarcodeFormat = 'EAN13' | 'EAN8' | 'UPCA' | 'CODE128' | 'CODE39';
export type BarcodeFormatSelection = 'AUTO' | StudioBarcodeFormat;

export interface StrictValidationResult {
  valid: boolean;
  normalized: string;
  format: StudioBarcodeFormat;
  error?: string;
  warning?: string;
  suggestedCheckDigit?: number;
  correctedValue?: string;
}

export interface BarcodeEncodingSegment {
  data: string; // Binary string of '0' (space) and '1' (bar)
  text: string;
  isGuard: boolean;
  isQuietPad: boolean;
}

export interface EncodedBarcode {
  format: StudioBarcodeFormat;
  value: string;
  segments: BarcodeEncodingSegment[];
  totalModules: number;
  quietZoneModules: number;
}

/**
 * Calculates EAN-13 checksum digit for a 12-digit string
 */
export function calculateEan13CheckDigit(twelveDigits: string): number {
  if (twelveDigits.length < 12) return 0;
  const digits = twelveDigits.slice(0, 12).split('').map(Number);
  const sum = digits.reduce((acc, digit, idx) => {
    return acc + (idx % 2 === 0 ? digit : digit * 3);
  }, 0);
  const remainder = sum % 10;
  return remainder === 0 ? 0 : 10 - remainder;
}

/**
 * Calculates EAN-8 checksum digit for a 7-digit string
 */
export function calculateEan8CheckDigit(sevenDigits: string): number {
  if (sevenDigits.length < 7) return 0;
  const digits = sevenDigits.slice(0, 7).split('').map(Number);
  const sum = digits.reduce((acc, digit, idx) => {
    return acc + (idx % 2 === 0 ? digit * 3 : digit);
  }, 0);
  const remainder = sum % 10;
  return remainder === 0 ? 0 : 10 - remainder;
}

/**
 * Calculates UPC-A checksum digit for an 11-digit string
 */
export function calculateUpcACheckDigit(elevenDigits: string): number {
  if (elevenDigits.length < 11) return 0;
  const digits = elevenDigits.slice(0, 11).split('').map(Number);
  const sum = digits.reduce((acc, digit, idx) => {
    return acc + (idx % 2 === 0 ? digit * 3 : digit);
  }, 0);
  const remainder = sum % 10;
  return remainder === 0 ? 0 : 10 - remainder;
}

/**
 * Strict validation according to the selected symbology standard.
 * Never treats arbitrary text as a valid EAN/UPC and never silently alters a wrong check digit.
 */
export function validateBarcodeStrict(
  type: StudioBarcodeFormat,
  value: string,
  options?: { allowMissingCheckDigit?: boolean }
): StrictValidationResult {
  const clean = (value || '').trim();
  const allowMissing = options?.allowMissingCheckDigit ?? false;

  if (!clean) {
    return {
      valid: false,
      normalized: '',
      format: type,
      error: 'Barcode value is empty.',
    };
  }

  switch (type) {
    case 'EAN13': {
      if (!/^\d+$/.test(clean)) {
        return {
          valid: false,
          normalized: clean,
          format: 'EAN13',
          error: 'EAN-13 accepts digits (0–9) only. Use Code 128 for alphanumeric codes.',
        };
      }
      if (clean.length === 12) {
        const check = calculateEan13CheckDigit(clean);
        const withCheck = clean + check.toString();
        if (allowMissing) {
          return {
            valid: true,
            normalized: withCheck,
            format: 'EAN13',
            warning: `Check digit ${check} appended to form 13-digit EAN-13.`,
            suggestedCheckDigit: check,
            correctedValue: withCheck,
          };
        }
        return {
          valid: false,
          normalized: clean,
          format: 'EAN13',
          error: `EAN-13 requires 13 digits (missing check digit "${check}" → ${withCheck}).`,
          suggestedCheckDigit: check,
          correctedValue: withCheck,
        };
      }
      if (clean.length !== 13) {
        return {
          valid: false,
          normalized: clean,
          format: 'EAN13',
          error: `EAN-13 requires exactly 13 digits (got ${clean.length}).`,
        };
      }
      const expected = calculateEan13CheckDigit(clean.slice(0, 12));
      const actual = Number(clean[12]);
      if (actual !== expected) {
        const corrected = clean.slice(0, 12) + expected.toString();
        return {
          valid: false,
          normalized: clean,
          format: 'EAN13',
          error: `Invalid EAN-13 check digit "${actual}" (expected "${expected}" → ${corrected}).`,
          suggestedCheckDigit: expected,
          correctedValue: corrected,
        };
      }
      return { valid: true, normalized: clean, format: 'EAN13' };
    }

    case 'EAN8': {
      if (!/^\d+$/.test(clean)) {
        return {
          valid: false,
          normalized: clean,
          format: 'EAN8',
          error: 'EAN-8 accepts digits (0–9) only.',
        };
      }
      if (clean.length === 7) {
        const check = calculateEan8CheckDigit(clean);
        const withCheck = clean + check.toString();
        if (allowMissing) {
          return {
            valid: true,
            normalized: withCheck,
            format: 'EAN8',
            warning: `Check digit ${check} appended to form 8-digit EAN-8.`,
            suggestedCheckDigit: check,
            correctedValue: withCheck,
          };
        }
        return {
          valid: false,
          normalized: clean,
          format: 'EAN8',
          error: `EAN-8 requires 8 digits (missing check digit "${check}" → ${withCheck}).`,
          suggestedCheckDigit: check,
          correctedValue: withCheck,
        };
      }
      if (clean.length !== 8) {
        return {
          valid: false,
          normalized: clean,
          format: 'EAN8',
          error: `EAN-8 requires exactly 8 digits (got ${clean.length}).`,
        };
      }
      const expected = calculateEan8CheckDigit(clean.slice(0, 7));
      const actual = Number(clean[7]);
      if (actual !== expected) {
        const corrected = clean.slice(0, 7) + expected.toString();
        return {
          valid: false,
          normalized: clean,
          format: 'EAN8',
          error: `Invalid EAN-8 check digit "${actual}" (expected "${expected}" → ${corrected}).`,
          suggestedCheckDigit: expected,
          correctedValue: corrected,
        };
      }
      return { valid: true, normalized: clean, format: 'EAN8' };
    }

    case 'UPCA': {
      if (!/^\d+$/.test(clean)) {
        return {
          valid: false,
          normalized: clean,
          format: 'UPCA',
          error: 'UPC-A accepts digits (0–9) only.',
        };
      }
      if (clean.length === 11) {
        const check = calculateUpcACheckDigit(clean);
        const withCheck = clean + check.toString();
        if (allowMissing) {
          return {
            valid: true,
            normalized: withCheck,
            format: 'UPCA',
            warning: `Check digit ${check} appended to form 12-digit UPC-A.`,
            suggestedCheckDigit: check,
            correctedValue: withCheck,
          };
        }
        return {
          valid: false,
          normalized: clean,
          format: 'UPCA',
          error: `UPC-A requires 12 digits (missing check digit "${check}" → ${withCheck}).`,
          suggestedCheckDigit: check,
          correctedValue: withCheck,
        };
      }
      if (clean.length !== 12) {
        return {
          valid: false,
          normalized: clean,
          format: 'UPCA',
          error: `UPC-A requires exactly 12 digits (got ${clean.length}).`,
        };
      }
      const expected = calculateUpcACheckDigit(clean.slice(0, 11));
      const actual = Number(clean[11]);
      if (actual !== expected) {
        const corrected = clean.slice(0, 11) + expected.toString();
        return {
          valid: false,
          normalized: clean,
          format: 'UPCA',
          error: `Invalid UPC-A check digit "${actual}" (expected "${expected}" → ${corrected}).`,
          suggestedCheckDigit: expected,
          correctedValue: corrected,
        };
      }
      return { valid: true, normalized: clean, format: 'UPCA' };
    }

    case 'CODE128': {
      if (!/^[\x20-\x7E]+$/.test(clean)) {
        return {
          valid: false,
          normalized: clean,
          format: 'CODE128',
          error: 'Code 128 accepts standard printable ASCII characters (32–126) only.',
        };
      }
      if (clean.length > 80) {
        return {
          valid: false,
          normalized: clean,
          format: 'CODE128',
          error: 'Code 128 value is too long for reliable retail label scanning (max 80 chars).',
        };
      }
      return { valid: true, normalized: clean, format: 'CODE128' };
    }

    case 'CODE39': {
      const upper = clean.toUpperCase();
      if (!/^[0-9A-Z\-\.\ \$\/\+\%]+$/.test(upper)) {
        return {
          valid: false,
          normalized: clean,
          format: 'CODE39',
          error: 'Code 39 accepts uppercase A–Z, digits 0–9, space, and - . $ / + % only.',
        };
      }
      if (clean.length > 48) {
        return {
          valid: false,
          normalized: clean,
          format: 'CODE39',
          error: 'Code 39 value is too long for reliable retail label scanning (max 48 chars).',
        };
      }
      return { valid: true, normalized: upper, format: 'CODE39' };
    }
  }
}

/**
 * Strictly detects a product barcode's true standard without misrepresenting arbitrary IDs as EAN/UPC.
 */
export function detectBarcodeFormat(
  value: string,
  storedHint?: string | null
): StudioBarcodeFormat {
  const clean = (value || '').trim();
  const hint = (storedHint || '').trim().toUpperCase();

  // Honor stored format hint if the value is strictly valid for it
  if (
    (hint === 'EAN13' || hint === 'EAN8' || hint === 'UPCA' || hint === 'CODE128' || hint === 'CODE39') &&
    validateBarcodeStrict(hint, clean).valid
  ) {
    return hint;
  }

  if (/^\d{13}$/.test(clean) && validateBarcodeStrict('EAN13', clean).valid) return 'EAN13';
  if (/^\d{12}$/.test(clean) && validateBarcodeStrict('UPCA', clean).valid) return 'UPCA';
  if (/^\d{8}$/.test(clean) && validateBarcodeStrict('EAN8', clean).valid) return 'EAN8';
  return 'CODE128';
}

/**
 * Resolves the effective barcode symbology & validation status for label preview and export.
 */
export function resolveEffectiveBarcode(
  value: string,
  requestedFormat: BarcodeFormatSelection,
  storedHint?: string | null
): StrictValidationResult {
  const clean = (value || '').trim();
  if (!clean) {
    return {
      valid: false,
      normalized: '',
      format: requestedFormat === 'AUTO' ? 'CODE128' : requestedFormat,
      error: 'Product has no assigned barcode.',
    };
  }

  if (requestedFormat === 'AUTO') {
    const detected = detectBarcodeFormat(clean, storedHint);
    return validateBarcodeStrict(detected, clean);
  }

  return validateBarcodeStrict(requestedFormat, clean);
}

/**
 * Backward-compatible validator preserved for existing POS & inventory modules.
 */
export function validateBarcode(
  type: BarcodeType,
  value: string
): { valid: boolean; normalized: string; error?: string } {
  const clean = (value || '').trim();
  if (!clean) {
    return { valid: false, normalized: '', error: 'Barcode value is required.' };
  }

  if (type === 'QR') {
    return { valid: true, normalized: clean };
  }

  const strict = validateBarcodeStrict(type, clean, { allowMissingCheckDigit: true });
  return {
    valid: strict.valid,
    normalized: strict.normalized,
    error: strict.error,
  };
}

/**
 * Encodes a strictly validated barcode value into exact module bar/space segments via JsBarcode.
 * Works identically in browser and Node.js without requiring a DOM element.
 */
export function encodeBarcodeToSegments(
  format: StudioBarcodeFormat,
  value: string
): EncodedBarcode {
  const check = validateBarcodeStrict(format, value);
  if (!check.valid) {
    throw new Error(check.error || `Invalid ${format} barcode.`);
  }

  const jsFormat = format === 'UPCA' ? 'UPC' : format;
  const output: { encodings?: Array<{ data: string; text?: string }> } = {};

  JsBarcode(output as unknown as Element, check.normalized, {
    format: jsFormat,
    displayValue: false,
    margin: 0,
    valid: (isValid: boolean) => {
      if (!isValid) {
        throw new Error(`Encoder rejected "${check.normalized}" for ${format}.`);
      }
    },
  });

  const rawEncodings = output.encodings || [];
  if (rawEncodings.length === 0) {
    throw new Error(`No bar encoding produced for "${check.normalized}".`);
  }

  const segments: BarcodeEncodingSegment[] = rawEncodings.map((enc) => {
    const data = String(enc.data || '');
    const isAllZeros = /^0+$/.test(data);
    const isShortGuard =
      (format === 'EAN13' || format === 'EAN8' || format === 'UPCA') &&
      !enc.text &&
      (data === '101' || data === '01010');

    return {
      data,
      text: String(enc.text || ''),
      isGuard: isShortGuard,
      isQuietPad: isAllZeros,
    };
  });

  const totalModules = segments.reduce((sum, seg) => sum + seg.data.length, 0);
  // GS1 / ISO quiet zone minimums (in X-module widths)
  const quietZoneModules =
    format === 'EAN13' || format === 'UPCA'
      ? 9
      : format === 'EAN8'
      ? 7
      : 10;

  return {
    format,
    value: check.normalized,
    segments,
    totalModules,
    quietZoneModules,
  };
}

/**
 * Finds duplicate barcode values shared by multiple distinct products.
 */
export function findDuplicateBarcodes(
  products: Array<{ id: string; title: string; barcode?: string | null }>
): Record<string, string[]> {
  const byCode = new Map<string, string[]>();
  for (const p of products) {
    const code = (p.barcode || '').trim();
    if (!code) continue;
    const list = byCode.get(code) || [];
    list.push(p.title);
    byCode.set(code, list);
  }
  const dupes: Record<string, string[]> = {};
  for (const [code, titles] of byCode.entries()) {
    if (titles.length > 1) {
      dupes[code] = titles;
    }
  }
  return dupes;
}

/**
 * Generates an automatically compliant barcode for a given type, checking against existing codes to avoid duplicates.
 */
export function generateCompliantBarcode(
  type: BarcodeType,
  prefix = '890',
  existingCodes?: Set<string>
): string {
  const maxAttempts = 50;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let candidate = '';
    switch (type) {
      case 'EAN13': {
        const cleanPrefix = (prefix.replace(/\D/g, '') || '890').slice(0, 11);
        const remaining = 12 - cleanPrefix.length;
        const min = Math.pow(10, Math.max(0, remaining - 1));
        const max = Math.pow(10, remaining) - 1;
        const rand = remaining > 0 ? Math.floor(min + Math.random() * (max - min)).toString() : '';
        const base12 = (cleanPrefix + rand).slice(0, 12);
        const check = calculateEan13CheckDigit(base12);
        candidate = base12 + check.toString();
        break;
      }
      case 'EAN8': {
        const random7 = Math.floor(1000000 + Math.random() * 9000000).toString();
        const check = calculateEan8CheckDigit(random7);
        candidate = random7 + check.toString();
        break;
      }
      case 'UPCA': {
        const random11 = Math.floor(10000000000 + Math.random() * 89999999999).toString();
        const check = calculateUpcACheckDigit(random11);
        candidate = random11 + check.toString();
        break;
      }
      case 'CODE128': {
        const randomNum = Math.floor(100000 + Math.random() * 900000);
        candidate = `OS-${randomNum}`;
        break;
      }
      case 'CODE39': {
        const randomNum = Math.floor(10000 + Math.random() * 90000);
        candidate = `SKU${randomNum}`;
        break;
      }
      case 'QR': {
        candidate = `OURSELL-PRD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
        break;
      }
    }

    if (!existingCodes || !existingCodes.has(candidate)) {
      return candidate;
    }
  }

  return type === 'CODE128'
    ? `OS-${Date.now().toString().slice(-8)}`
    : type === 'CODE39'
    ? `SKU${Date.now().toString().slice(-7)}`
    : `890${Date.now().toString().slice(-9)}${calculateEan13CheckDigit(`890${Date.now().toString().slice(-9)}`)}`;
}

/**
 * Sanitizes a filename fragment for safe cross-platform ZIP / PNG downloads.
 */
export function sanitizeFilename(raw: string, maxLen = 60): string {
  const cleaned = (raw || 'label')
    .normalize('NFKD')
    .replace(/[\\/:*?"<>|\x00-\x1F]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, maxLen);
  return cleaned || 'label';
}

/**
 * Builds collision-free filenames using product name and barcode number.
 */
export function buildUniqueLabelFilename(
  productName: string,
  barcodeValue: string,
  usedCounts: Map<string, number>,
  ext = 'png'
): string {
  const baseName = sanitizeFilename(productName, 48);
  const baseCode = sanitizeFilename(barcodeValue || 'no-code', 32);
  const stem = `${baseName}_${baseCode}`;
  const seen = (usedCounts.get(stem) || 0) + 1;
  usedCounts.set(stem, seen);
  return seen === 1 ? `${stem}.${ext}` : `${stem}_${seen}.${ext}`;
}

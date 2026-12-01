import { NextRequest, NextResponse } from 'next/server';
import zlib from 'zlib';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import { ParsedDocumentResponse, ParsedPageContent } from '@/lib/types';

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB configurable limit

function isPdfBytes(buf: Uint8Array): boolean {
  if (buf.length < 5) return false;
  const head = Buffer.from(buf.slice(0, 64)).toString('ascii');
  return head.includes('%PDF-');
}

function isZipBytes(buf: Uint8Array): boolean {
  if (buf.length < 4) return false;
  return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

function isOleDocBytes(buf: Uint8Array): boolean {
  if (buf.length < 8) return false;
  return (
    buf[0] === 0xd0 &&
    buf[1] === 0xcf &&
    buf[2] === 0x11 &&
    buf[3] === 0xe0 &&
    buf[4] === 0xa1 &&
    buf[5] === 0xb1 &&
    buf[6] === 0x1a &&
    buf[7] === 0xe1
  );
}

function isImageBytes(buf: Uint8Array): boolean {
  if (buf.length < 4) return false;
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return true;
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return true;
  }
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return true;
  }
  // BMP
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return true;
  }
  // WEBP (RIFF....WEBP)
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true;
  }
  // TIFF
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return true;
  }
  return false;
}

function isPlainTextBytes(buf: Uint8Array): boolean {
  // Check UTF-16 BOM first
  if (
    buf.length >= 2 &&
    ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff))
  ) {
    return true;
  }
  const sample = buf.slice(0, Math.min(buf.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0) return false; // Binary null byte
  }
  return true;
}

function decodeTextBuffer(buf: Uint8Array): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return Buffer.from(buf.slice(2)).toString('utf16le').trim();
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.slice(2));
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const tmp = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = tmp;
    }
    return swapped.toString('utf16le').trim();
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(buf).replace(/^\uFEFF/, '').trim();
}

function htmlTablesAndListsToText(html: string): string {
  let text = html;
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  text = text.replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n$1\n');
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1');
  text = text.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, row) => {
    const cells = Array.from(row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)).map(
      (m) => (m as RegExpMatchArray)[1].replace(/<[^>]+>/g, '').trim()
    );
    return cells.length > 0 ? `\n| ${cells.join(' | ')} |` : '';
  });
  text = text.replace(/<\/p>/gi, '\n');
  text = text.replace(/<\/div>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<[^>]+>/g, '');
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function stripRtfToText(rtf: string): string {
  let out = rtf;
  // Remove header/metadata blocks
  out = out.replace(/\{\\\*\\[^}]*\}/g, ' ');
  out = out.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|object)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, ' ');
  out = out.replace(/\\par[d]?/gi, '\n');
  out = out.replace(/\\line/gi, '\n');
  out = out.replace(/\\tab/gi, '\t');
  out = out.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
  out = out.replace(/\\u(-?\d+)\??/g, (_, code) => {
    const n = parseInt(code, 10);
    return String.fromCharCode(n < 0 ? 65536 + n : n);
  });
  out = out.replace(/\\[a-zA-Z]+-?\d* ?/g, '');
  out = out.replace(/[{}]/g, '');
  return out.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Lightweight ZIP Central Directory reader using Node's built-in zlib
 * so we can inspect ODT content.xml or DOCX text-boxes/headers if needed.
 */
function readZipEntryText(zipBuffer: Buffer, targetFileName: string): string | null {
  try {
    // Find End of Central Directory signature (0x06054b50)
    let eocdOffset = -1;
    const minOffset = Math.max(0, zipBuffer.length - 65557);
    for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
      if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) return null;

    const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
    const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
    let ptr = cdOffset;

    for (let idx = 0; idx < totalEntries && ptr + 46 <= zipBuffer.length; idx++) {
      if (zipBuffer.readUInt32LE(ptr) !== 0x02014b50) break;
      const compression = zipBuffer.readUInt16LE(ptr + 10);
      const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
      const nameLen = zipBuffer.readUInt16LE(ptr + 28);
      const extraLen = zipBuffer.readUInt16LE(ptr + 30);
      const commentLen = zipBuffer.readUInt16LE(ptr + 32);
      const localHeaderOffset = zipBuffer.readUInt32LE(ptr + 42);
      const entryName = zipBuffer
        .slice(ptr + 46, ptr + 46 + nameLen)
        .toString('utf8');

      if (entryName === targetFileName) {
        if (localHeaderOffset + 30 > zipBuffer.length) return null;
        const lNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
        const lExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
        const compressedData = zipBuffer.slice(dataStart, dataStart + compressedSize);
        if (compression === 0) {
          return compressedData.toString('utf8');
        }
        if (compression === 8) {
          return zlib.inflateRawSync(compressedData).toString('utf8');
        }
        return null;
      }

      ptr += 46 + nameLen + extraLen + commentLen;
    }
    return null;
  } catch {
    return null;
  }
}

function extractXmlParagraphText(xml: string): string {
  let text = xml;
  text = text.replace(/<\/(?:w:p|text:p|text:h|w:tr|table:table-row)>/gi, '\n');
  text = text.replace(/<w:br\s*\/?>|<text:line-break\s*\/?>/gi, '\n');
  text = text.replace(/<w:tab\s*\/?>|<text:tab\s*\/?>/gi, ' ');
  text = text.replace(/<[^>]+>/g, '');
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function extractReadableRunsFromLegacyDoc(buf: Buffer): string {
  // Scan for readable UTF-16LE and ASCII text runs in OLE2 .doc files
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i + 1 < buf.length; i += 2) {
    const code = buf.readUInt16LE(i);
    if (
      (code >= 32 && code <= 126) ||
      code === 10 ||
      code === 13 ||
      code === 9
    ) {
      current += code === 13 ? '\n' : String.fromCharCode(code);
    } else {
      if (current.trim().length >= 16 && /[a-zA-Z]{3,}/.test(current)) {
        lines.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 16 && /[a-zA-Z]{3,}/.test(current)) {
    lines.push(current.trim());
  }
  const utf16Text = lines.join('\n').trim();
  if (utf16Text.length >= 40) {
    return utf16Text;
  }

  // Fallback ASCII run scan
  const asciiRuns = buf
    .toString('latin1')
    .match(/[A-Za-z0-9][A-Za-z0-9 ,.;:?!()\[\]\-/'\n\r]{20,}/g);
  if (!asciiRuns) return '';
  return asciiRuns
    .filter(
      (r) =>
        !/Microsoft Word|Root Entry|WordDocument|SummaryInformation|Times New Roman/i.test(
          r
        )
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'No document file was provided.' },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: 'The uploaded file is empty.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `File size exceeds the 15 MB limit (${(
            file.size /
            (1024 * 1024)
          ).toFixed(1)} MB).`,
        },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const lowerName = file.name.toLowerCase();
    const warnings: string[] = [];

    // 1. PDF Document (multi-page text extraction + OCR flagging for scanned pages)
    if (isPdfBytes(bytes)) {
      try {
        const result = await extractText(bytes, { mergePages: false });
        const rawPages = Array.isArray(result.text)
          ? result.text
          : [String(result.text || '')];
        const totalPages = result.totalPages || rawPages.length || 1;

        const pages: ParsedPageContent[] = [];
        for (let i = 0; i < totalPages; i++) {
          const pageText = (rawPages[i] || '').trim();
          const needsOcr = pageText.length < 20;
          pages.push({
            pageNumber: i + 1,
            text: pageText,
            needsOcr,
          });
        }

        const scannedCount = pages.filter((p) => p.needsOcr).length;
        if (scannedCount > 0) {
          warnings.push(
            `${scannedCount} page${
              scannedCount > 1 ? 's appear' : ' appears'
            } to be scanned or image-based. OCR will run automatically in your browser.`
          );
        }

        const combinedText = pages
          .map((p) => `--- Page ${p.pageNumber} ---\n${p.text}`)
          .join('\n\n');

        const payload: ParsedDocumentResponse = {
          fileName: file.name,
          fileSize: file.size,
          fileType: 'PDF',
          pageCount: totalPages,
          pages,
          combinedText,
          warnings,
        };
        return NextResponse.json(payload);
      } catch {
        return NextResponse.json(
          {
            error:
              'Could not read this PDF. It may be corrupted, encrypted, or password-protected.',
          },
          { status: 422 }
        );
      }
    }

    // 2. Uploaded Image File (PNG, JPG, WEBP, GIF, BMP, TIFF -> automatic browser OCR)
    if (isImageBytes(bytes)) {
      const payload: ParsedDocumentResponse = {
        fileName: file.name,
        fileSize: file.size,
        fileType: 'IMAGE',
        pageCount: 1,
        pages: [{ pageNumber: 1, text: '', needsOcr: true }],
        combinedText: '',
        warnings: [
          'Image file detected. Running automatic OCR in your browser to read questions...',
        ],
      };
      return NextResponse.json(payload);
    }

    // 3. DOCX Document (Mammoth HTML + XML text-box fallback)
    if (isZipBytes(bytes) && (lowerName.endsWith('.docx') || lowerName.endsWith('.docm'))) {
      try {
        const buf = Buffer.from(arrayBuffer);
        const htmlResult = await mammoth.convertToHtml({ buffer: buf });
        let extracted = htmlTablesAndListsToText(htmlResult.value);

        // Fallback to raw document.xml (catches Word text boxes / shapes mammoth can skip)
        const docXml = readZipEntryText(buf, 'word/document.xml');
        if (docXml) {
          const xmlText = extractXmlParagraphText(docXml);
          if (xmlText.length > extracted.length + 40) {
            extracted = xmlText;
          }
        }

        if (!extracted) {
          return NextResponse.json(
            {
              error:
                'No readable text was found inside this DOCX file. Try pasting your questions or uploading a PDF/image.',
            },
            { status: 422 }
          );
        }

        const estimatedPages = Math.max(
          1,
          Math.ceil(extracted.split(/\s+/).length / 350)
        );

        const payload: ParsedDocumentResponse = {
          fileName: file.name,
          fileSize: file.size,
          fileType: 'DOCX',
          pageCount: estimatedPages,
          pages: [{ pageNumber: 1, text: extracted, needsOcr: false }],
          combinedText: `--- Page 1 ---\n${extracted}`,
          warnings,
        };
        return NextResponse.json(payload);
      } catch {
        return NextResponse.json(
          {
            error:
              'Could not parse this DOCX document. Make sure it is a valid .docx file.',
          },
          { status: 422 }
        );
      }
    }

    // 4. OpenDocument Text (.odt)
    if (isZipBytes(bytes) && lowerName.endsWith('.odt')) {
      const buf = Buffer.from(arrayBuffer);
      const contentXml = readZipEntryText(buf, 'content.xml');
      const extracted = contentXml ? extractXmlParagraphText(contentXml) : '';
      if (!extracted) {
        return NextResponse.json(
          { error: 'No readable text was found inside this ODT file.' },
          { status: 422 }
        );
      }
      const estimatedPages = Math.max(
        1,
        Math.ceil(extracted.split(/\s+/).length / 350)
      );
      const payload: ParsedDocumentResponse = {
        fileName: file.name,
        fileSize: file.size,
        fileType: 'ODT',
        pageCount: estimatedPages,
        pages: [{ pageNumber: 1, text: extracted, needsOcr: false }],
        combinedText: `--- Page 1 ---\n${extracted}`,
        warnings,
      };
      return NextResponse.json(payload);
    }

    // 5. Legacy Binary Word (.doc)
    if (isOleDocBytes(bytes) && lowerName.endsWith('.doc')) {
      const extracted = extractReadableRunsFromLegacyDoc(Buffer.from(arrayBuffer));
      if (!extracted) {
        return NextResponse.json(
          {
            error:
              'Could not extract text from this legacy .doc binary file. Please re-save as .docx or .pdf and upload again.',
          },
          { status: 422 }
        );
      }
      const estimatedPages = Math.max(
        1,
        Math.ceil(extracted.split(/\s+/).length / 350)
      );
      const payload: ParsedDocumentResponse = {
        fileName: file.name,
        fileSize: file.size,
        fileType: 'DOC',
        pageCount: estimatedPages,
        pages: [{ pageNumber: 1, text: extracted, needsOcr: false }],
        combinedText: `--- Page 1 ---\n${extracted}`,
        warnings: [
          'Extracted text from legacy .doc format. Please verify question text below.',
        ],
      };
      return NextResponse.json(payload);
    }

    // 6. Plain / Structured Text Documents (.txt, .md, .rtf, .html, .csv, .json, .xml, etc.)
    if (isPlainTextBytes(bytes)) {
      const rawDecoded = decodeTextBuffer(bytes);
      if (!rawDecoded) {
        return NextResponse.json(
          { error: 'The uploaded file contains no readable text.' },
          { status: 422 }
        );
      }

      let extracted = rawDecoded;
      let fileType: ParsedDocumentResponse['fileType'] = 'TXT';

      if (lowerName.endsWith('.rtf') || rawDecoded.startsWith('{\\rtf')) {
        extracted = stripRtfToText(rawDecoded);
        fileType = 'RTF';
      } else if (
        lowerName.endsWith('.html') ||
        lowerName.endsWith('.htm') ||
        /<html[\s>]/i.test(rawDecoded.slice(0, 400))
      ) {
        extracted = htmlTablesAndListsToText(rawDecoded);
        fileType = 'HTML';
      } else if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) {
        fileType = 'MD';
      }

      if (!extracted.trim()) {
        return NextResponse.json(
          { error: 'No readable text could be extracted from this file.' },
          { status: 422 }
        );
      }

      const estimatedPages = Math.max(
        1,
        Math.ceil(extracted.split(/\s+/).length / 350)
      );
      const payload: ParsedDocumentResponse = {
        fileName: file.name,
        fileSize: file.size,
        fileType,
        pageCount: estimatedPages,
        pages: [{ pageNumber: 1, text: extracted, needsOcr: false }],
        combinedText: `--- Page 1 ---\n${extracted}`,
        warnings,
      };
      return NextResponse.json(payload);
    }

    return NextResponse.json(
      {
        error:
          'Unsupported binary file format. Upload a PDF, DOCX, DOC, ODT, RTF, TXT, MD, HTML, or image (PNG/JPG/WEBP).',
      },
      { status: 415 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Failed to process the uploaded file.' },
      { status: 500 }
    );
  }
}

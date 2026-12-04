import { ImageResponse } from 'next/og';
import fs from 'node:fs';
import path from 'node:path';
import { HANDWRITING_TEMPLATES, PAPER_TEMPLATES } from '@/lib/templates';

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export default function OpenGraphImage() {
  const logoBytes = fs.readFileSync(
    path.join(process.cwd(), 'public', 'inkscript-logo.jpg')
  );
  const dataUri = `data:image/jpeg;base64,${logoBytes.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#FFFFFF',
          padding: '72px 80px',
          borderBottom: '12px solid #4F46E5',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <div
            style={{
              width: 76,
              height: 76,
              borderRadius: 18,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#4F46E5',
            }}
          >
            <img
              src={dataUri}
              alt="InkScript"
              width={82}
              height={82}
              style={{ width: 82, height: 82, objectFit: 'cover' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span
              style={{
                fontSize: 40,
                fontWeight: 700,
                color: '#172033',
                letterSpacing: '-0.02em',
              }}
            >
              InkScript
            </span>
            <span style={{ fontSize: 20, color: '#64748B' }}>
              Assignment Studio
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div
            style={{
              fontSize: 56,
              fontWeight: 700,
              color: '#172033',
              lineHeight: 1.15,
              letterSpacing: '-0.025em',
            }}
          >
            Turn your assignments into handwritten pages.
          </div>
          <div style={{ fontSize: 26, color: '#64748B', lineHeight: 1.4 }}>
            {`${HANDWRITING_TEMPLATES.length} authentic handwriting styles, ${PAPER_TEMPLATES.length} notebook paper templates, AI answers, and print-ready PDF export.`}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}

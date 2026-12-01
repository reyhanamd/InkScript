import { ImageResponse } from 'next/og';
import fs from 'node:fs';
import path from 'node:path';

export const size = {
  width: 180,
  height: 180,
};

export const contentType = 'image/png';

export default function AppleIcon() {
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
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 40,
          overflow: 'hidden',
          background: '#4F46E5',
        }}
      >
        <img
          src={dataUri}
          alt="InkScript"
          width={190}
          height={190}
          style={{
            width: 190,
            height: 190,
            objectFit: 'cover',
          }}
        />
      </div>
    ),
    {
      ...size,
    }
  );
}

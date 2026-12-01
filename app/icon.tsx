import { ImageResponse } from 'next/og';
import fs from 'node:fs';
import path from 'node:path';

export const size = {
  width: 64,
  height: 64,
};

export const contentType = 'image/png';

export default function Icon() {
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
          borderRadius: 15,
          overflow: 'hidden',
          background: '#4F46E5',
        }}
      >
        <img
          src={dataUri}
          alt="InkScript"
          width={68}
          height={68}
          style={{
            width: 68,
            height: 68,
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

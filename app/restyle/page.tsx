import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import TopNav from '@/components/TopNav';
import Footer from '@/components/Footer';
import HandwritingRestylerClient from '@/components/restyler/HandwritingRestylerClient';

export const metadata: Metadata = {
  title: 'Restyle Handwritten Assignment',
  description:
    'Upload an existing handwritten assignment to clean up text and rewrite it in any target handwriting style, notebook paper, ink color, and page filter.',
};

export default function RestylePage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-[#172033]">
      <TopNav />
      <Suspense
        fallback={
          <div className="mx-auto max-w-[1200px] flex-1 px-4 py-12 text-sm text-[#64748B]">
            Loading handwriting restyler...
          </div>
        }
      >
        <HandwritingRestylerClient />
      </Suspense>
      <Footer />
    </div>
  );
}

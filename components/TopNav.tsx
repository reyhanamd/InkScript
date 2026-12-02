'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';

const NAV_LINKS = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/styles', label: 'Handwriting styles' },
  { href: '/restyle', label: 'Restyle pages' },
  { href: '/assignments', label: 'My assignments' },
  { href: '/settings', label: 'Settings' },
];

export default function TopNav() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="no-print md:sticky md:top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Brand icon & wordmark */}
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 text-[#172033] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4F46E5] rounded-md"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#4F46E5]">
            <Image
              src="/inkscript-logo.jpg"
              alt="InkScript logo"
              width={36}
              height={36}
              referrerPolicy="no-referrer"
              className="h-9 w-9 scale-110 object-cover"
              priority
            />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-semibold tracking-tight text-[17px] text-[#172033] whitespace-nowrap">
              InkScript
            </span>
            <span className="mt-0.5 text-[10px] font-medium tracking-wide text-[#64748B] whitespace-nowrap">
              Assignment Studio
            </span>
          </span>
        </Link>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6"
        >
          {NAV_LINKS.map((link) => {
            const isActive =
              link.href !== '/#how-it-works' && pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors hover:text-[#172033] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4F46E5] rounded ${
                  isActive ? 'text-[#4F46E5]' : 'text-[#64748B]'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary CTA + mobile menu toggle */}
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/workspace"
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#4F46E5] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#4338CA] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5]"
          >
            Create Assignment
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#172033] hover:bg-[#F8FAFC] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#172033] hover:bg-[#F8FAFC]"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/workspace"
              onClick={() => setMobileOpen(false)}
              className="mt-2 inline-flex items-center justify-center rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4338CA]"
            >
              Create Assignment
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}

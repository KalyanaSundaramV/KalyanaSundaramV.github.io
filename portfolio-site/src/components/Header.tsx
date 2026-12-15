import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { PROFILE } from '../data/portfolioData';

const NAV_LINKS = [
  { href: '#track-record', label: 'Shipped Work' },
  { href: '#demo-3d', label: '3D Demo' },
  { href: '#projects', label: 'Projects' },
  { href: '#tools', label: 'Tools' },
  { href: '#experience', label: 'Experience' },
];

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 neo-header">
      <div className="flex h-16 w-full items-center justify-between gap-8 px-4 sm:px-8">
        <a
          href="#top"
          className="font-display text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB]"
        >
          {PROFILE.name}
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#334155]"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#1D4ED8] hover:underline hover:underline-offset-8 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <a
            href={PROFILE.resumePdf}
            target="_blank"
            rel="noopener noreferrer"
            className="neo-btn-primary hidden sm:inline-flex items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            Download Resume
          </a>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="neo-button inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#0F172A] md:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-[#D5DEE9] bg-[#E9EEF4] px-6 py-4 shadow-lg md:hidden"
        >
          <div className="flex flex-col gap-2.5">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="neo-button rounded-xl px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:text-[#1D4ED8]"
              >
                {link.label}
              </a>
            ))}
            <a
              href={PROFILE.resumePdf}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileOpen(false)}
              className="neo-btn-primary mt-1 inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
            >
              Download Resume (PDF)
            </a>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

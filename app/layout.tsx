import type { Metadata } from 'next';
import {
  Plus_Jakarta_Sans,
  DM_Sans,
  JetBrains_Mono,
  Caveat,
  Patrick_Hand,
  Kalam,
  Indie_Flower,
  Shadows_Into_Light,
  Architects_Daughter,
  Gloria_Hallelujah,
  Homemade_Apple,
  Reenie_Beanie,
  Satisfy,
  Handlee,
  Sedgwick_Ave,
  Edu_NSW_ACT_Foundation,
  Bad_Script,
  Coming_Soon,
  Dancing_Script,
  Just_Another_Hand,
  Covered_By_Your_Grace,
  Nothing_You_Could_Do,
  Mali,
  Courgette,
} from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

const caveat = Caveat({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hw-caveat',
});

const patrickHand = Patrick_Hand({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-patrick',
});

const kalam = Kalam({
  subsets: ['latin'],
  weight: ['300', '400', '700'],
  variable: '--font-hw-kalam',
});

const indieFlower = Indie_Flower({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-indie',
});

const shadowsIntoLight = Shadows_Into_Light({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-shadows',
});

const architectsDaughter = Architects_Daughter({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-architects',
});

const gloriaHallelujah = Gloria_Hallelujah({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-gloria',
});

const homemadeApple = Homemade_Apple({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-homemade',
});

const reenieBeanie = Reenie_Beanie({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-reenie',
});

const satisfy = Satisfy({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-satisfy',
});

const handlee = Handlee({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-handlee',
});

const sedgwickAve = Sedgwick_Ave({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-sedgwick',
});

const eduNsw = Edu_NSW_ACT_Foundation({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hw-edu',
});

const badScript = Bad_Script({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-badscript',
});

const comingSoon = Coming_Soon({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-comingsoon',
});

const dancingScript = Dancing_Script({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-hw-dancing',
});

const justAnotherHand = Just_Another_Hand({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-justhand',
});

const coveredByYourGrace = Covered_By_Your_Grace({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-covered',
});

const nothingYouCouldDo = Nothing_You_Could_Do({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-nothing',
});

const mali = Mali({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-hw-mali',
});

const courgette = Courgette({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-hw-courgette',
});

const fontClasses = [
  plusJakarta.variable,
  dmSans.variable,
  jetbrainsMono.variable,
  caveat.variable,
  patrickHand.variable,
  kalam.variable,
  indieFlower.variable,
  shadowsIntoLight.variable,
  architectsDaughter.variable,
  gloriaHallelujah.variable,
  homemadeApple.variable,
  reenieBeanie.variable,
  satisfy.variable,
  handlee.variable,
  sedgwickAve.variable,
  eduNsw.variable,
  badScript.variable,
  comingSoon.variable,
  dancingScript.variable,
  justAnotherHand.variable,
  coveredByYourGrace.variable,
  nothingYouCouldDo.variable,
  mali.variable,
  courgette.variable,
].join(' ');

export const metadata: Metadata = {
  title: {
    default: 'InkScript — AI Assignment to Handwriting Studio',
    template: '%s | InkScript',
  },
  applicationName: 'InkScript',
  description:
    'Convert assignment questions into realistic handwritten-style assignment PDFs with AI answers, notebook templates, and intelligent page fitting.',
  authors: [{ name: 'Rehan Ahmad', url: 'https://github.com/reyhanamd' }],
  openGraph: {
    siteName: 'InkScript',
    title: 'InkScript — AI Assignment to Handwriting Studio',
    description:
      'Convert assignment questions into formatted handwritten-style assignment PDFs.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'InkScript — AI Assignment to Handwriting Studio',
    description:
      'Convert assignment questions into formatted handwritten-style assignment PDFs.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontClasses}>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-white text-[#172033] antialiased selection:bg-indigo-100 selection:text-indigo-900"
      >
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Noto_Nastaliq_Urdu, Poppins } from "next/font/google";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-sans",
});
const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-urdu",
});
export const metadata: Metadata = {
  title: "ShifaCare Family Clinic — AI Clinic Booking Assistant",
  description: "Book, reschedule or cancel clinic appointments by chat. AI understands, code decides.",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${poppins.variable} ${nastaliq.variable}`}>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bookings",
  description: "Room booking app built by the agentic software factory",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

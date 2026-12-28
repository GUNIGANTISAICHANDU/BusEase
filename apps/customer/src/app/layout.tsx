import "../../../../shared/base.css";
import "./style.css";
import type { Metadata } from "next";
import { CustomerSession } from "./session";
export const metadata: Metadata = {
  title: "BusEase — Your Journey, Made Easy.",
  description: "Find and book your next bus journey with BusEase.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <CustomerSession>{children}</CustomerSession>
      </body>
    </html>
  );
}

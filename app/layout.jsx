import "./globals.css";

export const metadata = {
  title: "HostelHub | Find your student hostel",
  description:
    "Discover verified student hostels around Busitema University. Compare rooms and semester rates.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

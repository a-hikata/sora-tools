import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OrbitCalc — 衛星回線計算 | sora-tools",
  description:
    "大学衛星・高専・CanSatチームのための無料リンクバジェット計算機。全式公開・ブラウザ完結・入力データ非送信。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

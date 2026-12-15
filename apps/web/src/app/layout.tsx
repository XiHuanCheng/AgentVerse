import type { Metadata } from "next";
import "./globals.css";
import "../workbench/workbench.css";
import "../workbench/resources.css";
import "@copilotkit/react-core/v2/styles.css";
import "../workbench/chat-theme.css";

export const metadata: Metadata = {
  title: {
    default: "AgentVerse",
    template: "%s · AgentVerse",
  },
  description: "AgentVerse · 跨境电商一站式 AI 工作台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}

"use client";

import { DataLab } from "../features/datalab";
import { LocaleProvider } from "../i18n/locale-context";
import { DataTaskIdentityProvider } from "./identity";
import { AgentVerseShell } from "./Shell";

// Keep the data session provider mounted when switching modules so streams,
// pending approvals and unsent drafts survive hash navigation.
export default function WorkbenchApp() {
  return (
    <LocaleProvider>
      <DataTaskIdentityProvider>
        <DataLab shell={AgentVerseShell} />
      </DataTaskIdentityProvider>
    </LocaleProvider>
  );
}

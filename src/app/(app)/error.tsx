"use client";
import * as React from "react";
import Link from "next/link";
import { AlertOctagon, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";

/** Keeps the shell usable if a single page crashes; the error is logged for diagnosis. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => { console.error("Page error", error); }, [error]);
  return (
    <Card className="mx-auto mt-10 max-w-lg p-6 text-center">
      <AlertOctagon className="mx-auto h-10 w-10 text-danger" />
      <h1 className="mt-3 text-lg font-semibold">Something went wrong on this page</h1>
      <p className="mt-1 text-sm text-muted">Your data is safe. Try again, or go back to the dashboard.{error.digest ? ` (ref ${error.digest})` : ""}</p>
      <div className="mt-4 flex justify-center gap-2"><Button onClick={reset}><RotateCcw className="h-4 w-4" />Try again</Button><Link href="/dashboard"><Button variant="outline">Dashboard</Button></Link></div>
    </Card>
  );
}

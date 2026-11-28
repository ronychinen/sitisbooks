"use client";
import { useEffect } from "react";
import { trackBookView } from "@/lib/views";

export default function TrackBookView({ bookKey }: { bookKey: string }) {
  useEffect(() => { trackBookView(bookKey); }, [bookKey]);
  return null;
}

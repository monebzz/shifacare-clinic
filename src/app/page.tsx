"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { me, roleHome } from "@/lib/api";
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    me().then((s) => router.replace(roleHome(s.user.role))).catch(() => router.replace("/login"));
  }, [router]);
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-teal-700" aria-label="Loading" />
    </main>
  );
}

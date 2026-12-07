"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { AdminShell } from "@/components/layout/admin-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface BannerRow {
  id: string;
  title: string;
  subtitle: string | null;
  ctaUrl: string;
  placement: string;
  isActive: boolean;
}

export default function AdminBannersPage() {
  const [banners, setBanners] = useState<BannerRow[]>([]);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [imageUrl, setImageUrl] = useState("https://images.unsplash.com/photo-1436491865332-7a61a109cc05");
  const [ctaUrl, setCtaUrl] = useState("/flights/search?from=DEL&to=DXB");

  async function load() {
    const res = await fetch("/api/v1/admin/banners");
    const json = (await res.json()) as { data?: { banners: BannerRow[] } };
    if (json.data?.banners) setBanners(json.data.banners);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/admin/banners")
      .then((res) => res.json())
      .then((json: { data?: { banners: BannerRow[] } }) => {
        if (!cancelled && json.data?.banners) setBanners(json.data.banners);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const now = new Date();
    const later = new Date(now.getTime() + 60 * 86400_000);
    await fetch("/api/v1/admin/banners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        subtitle,
        imageUrl,
        ctaUrl,
        validFrom: now.toISOString(),
        validTo: later.toISOString(),
      }),
    });
    setTitle("");
    setSubtitle("");
    await load();
  }

  async function remove(id: string) {
    await fetch(`/api/v1/admin/banners?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  }

  return (
    <AdminShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Promotional Banners</h1>
        <form onSubmit={handleCreate} className="rounded-2xl border bg-white p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input placeholder="Banner Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <Input placeholder="Subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
          <Input placeholder="Image URL" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} required />
          <Input placeholder="Target URL" value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} required />
          <Button type="submit" variant="accent" className="sm:col-span-2 w-fit">Publish Banner</Button>
        </form>

        <div className="space-y-3">
          {banners.map((b) => (
            <div key={b.id} className="rounded-2xl border bg-white p-4 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900">{b.title}</div>
                <div className="text-xs text-slate-500">{b.subtitle} · CTA: {b.ctaUrl}</div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => remove(b.id)}>
                <Trash2 className="h-4 w-4 text-red-500" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}


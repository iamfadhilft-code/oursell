import React from 'react';
import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import FoodDashStorefront from '@/components/storefront/FoodDashStorefront';
import { StorefrontPayload } from '@/types/storefront';

export const dynamic = 'force-dynamic';

export default async function PublicStoreHomepage({
  params,
}: {
  params: Promise<{ storeSlug: string }>;
}) {
  const { storeSlug } = await params;
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return (
      <div className="min-h-screen bg-[#FFF8ED] flex items-center justify-center p-6 text-center">
        <div className="bg-white rounded-[18px] p-8 max-w-md shadow-md space-y-3">
          <h1 className="text-xl font-black text-[#1F1F1F]">Service Temporarily Unavailable</h1>
          <p className="text-sm text-neutral-600">Unable to connect to store database.</p>
          <Link href="/stores" className="inline-block px-5 py-2 rounded-full bg-[#25A56A] text-white text-xs font-bold">
            Browse Stores
          </Link>
        </div>
      </div>
    );
  }

  const { data } = await (supabase as any).rpc('rpc_get_public_storefront', {
    p_store_slug: storeSlug,
  });

  if (!data?.found) {
    return (
      <div className="min-h-screen bg-[#FFF8ED] flex items-center justify-center p-6 text-center">
        <div className="bg-white rounded-[18px] p-8 max-w-md shadow-md space-y-4">
          <h1 className="text-2xl font-black text-[#1F1F1F]">Store Not Found</h1>
          <p className="text-sm text-neutral-600">
            {data?.error || 'This storefront is unavailable or has been deactivated.'}
          </p>
          <Link href="/stores" className="inline-block px-5 py-2.5 rounded-full bg-[#25A56A] text-white text-xs font-bold">
            View Available Stores
          </Link>
        </div>
      </div>
    );
  }

  return <FoodDashStorefront payload={data as StorefrontPayload} initialView="home" />;
}

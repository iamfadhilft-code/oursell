import React from 'react';
import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import FoodDashStorefront from '@/components/storefront/FoodDashStorefront';
import { StorefrontPayload, StoreTableInfo } from '@/types/storefront';

export const dynamic = 'force-dynamic';

export default async function TableQrOrderingPage({
  params,
}: {
  params: Promise<{ storeSlug: string; token: string }>;
}) {
  const { storeSlug, token } = await params;
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return (
      <div className="min-h-screen bg-[#FFF8ED] flex items-center justify-center p-6 text-center">
        <p className="text-sm font-bold text-[#1F1F1F]">Store database unavailable.</p>
      </div>
    );
  }

  const [{ data: storeData }, { data: tableData }] = await Promise.all([
    (supabase as any).rpc('rpc_get_public_storefront', { p_store_slug: storeSlug }),
    (supabase as any).rpc('rpc_resolve_table_qr', { p_store_slug: storeSlug, p_table_token: token }),
  ]);

  if (!storeData?.found || !tableData?.valid || !tableData?.table) {
    return (
      <div className="min-h-screen bg-[#FFF8ED] flex items-center justify-center p-6 text-center">
        <div className="bg-white rounded-[18px] p-8 max-w-md shadow-md space-y-4">
          <h1 className="text-2xl font-black text-[#1F1F1F]">Invalid Table QR Code</h1>
          <p className="text-sm text-neutral-600">
            {tableData?.error || storeData?.error || 'This table QR token does not match an active dining table.'}
          </p>
          <Link
            href={`/store/${encodeURIComponent(storeSlug)}`}
            className="inline-block px-5 py-2.5 rounded-full bg-[#25A56A] text-white text-xs font-bold"
          >
            Open Store Homepage
          </Link>
        </div>
      </div>
    );
  }

  return (
    <FoodDashStorefront
      payload={storeData as StorefrontPayload}
      initialView="menu"
      lockedTable={tableData.table as StoreTableInfo}
      tableQrToken={token}
    />
  );
}

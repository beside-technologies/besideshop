// Supabase Edge Function: track-shipment
// Public DHL-style order shipment tracker verified by Order Reference + Account Email.
// Never exposes prices, invoices, customer phone/address, or private Cloudinary files.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders } from '../_shared/cors.ts';

interface TrackRequestBody {
  orderReference?: string;
  email?: string;
}

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = (ipHits.get(ip) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, prev);
    return true;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  return false;
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req.headers.get('origin'), Deno.env.get('ALLOWED_ORIGINS'));

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const forwarded = req.headers.get('x-forwarded-for') ?? 'unknown';
    const clientIp = forwarded.split(',')[0].trim() || 'unknown';
    if (isRateLimited(clientIp)) {
      return new Response(
        JSON.stringify({ error: 'Too many tracking requests. Please wait a few minutes and try again.' }),
        {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const body = (await req.json()) as TrackRequestBody;
    const reference = String(body.orderReference ?? '').trim().toUpperCase();
    const email = String(body.email ?? '').trim().toLowerCase();

    if (!/^BS-ORD-\d{3,12}$/.test(reference)) {
      return new Response(
        JSON.stringify({ error: 'Enter a valid BesideShop order reference (for example, BS-ORD-100001).' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return new Response(
        JSON.stringify({ error: 'Enter the email address used on your BesideShop account.' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Tracking service is not configured.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const { data: orderRow } = await adminClient
      .from('orders')
      .select(
        'id, reference, user_id, status, is_custom_production, shipping_mode, delivery_city, origin_country, origin_warehouse_location, carrier_name, tracking_number, estimated_arrival_date, warehouse_received_at, departed_origin_at, arrived_nigeria_at, created_at, updated_at'
      )
      .eq('reference', reference)
      .maybeSingle();

    const notFoundResponse = () =>
      new Response(
        JSON.stringify({
          error: 'No shipment matched that order reference and email address.',
        }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );

    if (!orderRow) {
      return notFoundResponse();
    }

    const { data: profileRow } = await adminClient
      .from('profiles')
      .select('email')
      .eq('id', orderRow.user_id)
      .maybeSingle();

    if (!profileRow?.email || profileRow.email.trim().toLowerCase() !== email) {
      return notFoundResponse();
    }

    const { data: milestoneRows } = await adminClient
      .from('order_milestones')
      .select('id, stage, title, summary, occurred_at')
      .eq('order_id', orderRow.id)
      .eq('is_customer_visible', true)
      .order('occurred_at', { ascending: false });

    return new Response(
      JSON.stringify({
        shipment: {
          reference: orderRow.reference,
          status: orderRow.status,
          is_custom_production: orderRow.is_custom_production,
          shipping_mode: orderRow.shipping_mode,
          delivery_city: orderRow.delivery_city,
          origin_country: orderRow.origin_country ?? null,
          origin_warehouse_location: orderRow.origin_warehouse_location ?? null,
          carrier_name: orderRow.carrier_name ?? null,
          tracking_number: orderRow.tracking_number ?? null,
          estimated_arrival_date: orderRow.estimated_arrival_date ?? null,
          warehouse_received_at: orderRow.warehouse_received_at ?? null,
          departed_origin_at: orderRow.departed_origin_at ?? null,
          arrived_nigeria_at: orderRow.arrived_nigeria_at ?? null,
          created_at: orderRow.created_at,
          updated_at: orderRow.updated_at,
        },
        milestones: milestoneRows ?? [],
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to look up shipment';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

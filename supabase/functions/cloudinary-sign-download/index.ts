// Supabase Edge Function: cloudinary-sign-download
// Verifies Postgres RLS access on the requested record and returns a short-lived signed Cloudinary URL.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  buildCloudinaryPrivateDownloadUrl,
  CloudinaryResourceType,
} from '../_shared/cloudinary.ts';
import { buildCorsHeaders } from '../_shared/cors.ts';

type DownloadSourceTable =
  | 'attachments'
  | 'evidence'
  | 'kyb_submissions'
  | 'kyb_documents'
  | 'payments'
  | 'invoices'
  | 'receipts'
  | 'expenditure_documents';

interface SignDownloadBody {
  table: DownloadSourceTable;
  recordId: string;
  asAttachment?: boolean;
}

const ALLOWED_TABLES: readonly DownloadSourceTable[] = [
  'attachments',
  'evidence',
  'kyb_submissions',
  'kyb_documents',
  'payments',
  'invoices',
  'receipts',
  'expenditure_documents',
];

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
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Missing bearer token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME') ?? '';
    const apiKey = Deno.env.get('CLOUDINARY_API_KEY') ?? '';
    const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET') ?? '';

    if (!supabaseUrl || !supabaseAnonKey || !cloudName || !apiKey || !apiSecret) {
      return new Response(JSON.stringify({ error: 'Storage download service is not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as Partial<SignDownloadBody>;
    if (!body.table || !ALLOWED_TABLES.includes(body.table) || !body.recordId) {
      return new Response(JSON.stringify({ error: 'Invalid file lookup parameters' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Query runs under the caller's JWT, so Postgres RLS denies access to any other customer's record
    let publicId: string | null = null;
    let resourceType: CloudinaryResourceType = 'image';
    let format: string | undefined;

    if (body.table === 'payments') {
      const { data } = await supabase
        .from('payments')
        .select('proof_cloudinary_public_id, proof_cloudinary_resource_type, proof_original_filename')
        .eq('id', body.recordId)
        .maybeSingle();

      if (data?.proof_cloudinary_public_id) {
        publicId = data.proof_cloudinary_public_id;
        resourceType = (data.proof_cloudinary_resource_type as CloudinaryResourceType) ?? 'image';
        format = data.proof_original_filename?.split('.').pop()?.toLowerCase();
      }
    } else {
      const selectCols =
        body.table === 'invoices' || body.table === 'receipts'
          ? 'cloudinary_public_id, cloudinary_resource_type'
          : 'cloudinary_public_id, cloudinary_resource_type, original_filename';

      const { data } = await supabase
        .from(body.table)
        .select(selectCols)
        .eq('id', body.recordId)
        .maybeSingle();

      const row = data as {
        cloudinary_public_id?: string | null;
        cloudinary_resource_type?: CloudinaryResourceType | null;
        original_filename?: string | null;
      } | null;

      if (row?.cloudinary_public_id) {
        publicId = row.cloudinary_public_id;
        resourceType = row.cloudinary_resource_type ?? 'image';
        format = row.original_filename?.split('.').pop()?.toLowerCase();
      }
    }

    if (!publicId) {
      return new Response(JSON.stringify({ error: 'File not found or not accessible' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const signed = await buildCloudinaryPrivateDownloadUrl({
      cloudName,
      apiKey,
      apiSecret,
      publicId,
      resourceType,
      format,
      attachment: Boolean(body.asAttachment),
      ttlSeconds: 300,
    });

    return new Response(JSON.stringify(signed), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to sign download URL';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

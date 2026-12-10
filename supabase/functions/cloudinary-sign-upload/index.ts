// Supabase Edge Function: cloudinary-sign-upload
// Issues short-lived signed upload parameters for Cloudinary authenticated private delivery.
// CLOUDINARY_API_SECRET stays strictly server-side in Supabase Edge Function secrets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  createSignedUploadPayload,
  UPLOAD_PURPOSE_POLICIES,
  UploadPurpose,
} from '../_shared/cloudinary.ts';
import { buildCorsHeaders } from '../_shared/cors.ts';

interface SignUploadBody {
  purpose: UploadPurpose;
  recordId: string;
  filename: string;
  mimeType: string;
  byteSize: number;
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
      return new Response(JSON.stringify({ error: 'Storage signing service is not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Caller-scoped Supabase client automatically enforces Postgres RLS & RBAC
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

    const body = (await req.json()) as Partial<SignUploadBody>;
    if (
      !body.purpose ||
      !body.recordId ||
      !body.filename ||
      !body.mimeType ||
      typeof body.byteSize !== 'number'
    ) {
      return new Response(JSON.stringify({ error: 'Missing required upload fields' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const policy = UPLOAD_PURPOSE_POLICIES[body.purpose];
    if (!policy) {
      return new Response(JSON.stringify({ error: 'Unsupported upload purpose' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Staff-only upload purposes must satisfy RBAC role checks
    if (policy.staffOnlyRoles && policy.staffOnlyRoles.length > 0) {
      const { data: staffRow } = await supabase
        .from('staff')
        .select('role, is_active')
        .eq('user_id', authData.user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (!staffRow || !policy.staffOnlyRoles.includes(staffRow.role)) {
        return new Response(JSON.stringify({ error: 'Staff role does not allow this upload type' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // Verify caller owns or has RLS visibility on the target parent record before issuing a signature
    if (body.purpose === 'kyb_document') {
      const { data: org } = await supabase
        .from('organizations')
        .select('id')
        .eq('id', body.recordId)
        .maybeSingle();
      if (!org) {
        return new Response(JSON.stringify({ error: 'Organization not found or not accessible' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    } else if (body.purpose === 'expenditure_document') {
      const { data: bill } = await supabase
        .from('expenditure_requests')
        .select('id')
        .eq('id', body.recordId)
        .maybeSingle();
      if (!bill) {
        return new Response(JSON.stringify({ error: 'Expenditure bill not found or not accessible' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    } else if (
      body.purpose === 'payment_proof' ||
      body.purpose === 'inspection_evidence' ||
      body.purpose === 'invoice_pdf' ||
      body.purpose === 'receipt_pdf'
    ) {
      const { data: order } = await supabase
        .from('orders')
        .select('id')
        .eq('id', body.recordId)
        .maybeSingle();
      if (!order) {
        return new Response(JSON.stringify({ error: 'Order not found or not accessible' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    } else {
      // request_reference, artwork, spec_sheet, chat_attachment (parent can be request or order)
      const [{ data: reqRow }, { data: ordRow }] = await Promise.all([
        supabase.from('requests').select('id').eq('id', body.recordId).maybeSingle(),
        supabase.from('orders').select('id').eq('id', body.recordId).maybeSingle(),
      ]);
      if (!reqRow && !ordRow) {
        return new Response(JSON.stringify({ error: 'Target request or order not accessible' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const signed = await createSignedUploadPayload({
      cloudName,
      apiKey,
      apiSecret,
      purpose: body.purpose,
      recordId: body.recordId,
      filename: body.filename,
      mimeType: body.mimeType,
      byteSize: body.byteSize,
    });

    return new Response(JSON.stringify(signed), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to sign upload';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

// CampusEats Backend API
// Runs on Cloudflare Workers — globally distributed, zero cold start

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json',
};

export default {
  async fetch(request, env) {

    // Handle browser preflight requests
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {

      // ── Health Check ──────────────────────────────────────
      if (path === '/api/health') {
        return new Response(JSON.stringify({
          status: 'ok',
          service: 'CampusEats API',
          cloud: 'Cloudflare Workers',
          timestamp: new Date().toISOString()
        }), { headers: CORS_HEADERS });
      }

      // ── Get All Menu Items ────────────────────────────────
      if (path === '/api/menu' && request.method === 'GET') {
        const response = await fetch(
          `${env.SUPABASE_URL}/rest/v1/menu_items?is_available=eq.true&select=*&order=id`,
          {
            headers: {
              'apikey': env.SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${env.SUPABASE_ANON_KEY}`,
            }
          }
        );
        const data = await response.json();
        return new Response(
          JSON.stringify({ success: true, count: data.length, data }),
          { headers: CORS_HEADERS }
        );
      }

      // ── Place New Order ───────────────────────────────────
      if (path === '/api/orders' && request.method === 'POST') {
        const body = await request.json();
        const { userId, userName, items, subtotal, total, paymentMethod } = body;

        // Validate required fields
        if (!items || !total || !paymentMethod) {
          return new Response(
            JSON.stringify({ success: false, error: 'Missing required fields' }),
            { status: 400, headers: CORS_HEADERS }
          );
        }

        // Generate unique order ID
        const now = new Date();
        const datePart = now.getFullYear().toString().slice(-2) +
          String(now.getMonth() + 1).padStart(2, '0') +
          String(now.getDate()).padStart(2, '0');
        const timePart = String(now.getHours()).padStart(2, '0') +
          String(now.getMinutes()).padStart(2, '0');
        const randPart = Math.random().toString(36).substr(2, 3).toUpperCase();
        const orderId = `CE${datePart}${timePart}${randPart}`;

        // Calculate pickup time — 15 minutes from now
        const pickupDate = new Date(now.getTime() + 15 * 60 * 1000);
        const pickupTime = pickupDate.toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        });

        // Save order to Supabase
        const saveResponse = await fetch(
          `${env.SUPABASE_URL}/rest/v1/orders`,
          {
            method: 'POST',
            headers: {
              'apikey': env.SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${env.SUPABASE_ANON_KEY}`,
              'Content-Type': 'application/json',
              'Prefer': 'return=representation',
            },
            body: JSON.stringify({
              id: orderId,
              user_id: userId || 'guest',
              user_name: userName || 'Student',
              items: items,
              subtotal: subtotal,
              total: total,
              payment_method: paymentMethod,
              pickup_time: pickupTime,
              status: 'Preparing'
            })
          }
        );

        if (!saveResponse.ok) {
          const errText = await saveResponse.text();
          return new Response(
            JSON.stringify({ success: false, error: 'Database error', detail: errText }),
            { status: 500, headers: CORS_HEADERS }
          );
        }

        return new Response(
          JSON.stringify({ success: true, orderId, pickupTime }),
          { headers: CORS_HEADERS }
        );
      }

      // ── Get Orders for a User ─────────────────────────────
      if (path.startsWith('/api/orders/') && request.method === 'GET') {
        const userId = path.replace('/api/orders/', '');
        const response = await fetch(
          `${env.SUPABASE_URL}/rest/v1/orders?user_id=eq.${userId}&order=created_at.desc`,
          {
            headers: {
              'apikey': env.SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${env.SUPABASE_ANON_KEY}`,
            }
          }
        );
        const data = await response.json();
        return new Response(
          JSON.stringify({ success: true, data }),
          { headers: CORS_HEADERS }
        );
      }

      // ── Update Order Status ───────────────────────────────
      if (path.startsWith('/api/status/') && request.method === 'PUT') {
        const orderId = path.replace('/api/status/', '');
        const { status } = await request.json();

        await fetch(
          `${env.SUPABASE_URL}/rest/v1/orders?id=eq.${orderId}`,
          {
            method: 'PATCH',
            headers: {
              'apikey': env.SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${env.SUPABASE_ANON_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ status })
          }
        );

        return new Response(
          JSON.stringify({ success: true, orderId, status }),
          { headers: CORS_HEADERS }
        );
      }

      // ── 404 for unknown routes ────────────────────────────
      return new Response(
        JSON.stringify({ error: 'Route not found', path }),
        { status: 404, headers: CORS_HEADERS }
      );

    } catch (error) {
      return new Response(
        JSON.stringify({ error: 'Server error', message: error.message }),
        { status: 500, headers: CORS_HEADERS }
      );
    }
  }
};

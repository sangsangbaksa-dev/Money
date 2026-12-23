// Stripe 웹훅 → profiles.plan 갱신
// 필요한 시크릿: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
// 배포: supabase functions deploy stripe-webhook --no-verify-jwt
import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';

// 키가 아직 없으면 켜지지 않고 503만 돌려줘요 (Stripe 연결 전에도 배포해 둘 수 있게)
const KEY = Deno.env.get('STRIPE_SECRET_KEY'), HOOK = Deno.env.get('STRIPE_WEBHOOK_SECRET');
const stripe = KEY ? new Stripe(KEY) : null;
const crypto = Stripe.createSubtleCryptoProvider();
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const periodEnd = (s: Stripe.Subscription) => {
  // API 버전에 따라 위치가 다르다 (구버전: 구독, 신버전: 구독 아이템)
  const t = (s as any).current_period_end ?? (s.items?.data?.[0] as any)?.current_period_end;
  return t ? new Date(t * 1000).toISOString() : null;
};
// 저장하지 못했으면 500을 돌려줘요. 그래야 Stripe가 같은 알림을 다시 보내요
const failed = (type: string, e: { code?: string; message: string }) => {
  console.error('profiles update failed', type, e.code ?? '', e.message);
  return new Response('db error', { status: 500 });
};
const active = (s: Stripe.Subscription) => ['active', 'trialing', 'past_due'].includes(s.status);

Deno.serve(async req => {
  if (!stripe || !HOOK) return new Response('stripe not configured', { status: 503 });
  const sig = req.headers.get('stripe-signature');
  if (!sig) return new Response('no signature', { status: 400 });
  let ev: Stripe.Event;
  try {
    ev = await stripe.webhooks.constructEventAsync(await req.text(), sig, HOOK, undefined, crypto);
  } catch (e) {
    return new Response(`bad signature: ${(e as Error).message}`, { status: 400 });
  }

  if (ev.type === 'checkout.session.completed') {
    const s = ev.data.object as Stripe.Checkout.Session;
    const uid = s.client_reference_id;
    if (uid && s.subscription) {
      const sub = await stripe.subscriptions.retrieve(String(s.subscription));
      const { error } = await db.from('profiles').update({
        plan: active(sub) ? 'pro' : 'free', pro_until: periodEnd(sub),
        stripe_customer: String(s.customer), stripe_subscription: sub.id,
      }).eq('id', uid);
      if (error) return failed(ev.type, error);
    }
  } else if (ev.type === 'customer.subscription.updated' || ev.type === 'customer.subscription.deleted') {
    const sub = ev.data.object as Stripe.Subscription;
    const on = ev.type === 'customer.subscription.updated' && active(sub);
    const { error } = await db.from('profiles').update({ plan: on ? 'pro' : 'free', pro_until: periodEnd(sub) })
      .eq('stripe_customer', String(sub.customer));
    if (error) return failed(ev.type, error);
  }
  return new Response('ok');
});

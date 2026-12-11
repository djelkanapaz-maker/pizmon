import { getBrand } from '@/server/brand';
import { requireCouple } from '@/server/session';
import { supabaseServer } from '@/lib/supabase/server';
import { DJ_SELECT, getActiveAssignment, getEvent, type Dj } from '@/server/queries';
import { OnboardingFlow } from './OnboardingFlow';

export const metadata = { title: 'Welcome' };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const look = await getBrand();
  const s = await requireCouple();
  const sp = await searchParams;
  const db = await supabaseServer();
  const [event, assignment, { data: djs }, { data: mixes }] = await Promise.all([
    getEvent(s.eventId),
    getActiveAssignment(s.eventId),
    db.from('djs').select(DJ_SELECT).eq('company_id', s.company.id).eq('is_active', true).eq('kind', 'dj').order('sort_order'),
    db.from('content_items').select('id, title, kind, media_url, creator_dj_id, is_demo').eq('company_id', s.company.id)
      .eq('status', 'published').not('creator_dj_id', 'is', null).not('media_url', 'is', null),
  ]);
  if (!event) return null;
  const requested = ['welcome', 'dj', 'details'].includes(sp.step ?? '') ? sp.step : undefined;
  const initial = (requested ?? (event.onboarding_step === 'done' ? 'welcome' : event.onboarding_step)) as 'welcome' | 'dj' | 'details';
  return (
    <OnboardingFlow
      initialStep={initial}
      event={event}
      assignment={assignment}
      djs={(djs ?? []) as Dj[]}
      mixes={(mixes ?? []) as { id: string; title: string; kind: string; media_url: string; creator_dj_id: string; is_demo: boolean }[]}
      policy={s.company.assignment_policy}
      brand={s.company.brand_name}
      selfService={event.signup_source === 'self' && !assignment}
      skin={s.skin ?? (look.custom && look.skin === 'dark' ? 'dark' : null)}
    />
  );
}

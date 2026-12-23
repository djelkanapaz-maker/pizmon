import { redirect } from 'next/navigation';
import { getI18n } from '@/i18n/server';
import { Button, ErrorNote } from '@/components/ui';
import { getSession, homeFor } from '@/server/session';
import { peekActivation } from '@/server/actions/activation';
import { TokenActivateForm } from './TokenActivateForm';

export const metadata = { title: 'Activate' };

type SP = { t?: string; token_hash?: string; type?: string; next?: string };

/**
 * Landing page for activation / password links. It does NOT spend the one-time token:
 * link previews load this page harmlessly, and the token is verified only when the
 * person taps the button (POST /auth/confirm).
 */
export default async function ActivateStartPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { m } = await getI18n();

  // our own activation link (?t=…): it never expires and stays open until a password is chosen with it
  if (sp.t) {
    const link = await peekActivation(sp.t);
    if (link.state === 'used') {
      const session = await getSession();
      redirect(session ? homeFor(session.role) : '/login?activated=1');
    }
    if (link.state === 'invalid') redirect('/login?error=link');
    return (
      <div className="animate-rise">
        <h1 className="display-xl poster-shadow mb-3">{m.auth.activateTitle}</h1>
        {link.state === 'pending' ? <ErrorNote>{m.auth.pendingApproval}</ErrorNote> : (
          <>
            <p className="text-paper-dim mb-2">{m.auth.activateSub}</p>
            <p className="text-sm text-paper-dim mb-8" dir="ltr">{link.email}</p>
            <TokenActivateForm t={sp.t} />
          </>
        )}
      </div>
    );
  }

  // older links (Supabase email token): a button spends the token, so link previews can't
  if (!sp.token_hash || !sp.type) redirect('/login?error=link');
  return (
    <div className="animate-rise">
      <h1 className="display-xl poster-shadow mb-3">{m.auth.activateTitle}</h1>
      <p className="text-paper-dim mb-8">{m.auth.activateStartSub}</p>
      <form method="post" action="/auth/confirm">
        <input type="hidden" name="token_hash" value={sp.token_hash} />
        <input type="hidden" name="type" value={sp.type} />
        <input type="hidden" name="next" value={sp.next ?? '/activate'} />
        <Button type="submit" size="lg" full>{m.auth.activateStartCta}</Button>
      </form>
    </div>
  );
}

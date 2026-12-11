import { requireCouple } from '@/server/session';
import { getI18n } from '@/i18n/server';
import { fmt } from '@/i18n/format';
import { Button, PageHeader } from '@/components/ui';
import { LocaleSwitch } from '@/components/LocaleSwitch';
import { ProfileName } from './ProfileName';
import { AccountDeletion } from '@/components/AccountDeletion';
import { SkinPicker } from '@/components/SkinPicker';
import { getBrand } from '@/server/brand';
import { InstallApp } from '@/components/InstallApp';

export default async function ProfilePage() {
  const s = await requireCouple();
  const { m } = await getI18n();
  return (
    <div>
      <PageHeader title={m.profile.title} />
      <div className="gutter flex flex-col gap-4 max-w-xl">
        <section className="card p-5 flex flex-col gap-4">
          <p className="label">{m.profile.account}</p>
          <p className="text-sm" dir="auto">{fmt(m.profile.signedInAs, { email: s.email })}</p>
          <ProfileName initial={s.fullName ?? ''} />
        </section>
        <section className="card p-5 flex flex-col gap-3">
          <p className="label">{m.common.language}</p>
          <LocaleSwitch />
          <p className="text-sm text-paper-dim">{m.profile.languageHint}</p>
        </section>
        <section className="card p-5 flex flex-col gap-3">
          <p className="label">{m.skin.title}</p>
          <SkinPicker value={s.skin ?? (await getBrand()).skin} />
          <p className="text-sm text-paper-dim">{m.skin.profileHint}</p>
        </section>
        <section className="card p-5 flex flex-col gap-3">
          <p className="label">{m.profile.install}</p>
          <InstallApp />
        </section>
        <AccountDeletion />
        <form action="/auth/signout" method="post"><Button variant="secondary" full>{m.common.signOut}</Button></form>
      </div>
    </div>
  );
}

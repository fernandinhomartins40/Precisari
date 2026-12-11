'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { PrecisariApiError } from '@precisari/api-client';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { Button } from '@/components/ui/button';
import { Card, Field, Logo, Skeleton } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import s from './admin.module.css';

/** Groups the base32 secret in blocks of 4 so it is easier to type. */
function grouped(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

function errorText(err: unknown): string | null {
  if (!err) return null;
  return err instanceof PrecisariApiError ? err.message : t('admin.mfa.genericError');
}

/**
 * Second factor of the internal panel: the API answers 403 MFA_REQUIRED until the session passes a TOTP
 * check. First access links an authenticator app (setup → enable); later ones only ask for the code.
 */
export function AdminMfaGate({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const status = useQuery({ queryKey: ['admin', 'mfa'], queryFn: () => api().admin.mfa.status() });
  const [code, setCode] = useState('');

  const setup = useMutation({ mutationFn: () => api().admin.mfa.setup() });
  const confirm = useMutation({
    mutationFn: (c: string) =>
      status.data?.enabled ? api().admin.mfa.verify(c) : api().admin.mfa.enable(c),
    onSuccess: async () => {
      setCode('');
      await qc.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  if (!status.data) return <Skeleton height="calc(var(--space-20) * 3)" />;
  const st = status.data;
  if (!st.required || st.verified) return <>{children}</>;

  const needsSetup = !st.enabled && !setup.data;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (/^\d{6}$/.test(code)) confirm.mutate(code);
  };

  return (
    <main id="conteudo" className={s.forbidden}>
      <Card className={s.mfa}>
        <Logo width={140} />
        <h1 className={s.mfaTitle}>
          <KeyRound size={20} aria-hidden="true" /> {t('admin.mfa.title')}
        </h1>
        {needsSetup ? (
          <>
            <p className={s.muted}>{t('admin.mfa.setupText')}</p>
            {setup.error ? (
              <p className={s.error} role="alert">
                {errorText(setup.error)}
              </p>
            ) : null}
            <Button onClick={() => setup.mutate()} loading={setup.isPending}>
              {t('admin.mfa.start')}
            </Button>
          </>
        ) : (
          <form onSubmit={submit} className={s.mfaForm}>
            {setup.data ? (
              <div className={s.mfaSecret}>
                <span className={s.label}>{t('admin.mfa.secretLabel')}</span>
                <code data-testid="mfa-secret">{grouped(setup.data.secret)}</code>
                <span className={s.muted}>{t('admin.mfa.secretHint')}</span>
                <div className={s.mfaActions}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      if (await copyText(setup.data.secret))
                        toast({ message: t('admin.mfa.copied') });
                    }}
                  >
                    {t('admin.mfa.copySecret')}
                  </Button>
                  <a href={setup.data.otpauthUrl} className={s.link}>
                    {t('admin.mfa.openApp')}
                  </a>
                </div>
              </div>
            ) : (
              <p className={s.muted}>{t('admin.mfa.verifyText')}</p>
            )}
            <Field
              label={t('admin.mfa.codeLabel')}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              error={errorText(confirm.error)}
              autoFocus
            />
            <Button type="submit" loading={confirm.isPending} disabled={code.length !== 6}>
              {setup.data ? t('admin.mfa.confirm') : t('admin.mfa.verify')}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
